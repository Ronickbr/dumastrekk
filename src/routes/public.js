const express = require('express');
const db = require('../db');
const { query, withTransaction } = db;
const mp = require('../mercadopago');
const { rateLimit } = require('../auth');
const {
  httpError, centsToReais, genCode, isEmail, digits, str,
  intInRange, tripToApi, productToApi, getSettings, getPublicSettings,
} = require('../utils');

const router = express.Router();
const HOLD_TTL_MS = 30 * 60 * 1000;
const money = (cents) => centsToReais(cents)
  .toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

async function expirePendingHolds(client) {
  const expiredOrders = (await client.query(
    `UPDATE orders o
        SET status = 'expirado',
            stock_decremented = false,
            updated_at = now()
       FROM (
         SELECT id, stock_decremented
           FROM orders
          WHERE status = 'aguardando_pagamento'
            AND expires_at IS NOT NULL
            AND expires_at < now()
          FOR UPDATE SKIP LOCKED
       ) sub
      WHERE o.id = sub.id
      RETURNING o.id, sub.stock_decremented AS was_decremented`
  )).rows;

  const orderIdsToRestore = expiredOrders.filter((o) => o.was_decremented).map((o) => o.id);
  if (orderIdsToRestore.length) {
    const items = (await client.query(
      `SELECT product_id, SUM(quantity)::int AS quantity
         FROM order_items
        WHERE order_id = ANY($1::uuid[]) AND product_id IS NOT NULL
        GROUP BY product_id
        ORDER BY product_id ASC`,
      [orderIdsToRestore]
    )).rows;
    for (const item of items) {
      await client.query(
        'UPDATE products SET stock = stock + $1, updated_at = now() WHERE id = $2 AND stock IS NOT NULL',
        [item.quantity, item.product_id]
      );
    }
  }

  const expiredReservations = (await client.query(
    `UPDATE reservations r
        SET status = 'expirada',
            seats_decremented = false,
            updated_at = now()
       FROM (
         SELECT id, trip_id, travelers, seats_decremented
           FROM reservations
          WHERE status = 'aguardando_pagamento'
            AND expires_at IS NOT NULL
            AND expires_at < now()
          FOR UPDATE SKIP LOCKED
       ) sub
      WHERE r.id = sub.id
      RETURNING r.id, sub.trip_id, sub.travelers, sub.seats_decremented AS was_decremented`
  )).rows;

  const seatsByTrip = new Map();
  for (const r of expiredReservations) {
    if (r.was_decremented && r.trip_id) {
      seatsByTrip.set(r.trip_id, (seatsByTrip.get(r.trip_id) || 0) + Number(r.travelers || 0));
    }
  }
  for (const tripId of [...seatsByTrip.keys()].sort()) {
    const travelers = seatsByTrip.get(tripId);
    await client.query(
      `UPDATE trips
          SET seats_remaining = LEAST(seats_total, seats_remaining + $1),
              status = CASE WHEN status = 'esgotado' AND seats_remaining + $1 > 0 THEN 'abertas' ELSE status END,
              updated_at = now()
        WHERE id = $2`,
      [travelers, tripId]
    );
  }
}

async function publishedTrips() {
  await withTransaction((client) => expirePendingHolds(client)).catch((err) => {
    console.error('[ttl] erro ao expirar reservas:', err.message);
  });
  const { rows } = await query(
    "SELECT * FROM trips WHERE status <> 'rascunho' ORDER BY start_date, created_at"
  );
  return rows.map(tripToApi);
}
async function activeProducts() {
  await withTransaction((client) => expirePendingHolds(client)).catch((err) => {
    console.error('[ttl] erro ao expirar pedidos:', err.message);
  });
  const { rows } = await query(
    'SELECT * FROM products WHERE active = true ORDER BY sort_order, created_at'
  );
  return rows.map(productToApi);
}

router.get('/health', async (req, res) => {
  let ok = false;
  try {
    ok = typeof db.checkConnection === 'function'
      ? await db.checkConnection()
      : (await query('SELECT 1'), true);
  } catch {
    ok = false;
  }
  const database = ok ? 'up' : 'down';
  res.status(ok ? 200 : 503).json({
    ok,
    database,
    mercadopago: mp.configured() ? 'configurado' : 'sem token (WhatsApp/link)',
    time: new Date().toISOString(),
  });
});

