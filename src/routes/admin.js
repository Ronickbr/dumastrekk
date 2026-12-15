const express = require('express');
const bcrypt = require('bcryptjs');
const { query, withTransaction } = require('../db');
const mp = require('../mercadopago');
const { signAdmin, requireAdmin, rateLimit } = require('../auth');
const {
  httpError, centsToReais, reaisToCents, slugify, isEmail, digits, str,
  intInRange, dateOnly, tripToApi, productToApi, getSettings, validatePaymentUrl,
} = require('../utils');

const ORDER_TRANSITIONS = {
  aguardando_pagamento: new Set(['pago', 'cancelado', 'expirado']),
  pago: new Set(['enviado', 'entregue', 'cancelado', 'estornado', 'em_disputa']),
  enviado: new Set(['entregue', 'estornado', 'em_disputa']),
  entregue: new Set(['estornado', 'em_disputa']),
  em_disputa: new Set(['pago', 'estornado', 'cancelado']),
  cancelado: new Set([]),
  expirado: new Set([]),
  estornado: new Set([]),
};

const RESERVATION_TRANSITIONS = {
  aguardando_pagamento: new Set(['confirmada', 'cancelada', 'expirada']),
  confirmada: new Set(['cancelada', 'estornada', 'em_disputa']),
  em_disputa: new Set(['confirmada', 'estornada', 'cancelada']),
  cancelada: new Set([]),
  expirada: new Set([]),
  estornada: new Set([]),
};

const IMAGE_URL_RE = /^(https?:\/\/|\/assets\/|data:image\/(png|jpeg|jpg|webp|gif);base64,)/i;

const router = express.Router();

router.post('/login', rateLimit({ max: 10 }), async (req, res, next) => {
  try {
    const email = str((req.body || {}).email, 160).toLowerCase();
    const password = String((req.body || {}).password || '');
    if (!isEmail(email) || !password) throw httpError(400, 'Informe e-mail e senha.');
    const { rows } = await query('SELECT * FROM admin_users WHERE lower(email) = $1', [email]);
    const admin = rows[0];
    // Compara mesmo sem usuário para não vazar quais e-mails existem.
    const hash = admin ? admin.password_hash : '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv';
    const ok = await bcrypt.compare(password, hash).catch(() => false);
    if (!admin || !ok) throw httpError(401, 'E-mail ou senha incorretos.');
    res.json({ token: signAdmin(admin), admin: { email: admin.email, name: admin.name } });
  } catch (err) { next(err); }
});

router.use(requireAdmin);

router.get('/me', (req, res) => res.json({ admin: { email: req.admin.email } }));

// ---------- Viagens/passeios ----------
function tripInput(body, existing = {}) {
  const nome = str(body.nome != null ? body.nome : existing.name, 160);
  const inicio = str(body.inicio != null ? body.inicio : dateOnly(existing.start_date), 10);
  if (!nome) throw httpError(400, 'Informe o nome da viagem/passeio.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio)) throw httpError(400, 'Informe a data de início.');
  const fim = str(body.fim != null ? body.fim : dateOnly(existing.end_date), 10) || inicio;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fim) || fim < inicio) throw httpError(400, 'Data de fim inválida.');
  const tipo = ['viagem', 'passeio', 'trilha'].includes(body.tipo) ? body.tipo : (existing.type || 'viagem');
  const status = ['rascunho', 'abertas', 'ultimas', 'esgotado'].includes(body.status)
    ? body.status : (existing.status || 'rascunho');
  const caracteristicas = Array.isArray(body.caracteristicas)
    ? body.caracteristicas.map((c) => str(c, 160)).filter(Boolean).slice(0, 30)
    : (existing.features || []);
  const img = str(body.img != null ? body.img : existing.image_url, 3000000);
  if (img && !IMAGE_URL_RE.test(img)) {
    throw httpError(400, 'Imagem inválida: use uma URL http(s) ou envie um arquivo.');
  }
  const priceCents = reaisToCents(body.preco != null ? body.preco : centsToReais(existing.price_cents));
  if (!Number.isFinite(priceCents) || priceCents < 0) {
    throw httpError(400, 'Preço inválido.');
  }
  const sinalRaw = body.sinalPct;
  return {
    slug: existing.slug || slugify(nome),
    name: nome,
    location: str(body.local != null ? body.local : existing.location, 160),
    type: tipo, start_date: inicio, end_date: fim,
    duration: str(body.duracao != null ? body.duracao : existing.duration, 80),
    description: str(body.desc != null ? body.desc : existing.description, 4000),
    features: JSON.stringify(caracteristicas),
    included: str(body.incluso != null ? body.incluso : existing.included, 2000),
    not_included: str(body.naoIncluso != null ? body.naoIncluso : existing.not_included, 2000),
    difficulty: str(body.nivel != null ? body.nivel : existing.difficulty, 80),
    seats_total: intInRange(body.vagasTotal != null ? body.vagasTotal : existing.seats_total, 0, 100000, 0),
    seats_remaining: intInRange(body.vagasRestantes != null ? body.vagasRestantes : existing.seats_remaining, 0, 100000, 0),
    meeting_point: str(body.encontro != null ? body.encontro : existing.meeting_point, 300),
    what_to_bring: str(body.levar != null ? body.levar : existing.what_to_bring, 1000),
    price_cents: priceCents,
    deposit_percent: sinalRaw === '' || sinalRaw == null
      ? (body.sinalPct === '' ? null : (existing.deposit_percent != null ? existing.deposit_percent : null))
      : intInRange(sinalRaw, 1, 100, null),
    mp_payment_link: validatePaymentUrl(body.mpLink != null ? body.mpLink : existing.mp_payment_link),
    image_url: img, status,
  };
}