router.get('/bootstrap', async (req, res, next) => {
  try {
    const [trips, products, settings] = await Promise.all([
      publishedTrips(), activeProducts(), getPublicSettings(),
    ]);
    res.json({ trips, products, settings });
  } catch (err) { next(err); }
});
router.get('/trips', async (req, res, next) => {
  try { res.json({ trips: await publishedTrips() }); } catch (err) { next(err); }
});
router.get('/products', async (req, res, next) => {
  try { res.json({ products: await activeProducts() }); } catch (err) { next(err); }
});
router.get('/settings', async (req, res, next) => {
  try { res.json({ settings: await getPublicSettings() }); } catch (err) { next(err); }
});

// Decide como o cliente paga: Checkout Pro (token) > link cadastrado > WhatsApp.
async function resolvePayment({ code, items, payerEmail, expiresAt, fallbackLink, whatsappMessage, settings }) {
  const whatsappUrl = `https://wa.me/${digits(settings.whatsapp)}?text=${encodeURIComponent(whatsappMessage)}`;
  if (mp.configured()) {
    try {
      const pref = await mp.createPreference({ code, items, payerEmail, expiresAt });
      return { mode: 'mercadopago_checkout', checkout_url: pref.checkoutUrl, preference_id: pref.preferenceId, whatsapp_url: whatsappUrl };
    } catch (err) {
      console.error('[mercadopago] falha ao criar preferência:', err.message);
      // Cai para link/WhatsApp sem perder o pedido/reserva já gravado.
    }
  }
  const link = fallbackLink || settings.mpLinkGeral || '';
  if (link) return { mode: 'payment_link', checkout_url: link, preference_id: null, whatsapp_url: whatsappUrl };
  return { mode: 'whatsapp', checkout_url: null, preference_id: null, whatsapp_url: whatsappUrl };
}

// ---------- Pedido da loja ----------
router.post('/orders', rateLimit({ max: 20 }), async (req, res, next) => {
  try {
    const body = req.body || {};
    const nome = str(body.nome || body.customer_name, 120);
    const whatsapp = str(body.whatsapp || body.customer_whatsapp, 30);
    const email = str(body.email || body.customer_email, 160);
    const entrega = body.entrega === 'frete' || body.delivery_type === 'frete' ? 'frete' : 'retirada';
    const itemsIn = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
    if (!nome) throw httpError(400, 'Informe seu nome.');
    if (digits(whatsapp).length < 10) throw httpError(400, 'Informe um WhatsApp válido com DDD.');
    if (email && !isEmail(email)) throw httpError(400, 'Informe um e-mail válido.');
    if (!itemsIn.length) throw httpError(400, 'O carrinho está vazio.');

    // Agrega itens duplicados (mesmo productId + variant) e soma quantidade total por produto.
    const groupedLines = new Map();
    const qtyByProduct = new Map();
    for (const item of itemsIn) {
      const productId = String(item.productId || item.product_id || '').trim();
      const qty = intInRange(item.qty != null ? item.qty : item.quantity, 1, 50, 0);
      if (!productId || !qty) throw httpError(400, 'Quantidade inválida no carrinho.');
      const variant = str(item.variant, 80);
      const lineKey = `${productId}\0${variant}`;
      const prev = groupedLines.get(lineKey);
      if (prev) prev.qty += qty;
      else groupedLines.set(lineKey, { productId, variant, qty });
      qtyByProduct.set(productId, (qtyByProduct.get(productId) || 0) + qty);
    }
    const sortedProductIds = [...qtyByProduct.keys()].sort();
    const expiresAt = new Date(Date.now() + HOLD_TTL_MS);

    const settings = await getSettings();
    const created = await withTransaction(async (client) => {
      await expirePendingHolds(client);

      const productMap = new Map();
      for (const productId of sortedProductIds) {
        const { rows } = await client.query(
          'SELECT * FROM products WHERE id = $1 AND active = true FOR UPDATE', [productId]
        );
        const product = rows[0];
        if (!product) throw httpError(400, 'Um produto do carrinho não está mais disponível. Atualize a página.');
        const totalQty = qtyByProduct.get(productId);
        if (product.stock != null && product.stock < totalQty) {
          throw httpError(409, `Estoque insuficiente para ${product.name}.`);
        }
        productMap.set(productId, product);
      }

      const items = [];
      let subtotal = 0;
      for (const line of groupedLines.values()) {
        const product = productMap.get(line.productId);
        const variations = Array.isArray(product.variations) ? product.variations : [];
        if (variations.length && (!line.variant || !variations.includes(line.variant))) {
          throw httpError(400, `Variação inválida para ${product.name}.`);
        }
        subtotal += product.price_cents * line.qty;
        items.push({ product, variant: line.variant, qty: line.qty });
      }
      if (subtotal <= 0) throw httpError(400, 'Total do pedido inválido.');

      for (const productId of sortedProductIds) {
        const product = productMap.get(productId);
        if (product.stock != null) {
          await client.query(
            'UPDATE products SET stock = stock - $1, updated_at = now() WHERE id = $2',
            [qtyByProduct.get(productId), productId]
          );
        }
      }

      let order = null;
      for (let attempt = 0; attempt < 5 && !order; attempt++) {
        await client.query('SAVEPOINT sp_code_insert');
        try {
          const { rows } = await client.query(
            `INSERT INTO orders (code, customer_name, customer_whatsapp, customer_email,
               delivery_type, subtotal_cents, total_cents, stock_decremented, expires_at)
             VALUES ($1,$2,$3,$4,$5,$6,$6,true,$7) RETURNING *`,
            [genCode(), nome, whatsapp, email, entrega, subtotal, expiresAt]
          );
          await client.query('RELEASE SAVEPOINT sp_code_insert');
          order = rows[0];
        } catch (err) {
          await client.query('ROLLBACK TO SAVEPOINT sp_code_insert');
          if (err.code !== '23505') throw err; // código repetido: tenta outro
        }
      }
      if (!order) throw httpError(500, 'Não foi possível gerar o código do pedido. Tente de novo.');
      for (const { product, variant, qty } of items) {
        await client.query(
          `INSERT INTO order_items (order_id, product_id, product_name, variant, quantity, unit_price_cents, subtotal_cents)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [order.id, product.id, product.name, variant, qty, product.price_cents, product.price_cents * qty]
        );
      }
      return { order, items, subtotal };
    });

    const { order, items, subtotal } = created;
    const lines = items.map(({ product, variant, qty }) =>
      `• ${qty}x ${product.name}${variant ? ` (${variant})` : ''} — ${money(product.price_cents * qty)}`);
    const message = `Olá, DumasTrekk! Fiz o pedido ${order.code} na loja do site.\n`
      + `Nome: ${nome}\nWhatsApp: ${whatsapp}\n${lines.join('\n')}\n`
      + `Subtotal: ${money(subtotal)}\nEntrega: ${entrega === 'frete' ? 'Envio (frete a calcular)' : 'Retirada a combinar'}\n`
      + 'Quero pagar com Pix ou cartão pelo Mercado Pago. Pode me enviar o link de pagamento / confirmar meu pedido?';
    const firstLink = (items.find((i) => i.product.mp_payment_link) || {}).product;
    const payment = await resolvePayment({
      code: order.code,
      items: items.map(({ product, variant, qty }) => ({
        title: product.name + (variant ? ` (${variant})` : ''),
        quantity: qty, unit_price: centsToReais(product.price_cents),
      })),
      payerEmail: email || undefined,
      expiresAt: order.expires_at,
      fallbackLink: firstLink ? firstLink.mp_payment_link : '',
      whatsappMessage: message, settings,
    });
    if (payment.preference_id || payment.checkout_url) {
      await query('UPDATE orders SET mp_preference_id = $1, checkout_url = $2, updated_at = now() WHERE id = $3',
        [payment.preference_id, payment.checkout_url, order.id])
        .catch((err) => console.error('[orders] falha ao salvar preferência:', err.message));
    }
    res.status(201).json({
      code: order.code, status: order.status,
      subtotal: centsToReais(subtotal), total: centsToReais(subtotal),
      payment, whatsapp_url: payment.whatsapp_url,
    });
  } catch (err) { next(err); }
});

// ---------- Reserva de viagem/passeio ----------
router.post('/reservations', rateLimit({ max: 20 }), async (req, res, next) => {
  try {
    const body = req.body || {};
    const tripId = String(body.tripId || body.trip_id || '');
    const travelers = intInRange(body.travelers, 1, 100, 0);
    const nome = str(body.nome || body.customer_name, 120);
    const whatsapp = str(body.whatsapp || body.customer_whatsapp, 30);
    const email = str(body.email || body.customer_email, 160);
    const notes = str(body.notes || body.observacoes, 1000);
    const payType = body.payType === 'total' || body.pay_type === 'total' ? 'total' : 'sinal';
    if (!tripId) throw httpError(400, 'Escolha um roteiro.');
    if (!travelers) throw httpError(400, 'Informe o número de viajantes.');
    if (!nome) throw httpError(400, 'Informe o nome do responsável pela reserva.');
    if (digits(whatsapp).length < 10) throw httpError(400, 'Informe um WhatsApp válido com DDD.');
    if (!isEmail(email)) throw httpError(400, 'Informe um e-mail válido.');

    const expiresAt = new Date(Date.now() + HOLD_TTL_MS);
    const settings = await getSettings();
    const created = await withTransaction(async (client) => {
      await expirePendingHolds(client);

      const { rows } = await client.query(
        "SELECT * FROM trips WHERE id = $1 AND status <> 'rascunho' FOR UPDATE", [tripId]
      );
      const trip = rows[0];
      if (!trip) throw httpError(404, 'Roteiro não encontrado.');
      if (trip.status === 'esgotado' || trip.seats_remaining < travelers) {
        throw httpError(409, 'Não há vagas suficientes nesta saída.');
      }
      const pct = trip.deposit_percent != null
        ? trip.deposit_percent
        : (settings.sinalPct != null ? Number(settings.sinalPct) : 30);
      const total = trip.price_cents * travelers;
      const due = payType === 'total' ? total : Math.round((total * pct) / 100);
      if (total <= 0 || due <= 0) {
        throw httpError(400, 'Valor da reserva inválido.');
      }

      await client.query(
        `UPDATE trips
            SET seats_remaining = seats_remaining - $1,
                status = CASE WHEN seats_remaining - $1 <= 0 THEN 'esgotado' ELSE status END,
                updated_at = now()
          WHERE id = $2`,
        [travelers, trip.id]
      );

      let reservation = null;
      for (let attempt = 0; attempt < 5 && !reservation; attempt++) {
        await client.query('SAVEPOINT sp_code_insert');
        try {
          const inserted = await client.query(
            `INSERT INTO reservations (code, trip_id, trip_name, travelers, customer_name,
               customer_whatsapp, customer_email, notes, total_cents, due_cents, deposit_percent,
               pay_type, seats_decremented, expires_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true,$13) RETURNING *`,
            [genCode(), trip.id, trip.name, travelers, nome, whatsapp, email, notes, total, due, pct, payType, expiresAt]
          );
          await client.query('RELEASE SAVEPOINT sp_code_insert');
          reservation = inserted.rows[0];
        } catch (err) {
          await client.query('ROLLBACK TO SAVEPOINT sp_code_insert');
          if (err.code !== '23505') throw err;
        }
      }
      if (!reservation) throw httpError(500, 'Não foi possível gerar o código da reserva. Tente de novo.');
      return { trip, reservation, total, due, pct };
    });

    const { trip, reservation, total, due, pct } = created;
    const payLabel = payType === 'total' ? 'Valor total' : `Sinal (${pct}%)`;
    const message = `Olá, DumasTrekk! Fiz a reserva ${reservation.code} pelo site.\n`
      + `Roteiro: ${trip.name}\nViajantes: ${travelers}\nResponsável: ${nome}\n`
      + `WhatsApp: ${whatsapp}\nE-mail: ${email}\n`
      + (notes ? `Observações: ${notes}\n` : '')
      + `Valor total: ${money(total)}\nPagamento escolhido: ${payLabel} de ${money(due)} pelo Mercado Pago (Pix ou cartão).\n`
      + 'Pode confirmar minha reserva / me enviar o link de pagamento?';
    const payment = await resolvePayment({
      code: reservation.code,
      items: [{
        title: `${trip.name} — ${payLabel} (${travelers} viajante(s))`,
        quantity: 1, unit_price: centsToReais(due),
      }],
      payerEmail: email,
      expiresAt: reservation.expires_at,
      fallbackLink: trip.mp_payment_link,
      whatsappMessage: message, settings,
    });
    if (payment.preference_id || payment.checkout_url) {
      await query('UPDATE reservations SET mp_preference_id = $1, checkout_url = $2, updated_at = now() WHERE id = $3',
        [payment.preference_id, payment.checkout_url, reservation.id])
        .catch((err) => console.error('[reservations] falha ao salvar preferência:', err.message));
    }
    res.status(201).json({
      code: reservation.code, status: reservation.status,
      total: centsToReais(total), due: centsToReais(due),
      deposit_percent: pct, pay_type: payType,
      payment, whatsapp_url: payment.whatsapp_url,
    });
  } catch (err) { next(err); }
});

const WEATHER_DESTS = {
  rio: { label: 'Rio de Janeiro', lat: -22.9068, lon: -43.1729 },
  lencois: { label: 'Lençóis', lat: -2.5964, lon: -42.8261 },
  chapada: { label: 'Chapada', lat: -12.5621, lon: -41.3894 },
  atacama: { label: 'Atacama', lat: -22.9087, lon: -68.1997 },
};
const FX_TTL_MS = 5 * 60 * 1000;
const WEATHER_TTL_MS = 10 * 60 * 1000;
let fxCache = { data: null, expiresAt: 0 };
const weatherCache = new Map();

async function fetchFxRates() {
  const now = Date.now();
  if (fxCache.data && now < fxCache.expiresAt) return fxCache.data;

  try {
    const res = await fetch('https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL,GBP-BRL,ARS-BRL', {
      signal: AbortSignal.timeout(5000),
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`AwesomeAPI HTTP ${res.status}`);
    const json = await res.json();
    const pairs = [
      ['USDBRL', 'USD', 'USD/BRL'],
      ['EURBRL', 'EUR', 'EUR/BRL'],
      ['GBPBRL', 'GBP', 'GBP/BRL'],
      ['ARSBRL', 'ARS', 'ARS/BRL'],
    ];
    const rates = pairs
      .map(([key, code, pair]) => {
        const item = json[key];
        if (!item) return null;
        const bid = Number(item.bid);
        const pctChange = Number(item.pctChange);
        if (!Number.isFinite(bid)) return null;
        return { code, pair, bid, pctChange: Number.isFinite(pctChange) ? pctChange : 0 };
      })
      .filter(Boolean);
    if (rates.length) {
      fxCache = { data: rates, expiresAt: now + FX_TTL_MS };
      return rates;
    }
  } catch (err) {
    console.warn('[utilities] AwesomeAPI falhou:', err.message);
  }

  try {
    const res = await fetch('https://open.er-api.com/v6/latest/BRL', {
      signal: AbortSignal.timeout(5000),
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`open.er-api HTTP ${res.status}`);
    const json = await res.json();
    const r = json && json.rates;
    if (r) {
      const rates = ['USD', 'EUR', 'GBP', 'ARS']
        .filter((c) => Number.isFinite(Number(r[c])) && Number(r[c]) > 0)
        .map((c) => ({ code: c, pair: `${c}/BRL`, bid: 1 / Number(r[c]), pctChange: 0 }));
      if (rates.length) {
        fxCache = { data: rates, expiresAt: now + FX_TTL_MS };
        return rates;
      }
    }
  } catch (err) {
    console.warn('[utilities] fallback câmbio falhou:', err.message);
  }

  return fxCache.data || [];
}

async function fetchWeather(lat, lon, label) {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const now = Date.now();
  const cached = weatherCache.get(key);
  if (cached && now < cached.expiresAt) return { ...cached.data, label };

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,weather_code,is_day&timezone=auto`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(5000),
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
    const json = await res.json();
    const cur = json && json.current;
    if (cur && Number.isFinite(Number(cur.temperature_2m))) {
      const data = {
        temp: Math.round(Number(cur.temperature_2m)),
        code: Number.isFinite(Number(cur.weather_code)) ? Number(cur.weather_code) : 0,
        isDay: cur.is_day !== 0,
      };
      weatherCache.set(key, { data, expiresAt: now + WEATHER_TTL_MS });
      return { ...data, label };
    }
  } catch (err) {
    console.warn('[utilities] Open-Meteo falhou:', err.message);
  }

  return cached ? { ...cached.data, label } : null;
}

router.get('/utilities', rateLimit('utilities', 60, 60 * 1000), async (req, res, next) => {
  try {
    const destKey = typeof req.query.dest === 'string' ? req.query.dest.trim().toLowerCase() : '';
    const preset = WEATHER_DESTS[destKey];
    let lat = preset ? preset.lat : WEATHER_DESTS.rio.lat;
    let lon = preset ? preset.lon : WEATHER_DESTS.rio.lon;
    let label = preset ? preset.label : WEATHER_DESTS.rio.label;

    if (!preset && req.query.lat !== undefined && req.query.lon !== undefined) {
      const qLat = Number(req.query.lat);
      const qLon = Number(req.query.lon);
      if (Number.isFinite(qLat) && Number.isFinite(qLon) && qLat >= -90 && qLat <= 90 && qLon >= -180 && qLon <= 180) {
        lat = qLat;
        lon = qLon;
        label = 'Sua região';
      }
    }

    const [rates, weather] = await Promise.all([
      fetchFxRates(),
      fetchWeather(lat, lon, label),
    ]);

    res.setHeader('Cache-Control', 'public, max-age=60');
    res.json({
      updatedAt: new Date().toISOString(),
      rates,
      weather,
    });
  } catch (err) { next(err); }
});

router.expirePendingHolds = expirePendingHolds;
module.exports = router;