const TRIP_COLS = ['slug','name','location','type','start_date','end_date','duration','description',
  'features','included','not_included','difficulty','seats_total','seats_remaining','meeting_point',
  'what_to_bring','price_cents','deposit_percent','mp_payment_link','image_url','status'];

router.get('/trips', async (req, res, next) => {
  try {
    const { rows } = await query('SELECT * FROM trips ORDER BY start_date, created_at');
    res.json({ trips: rows.map(tripToApi) });
  } catch (err) { next(err); }
});

router.post('/trips', async (req, res, next) => {
  try {
    const data = tripInput(req.body || {});
    // Slug único: acrescenta sufixo se já existir.
    let slug = data.slug;
    for (let i = 2; ; i++) {
      const exists = await query('SELECT 1 FROM trips WHERE slug = $1', [slug]);
      if (!exists.rows.length) break;
      slug = `${data.slug}-${i}`;
    }
    data.slug = slug;
    const values = TRIP_COLS.map((c) => data[c]);
    const placeholders = TRIP_COLS.map((_, i) => `$${i + 1}`).join(',');
    const { rows } = await query(
      `INSERT INTO trips (${TRIP_COLS.join(',')}) VALUES (${placeholders}) RETURNING *`, values
    );
    res.status(201).json({ trip: tripToApi(rows[0]) });
  } catch (err) { next(err); }
});

router.put('/trips/:id', async (req, res, next) => {
  try {
    const existing = (await query('SELECT * FROM trips WHERE id = $1', [req.params.id])).rows[0];
    if (!existing) throw httpError(404, 'Viagem não encontrada.');
    const data = tripInput(req.body || {}, existing);
    const sets = TRIP_COLS.filter((c) => c !== 'slug')
      .map((c, i) => `${c} = $${i + 1}`).join(', ');
    const values = TRIP_COLS.filter((c) => c !== 'slug').map((c) => data[c]);
    values.push(req.params.id);
    const { rows } = await query(
      `UPDATE trips SET ${sets}, updated_at = now() WHERE id = $${values.length} RETURNING *`, values
    );
    res.json({ trip: tripToApi(rows[0]) });
  } catch (err) { next(err); }
});

router.delete('/trips/:id', async (req, res, next) => {
  try {
    const refs = await query(
      "SELECT 1 FROM reservations WHERE trip_id = $1 AND status NOT IN ('cancelada','expirada') LIMIT 1",
      [req.params.id]
    );
    if (refs.rows.length) {
      throw httpError(409, 'Não é possível excluir uma viagem com reservas ativas. Altere o status para rascunho.');
    }
    const { rowCount } = await query('DELETE FROM trips WHERE id = $1', [req.params.id]);
    if (!rowCount) throw httpError(404, 'Viagem não encontrada.');
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// ---------- Produtos ----------
function productInput(body, existing = {}) {
  const nome = str(body.nome != null ? body.nome : existing.name, 160);
  if (!nome) throw httpError(400, 'Informe o nome do produto.');
  const variacoes = Array.isArray(body.variacoes)
    ? body.variacoes.map((v) => str(v, 80)).filter(Boolean).slice(0, 30)
    : (existing.variations || []);
  const img = str(body.img != null ? body.img : existing.image_url, 3000000);
  if (img && !IMAGE_URL_RE.test(img)) {
    throw httpError(400, 'Imagem inválida: use uma URL http(s) ou envie um arquivo.');
  }
  const priceCents = reaisToCents(body.preco != null ? body.preco : centsToReais(existing.price_cents));
  if (!Number.isFinite(priceCents) || priceCents < 0) {
    throw httpError(400, 'Preço inválido.');
  }
  const estoqueRaw = body.estoque;
  return {
    slug: existing.slug || slugify(nome),
    name: nome,
    description: str(body.desc != null ? body.desc : existing.description, 2000),
    price_cents: priceCents,
    variations: JSON.stringify(variacoes),
    image_url: img,
    stock: estoqueRaw === '' || estoqueRaw == null
      ? (body.estoque === '' ? null : (existing.stock != null ? existing.stock : null))
      : intInRange(estoqueRaw, 0, 1000000, null),
    mp_payment_link: validatePaymentUrl(body.mpLink != null ? body.mpLink : existing.mp_payment_link),
    active: body.ativo != null ? Boolean(body.ativo) : (existing.active !== false),
  };
}
const PRODUCT_COLS = ['slug','name','description','price_cents','variations','image_url','stock','mp_payment_link','active'];

router.get('/products', async (req, res, next) => {
  try {
    const { rows } = await query('SELECT * FROM products ORDER BY sort_order, created_at');
    res.json({ products: rows.map(productToApi) });
  } catch (err) { next(err); }
});

router.post('/products', async (req, res, next) => {
  try {
    const data = productInput(req.body || {});
    let slug = data.slug;
    for (let i = 2; ; i++) {
      const exists = await query('SELECT 1 FROM products WHERE slug = $1', [slug]);
      if (!exists.rows.length) break;
      slug = `${data.slug}-${i}`;
    }
    data.slug = slug;
    const values = PRODUCT_COLS.map((c) => data[c]);
    const placeholders = PRODUCT_COLS.map((_, i) => `$${i + 1}`).join(',');
    const { rows } = await query(
      `INSERT INTO products (${PRODUCT_COLS.join(',')}, sort_order)
       VALUES (${placeholders}, (SELECT COALESCE(MAX(sort_order),0)+1 FROM products)) RETURNING *`,
      values
    );
    res.status(201).json({ product: productToApi(rows[0]) });
  } catch (err) { next(err); }
});

router.put('/products/:id', async (req, res, next) => {
  try {
    const existing = (await query('SELECT * FROM products WHERE id = $1', [req.params.id])).rows[0];
    if (!existing) throw httpError(404, 'Produto não encontrado.');
    const data = productInput(req.body || {}, existing);
    const cols = PRODUCT_COLS.filter((c) => c !== 'slug');
    const sets = cols.map((c, i) => `${c} = $${i + 1}`).join(', ');
    const values = cols.map((c) => data[c]);
    values.push(req.params.id);
    const { rows } = await query(
      `UPDATE products SET ${sets}, updated_at = now() WHERE id = $${values.length} RETURNING *`, values
    );
    res.json({ product: productToApi(rows[0]) });
  } catch (err) { next(err); }
});

router.delete('/products/:id', async (req, res, next) => {
  try {
    const refs = await query(
      `SELECT 1 FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
        WHERE oi.product_id = $1 AND o.status NOT IN ('cancelado','expirado') LIMIT 1`,
      [req.params.id]
    );
    if (refs.rows.length) {
      throw httpError(409, 'Não é possível excluir um produto com pedidos ativos. Desative-o.');
    }
    const { rowCount } = await query('DELETE FROM products WHERE id = $1', [req.params.id]);
    if (!rowCount) throw httpError(404, 'Produto não encontrado.');
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// ---------- Pedidos e reservas ----------
router.get('/orders', async (req, res, next) => {
  try {
    const { rows } = await query('SELECT * FROM orders ORDER BY created_at DESC LIMIT 200');
    const itemsByOrder = new Map();
    if (rows.length) {
      const orderIds = rows.map((o) => o.id);
      const itemsRes = await query(
        'SELECT * FROM order_items WHERE order_id = ANY($1::uuid[])',
        [orderIds]
      );
      for (const i of itemsRes.rows) {
        if (!itemsByOrder.has(i.order_id)) itemsByOrder.set(i.order_id, []);
        itemsByOrder.get(i.order_id).push({
          nome: i.product_name, variant: i.variant, qty: i.quantity,
          preco: centsToReais(i.unit_price_cents),
        });
      }
    }
    const orders = rows.map((o) => ({
      id: o.id, code: o.code, nome: o.customer_name, whatsapp: o.customer_whatsapp,
      email: o.customer_email, entrega: o.delivery_type,
      total: centsToReais(o.total_cents), status: o.status,
      payment_status: o.payment_status, created_at: o.created_at,
      items: itemsByOrder.get(o.id) || [],
    }));
    res.json({ orders });
  } catch (err) { next(err); }
});

router.patch('/orders/:id/status', async (req, res, next) => {
  try {
    const status = str((req.body || {}).status, 40);
    if (!Object.prototype.hasOwnProperty.call(ORDER_TRANSITIONS, status)) {
      throw httpError(400, 'Status inválido.');
    }
    await withTransaction(async (client) => {
      const locked = (await client.query(
        'SELECT * FROM orders WHERE id = $1 FOR UPDATE', [req.params.id]
      )).rows[0];
      if (!locked) throw httpError(404, 'Pedido não encontrado.');
      if (locked.status === status) return;
      const allowed = ORDER_TRANSITIONS[locked.status];
      if (!allowed || !allowed.has(status)) {
        throw httpError(409, `Transição de "${locked.status}" para "${status}" não permitida.`);
      }
      if (status === 'pago' && locked.status === 'aguardando_pagamento') {
        await mp.markPaidByCode(client, locked.code, 'manual');
      } else if (status === 'cancelado' || status === 'expirado' || status === 'estornado') {
        if (locked.stock_decremented) {
          await mp.restoreOrderStock(client, locked.id);
        }
        await client.query(
          'UPDATE orders SET status = $1, stock_decremented = false, updated_at = now() WHERE id = $2',
          [status, locked.id]
        );
      } else {
        await client.query(
          'UPDATE orders SET status = $1, updated_at = now() WHERE id = $2',
          [status, locked.id]
        );
      }
    });
    res.json({ ok: true, status });
  } catch (err) { next(err); }
});

router.get('/reservations', async (req, res, next) => {
  try {
    const { rows } = await query('SELECT * FROM reservations ORDER BY created_at DESC LIMIT 200');
    res.json({
      reservations: rows.map((r) => ({
        id: r.id, code: r.code, roteiro: r.trip_name, travelers: r.travelers,
        nome: r.customer_name, whatsapp: r.customer_whatsapp, email: r.customer_email,
        notes: r.notes, total: centsToReais(r.total_cents), due: centsToReais(r.due_cents),
        pay_type: r.pay_type, status: r.status, payment_status: r.payment_status,
        created_at: r.created_at,
      })),
    });
  } catch (err) { next(err); }
});

router.patch('/reservations/:id/status', async (req, res, next) => {
  try {
    const status = str((req.body || {}).status, 40);
    if (!Object.prototype.hasOwnProperty.call(RESERVATION_TRANSITIONS, status)) {
      throw httpError(400, 'Status inválido.');
    }
    await withTransaction(async (client) => {
      const locked = (await client.query(
        'SELECT * FROM reservations WHERE id = $1 FOR UPDATE', [req.params.id]
      )).rows[0];
      if (!locked) throw httpError(404, 'Reserva não encontrada.');
      if (locked.status === status) return;
      const allowed = RESERVATION_TRANSITIONS[locked.status];
      if (!allowed || !allowed.has(status)) {
        throw httpError(409, `Transição de "${locked.status}" para "${status}" não permitida.`);
      }
      if (status === 'confirmada' && locked.status === 'aguardando_pagamento') {
        await mp.markPaidByCode(client, locked.code, 'manual');
      } else if (status === 'cancelada' || status === 'expirada' || status === 'estornada') {
        if (locked.seats_decremented && locked.trip_id) {
          await mp.restoreTripSeats(client, locked.trip_id, locked.travelers);
        }
        await client.query(
          'UPDATE reservations SET status = $1, seats_decremented = false, updated_at = now() WHERE id = $2',
          [status, locked.id]
        );
      } else {
        await client.query(
          'UPDATE reservations SET status = $1, updated_at = now() WHERE id = $2',
          [status, locked.id]
        );
      }
    });
    res.json({ ok: true, status });
  } catch (err) { next(err); }
});

// ---------- Configurações ----------
router.get('/settings', async (req, res, next) => {
  try { res.json({ settings: await getSettings() }); } catch (err) { next(err); }
});

router.put('/settings', async (req, res, next) => {
  try {
    const body = req.body || {};
    const updates = {};
    if (body.whatsapp != null) {
      const whatsapp = digits(body.whatsapp);
      if (whatsapp.length < 10) throw httpError(400, 'WhatsApp inválido (use DDI + DDD + número).');
      updates.whatsapp = whatsapp;
    }
    if (body.email != null) {
      if (body.email && !isEmail(body.email)) throw httpError(400, 'E-mail inválido.');
      updates.email = str(body.email, 160);
    }
    if (body.sinalPct != null) updates.sinalPct = intInRange(body.sinalPct, 1, 100, 30);
    if (body.mpLinkGeral != null) updates.mpLinkGeral = validatePaymentUrl(body.mpLinkGeral);
    if (body.valoresExemplo != null) updates.valoresExemplo = Boolean(body.valoresExemplo);
    for (const [key, value] of Object.entries(updates)) {
      await query(
        `INSERT INTO settings (key, value) VALUES ($1, $2)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        [key, JSON.stringify(value)]
      );
    }
    res.json({ settings: await getSettings() });
  } catch (err) { next(err); }
});

module.exports = router;
