// Integração Mercado Pago via API REST (fetch nativo, sem SDK).
// Com MP_ACCESS_TOKEN: cria preferência do Checkout Pro (Pix e cartão).
// Sem token: quem chama usa link de pagamento cadastrado ou WhatsApp.
const crypto = require('crypto');
const { withTransaction } = require('./db');
const { httpError } = require('./utils');

const API = 'https://api.mercadopago.com';
const configured = () => Boolean(process.env.MP_ACCESS_TOKEN);
const publicUrl = () => String(process.env.PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, '');

async function mpFetch(path, options = {}) {
  const res = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`Mercado Pago respondeu ${res.status}`);
    err.mpBody = body;
    throw err;
  }
  return body;
}

// items: [{ title, quantity, unit_price }] em reais. Retorna { preferenceId, checkoutUrl }.
async function createPreference({ code, items, payerEmail, expiresAt }) {
  const base = publicUrl();
  const useAutoReturn = /^https?:\/\/(?!localhost\b|127\.0\.0\.1\b)/i.test(base);
  const now = Date.now();
  const expTo = expiresAt ? new Date(expiresAt) : new Date(now + 30 * 60 * 1000);
  const pref = await mpFetch('/checkout/preferences', {
    method: 'POST',
    body: JSON.stringify({
      items: items.map((i) => ({
        title: String(i.title).slice(0, 120),
        quantity: i.quantity,
        unit_price: Math.round(i.unit_price * 100) / 100,
        currency_id: 'BRL',
      })),
      external_reference: code,
      payer: payerEmail ? { email: payerEmail } : undefined,
      back_urls: {
        success: `${base}/?pagamento=sucesso&codigo=${encodeURIComponent(code)}`,
        pending: `${base}/?pagamento=pendente&codigo=${encodeURIComponent(code)}`,
        failure: `${base}/?pagamento=falha&codigo=${encodeURIComponent(code)}`,
      },
      ...(useAutoReturn ? { auto_return: 'approved' } : {}),
      notification_url: `${base}/api/webhooks/mercadopago`,
      statement_descriptor: 'DUMASTREKK',
      expires: true,
      expiration_date_from: new Date(now).toISOString(),
      expiration_date_to: expTo.toISOString(),
    }),
  });
  const sandbox = String(process.env.MP_SANDBOX || '').toLowerCase() === 'true';
  return {
    preferenceId: pref.id,
    checkoutUrl: (sandbox && pref.sandbox_init_point) || pref.init_point,
  };
}

async function getPayment(paymentId) {
  return mpFetch(`/v1/payments/${encodeURIComponent(paymentId)}`);
}

const WEBHOOK_MAX_AGE_SECONDS = 300;

// Valida a assinatura do webhook (fail-closed quando MP_WEBHOOK_SECRET não está definido).
// Manifestação oficial: id:<data.id>;request-id:<x-request-id>;ts:<ts>;
function verifyWebhookSignature(req) {
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (!secret) return false;
  const signature = req.get('x-signature') || '';
  const requestId = req.get('x-request-id') || '';
  const parts = {};
  for (const segment of signature.split(',')) {
    const idx = segment.indexOf('=');
    if (idx <= 0) continue;
    const k = segment.slice(0, idx).trim();
    const v = segment.slice(idx + 1).trim();
    if (k) parts[k] = v;
  }
  const dataId = (req.body && req.body.data && req.body.data.id)
    || req.query['data.id']
    || req.query.id
    || '';
  if (!parts.ts || !parts.v1 || !dataId) return false;
  const tsRaw = Number(parts.ts);
  if (!Number.isFinite(tsRaw) || tsRaw <= 0) return false;
  const tsSec = tsRaw > 1e12 ? Math.floor(tsRaw / 1000) : Math.floor(tsRaw);
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsSec) > WEBHOOK_MAX_AGE_SECONDS) return false;

  const v1Hex = parts.v1.toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(v1Hex)) return false;
  const manifest = `id:${String(dataId).toLowerCase()};request-id:${requestId};ts:${parts.ts};`;
  const expected = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(v1Hex, 'hex'));
  } catch {
    return false;
  }
}

async function restoreOrderStock(client, orderId) {
  const items = (await client.query(
    'SELECT product_id, SUM(quantity)::int AS quantity FROM order_items WHERE order_id = $1 AND product_id IS NOT NULL GROUP BY product_id ORDER BY product_id ASC',
    [orderId]
  )).rows;
  for (const item of items) {
    await client.query(
      'UPDATE products SET stock = stock + $1, updated_at = now() WHERE id = $2 AND stock IS NOT NULL',
      [item.quantity, item.product_id]
    );
  }
}

async function restoreTripSeats(client, tripId, travelers) {
  if (!tripId) return;
  await client.query(
    `UPDATE trips
        SET seats_remaining = LEAST(seats_total, seats_remaining + $1),
            status = CASE WHEN status = 'esgotado' AND seats_remaining + $1 > 0 THEN 'abertas' ELSE status END,
            updated_at = now()
      WHERE id = $2`,
    [travelers, tripId]
  );
}

// Marca pedido/reserva como pago e baixa estoque/vagas uma única vez (idempotente).
// Só transiciona a partir de aguardando_pagamento; nunca re-decrementa registros cancelados/expirados/estornados.
async function markPaidByCode(client, code, paymentStatus = 'approved', { paidCents = null, fromWebhook = false } = {}) {
  const order = (await client.query(
    'SELECT * FROM orders WHERE code = $1 FOR UPDATE', [code]
  )).rows[0];
  if (order) {
    if (order.status === 'aguardando_pagamento') {
      if (!order.stock_decremented) {
        const items = (await client.query(
          'SELECT product_id, SUM(quantity)::int AS quantity FROM order_items WHERE order_id = $1 AND product_id IS NOT NULL GROUP BY product_id ORDER BY product_id ASC',
          [order.id]
        )).rows;
        const lockedProducts = [];
        for (const item of items) {
          const product = (await client.query(
            'SELECT id, name, stock FROM products WHERE id = $1 FOR UPDATE',
            [item.product_id]
          )).rows[0];
          if (product && product.stock != null) {
            if (product.stock < item.quantity) {
              if (fromWebhook) {
                await client.query(
                  `UPDATE orders
                      SET payment_status = $1,
                          paid_cents = COALESCE($2, paid_cents),
                          reconciliation_status = 'oversold_refund_required',
                          updated_at = now()
                    WHERE id = $3`,
                  [paymentStatus, paidCents ?? order.total_cents, order.id]
                );
                return { kind: 'order', id: order.id, reconciliation: 'oversold_refund_required' };
              }
              throw httpError(409, `Estoque insuficiente para ${product.name}.`);
            }
            lockedProducts.push({ id: item.product_id, quantity: item.quantity });
          }
        }
        for (const p of lockedProducts) {
          await client.query(
            'UPDATE products SET stock = stock - $1, updated_at = now() WHERE id = $2',
            [p.quantity, p.id]
          );
        }
      }
      await client.query(
        `UPDATE orders
            SET status = 'pago',
                payment_status = $1,
                paid_cents = COALESCE($2, total_cents),
                reconciliation_status = 'ok',
                stock_decremented = true,
                updated_at = now()
          WHERE id = $3`,
        [paymentStatus, paidCents, order.id]
      );
      return { kind: 'order', id: order.id };
    }
    if (['pago', 'enviado', 'entregue'].includes(order.status)) {
      await client.query(
        `UPDATE orders
            SET payment_status = $1,
                paid_cents = COALESCE($2, paid_cents),
                updated_at = now()
          WHERE id = $3`,
        [paymentStatus, paidCents, order.id]
      );
      return { kind: 'order', id: order.id };
    }
    // cancelado / expirado / estornado / em_disputa
    if (fromWebhook) {
      await client.query(
        `UPDATE orders
            SET payment_status = $1,
                paid_cents = COALESCE($2, paid_cents),
                reconciliation_status = 'late_payment_refund_required',
                updated_at = now()
          WHERE id = $3`,
        [paymentStatus, paidCents ?? order.total_cents, order.id]
      );
      return { kind: 'order', id: order.id, reconciliation: 'late_payment_refund_required' };
    }
    throw httpError(409, `Pedido em status "${order.status}" não pode ser marcado como pago.`);
  }

  const reservation = (await client.query(
    'SELECT * FROM reservations WHERE code = $1 FOR UPDATE', [code]
  )).rows[0];
  if (reservation) {
    if (reservation.status === 'aguardando_pagamento') {
      if (!reservation.seats_decremented && reservation.trip_id) {
        const trip = (await client.query(
          'SELECT id, seats_remaining FROM trips WHERE id = $1 FOR UPDATE',
          [reservation.trip_id]
        )).rows[0];
        if (trip) {
          if (trip.seats_remaining < reservation.travelers) {
            if (fromWebhook) {
              await client.query(
                `UPDATE reservations
                    SET payment_status = $1,
                        paid_cents = COALESCE($2, paid_cents),
                        reconciliation_status = 'oversold_refund_required',
                        updated_at = now()
                  WHERE id = $3`,
                [paymentStatus, paidCents ?? reservation.due_cents, reservation.id]
              );
              return { kind: 'reservation', id: reservation.id, reconciliation: 'oversold_refund_required' };
            }
            throw httpError(409, 'Não há vagas suficientes nesta saída.');
          }
          await client.query(
            `UPDATE trips SET seats_remaining = seats_remaining - $1,
               status = CASE WHEN seats_remaining - $1 <= 0 THEN 'esgotado' ELSE status END,
               updated_at = now() WHERE id = $2`,
            [reservation.travelers, reservation.trip_id]
          );
        }
      }
      await client.query(
        `UPDATE reservations
            SET status = 'confirmada',
                payment_status = $1,
                paid_cents = COALESCE($2, due_cents),
                reconciliation_status = 'ok',
                seats_decremented = true,
                updated_at = now()
          WHERE id = $3`,
        [paymentStatus, paidCents, reservation.id]
      );
      return { kind: 'reservation', id: reservation.id };
    }
    if (reservation.status === 'confirmada') {
      await client.query(
        `UPDATE reservations
            SET payment_status = $1,
                paid_cents = COALESCE($2, paid_cents),
                updated_at = now()
          WHERE id = $3`,
        [paymentStatus, paidCents, reservation.id]
      );
      return { kind: 'reservation', id: reservation.id };
    }
    if (fromWebhook) {
      await client.query(
        `UPDATE reservations
            SET payment_status = $1,
                paid_cents = COALESCE($2, paid_cents),
                reconciliation_status = 'late_payment_refund_required',
                updated_at = now()
          WHERE id = $3`,
        [paymentStatus, paidCents ?? reservation.due_cents, reservation.id]
      );
      return { kind: 'reservation', id: reservation.id, reconciliation: 'late_payment_refund_required' };
    }
    throw httpError(409, `Reserva em status "${reservation.status}" não pode ser confirmada.`);
  }
  return null;
}

const REVERSAL_STATUSES = new Set(['refunded', 'charged_back', 'cancelled', 'in_mediation']);

// Processa um pagamento consultado na API do MP e atualiza o banco.
async function applyPayment(payment) {
  const code = payment.external_reference || '';
  const currencyId = String(payment.currency_id || '').toUpperCase();
  const amountCents = payment.transaction_amount != null
    ? Math.round(Number(payment.transaction_amount) * 100) : null;
  return withTransaction(async (client) => {
    let linked = null;
    const orderRow = code
      ? (await client.query('SELECT * FROM orders WHERE code = $1 FOR UPDATE', [code])).rows[0]
      : null;
    const resRow = !orderRow && code
      ? (await client.query('SELECT * FROM reservations WHERE code = $1 FOR UPDATE', [code])).rows[0]
      : null;

    if (currencyId && currencyId !== 'BRL') {
      console.warn(`[mercadopago] moeda divergente para ${code}: currency_id=${currencyId}`);
      if (orderRow) {
        linked = { kind: 'order', id: orderRow.id };
        await client.query(
          `UPDATE orders SET payment_status = 'currency_mismatch', reconciliation_status = 'currency_mismatch', updated_at = now() WHERE id = $1`,
          [orderRow.id]
        );
      } else if (resRow) {
        linked = { kind: 'reservation', id: resRow.id };
        await client.query(
          `UPDATE reservations SET payment_status = 'currency_mismatch', reconciliation_status = 'currency_mismatch', updated_at = now() WHERE id = $1`,
          [resRow.id]
        );
      }
    } else if (payment.status === 'approved' && code) {
      if (orderRow) {
        if (amountCents == null || amountCents !== orderRow.total_cents) {
          console.warn(`[mercadopago] valor divergente para pedido ${code}: pago=${amountCents}, esperado=${orderRow.total_cents}`);
          linked = { kind: 'order', id: orderRow.id };
          await client.query(
            `UPDATE orders SET payment_status = 'amount_mismatch', paid_cents = $1, reconciliation_status = 'amount_mismatch', updated_at = now() WHERE id = $2`,
            [amountCents || 0, orderRow.id]
          );
        } else {
          linked = await markPaidByCode(client, code, payment.status, { paidCents: amountCents, fromWebhook: true });
        }
      } else if (resRow) {
        if (amountCents == null || amountCents !== resRow.due_cents) {
          console.warn(`[mercadopago] valor divergente para reserva ${code}: pago=${amountCents}, esperado=${resRow.due_cents}`);
          linked = { kind: 'reservation', id: resRow.id };
          await client.query(
            `UPDATE reservations SET payment_status = 'amount_mismatch', paid_cents = $1, reconciliation_status = 'amount_mismatch', updated_at = now() WHERE id = $2`,
            [amountCents || 0, resRow.id]
          );
        } else {
          linked = await markPaidByCode(client, code, payment.status, { paidCents: amountCents, fromWebhook: true });
        }
      }
    } else if (REVERSAL_STATUSES.has(payment.status) && code) {
      const isDispute = payment.status === 'in_mediation';
      if (orderRow) {
        linked = { kind: 'order', id: orderRow.id };
        if (orderRow.status === 'pago' || orderRow.status === 'em_disputa') {
          const nextStatus = isDispute ? 'em_disputa' : 'estornado';
          if (nextStatus === 'estornado' && orderRow.stock_decremented) {
            await restoreOrderStock(client, orderRow.id);
          }
          await client.query(
            `UPDATE orders
                SET status = $1,
                    payment_status = $2,
                    stock_decremented = CASE WHEN $1 = 'estornado' THEN false ELSE stock_decremented END,
                    reconciliation_status = CASE WHEN $1 = 'em_disputa' THEN 'in_dispute' ELSE 'ok' END,
                    updated_at = now()
              WHERE id = $3`,
            [nextStatus, payment.status, orderRow.id]
          );
        } else if (['enviado', 'entregue'].includes(orderRow.status)) {
          await client.query(
            `UPDATE orders SET payment_status = $1, reconciliation_status = 'dispute_after_fulfillment', updated_at = now() WHERE id = $2`,
            [payment.status, orderRow.id]
          );
        } else {
          await client.query(
            'UPDATE orders SET payment_status = $1, updated_at = now() WHERE id = $2',
            [payment.status, orderRow.id]
          );
        }
      } else if (resRow) {
        linked = { kind: 'reservation', id: resRow.id };
        if (resRow.status === 'confirmada' || resRow.status === 'em_disputa') {
          const nextStatus = isDispute ? 'em_disputa' : 'estornada';
          if (nextStatus === 'estornada' && resRow.seats_decremented) {
            await restoreTripSeats(client, resRow.trip_id, resRow.travelers);
          }
          await client.query(
            `UPDATE reservations
                SET status = $1,
                    payment_status = $2,
                    seats_decremented = CASE WHEN $1 = 'estornada' THEN false ELSE seats_decremented END,
                    reconciliation_status = CASE WHEN $1 = 'em_disputa' THEN 'in_dispute' ELSE 'ok' END,
                    updated_at = now()
              WHERE id = $3`,
            [nextStatus, payment.status, resRow.id]
          );
        } else {
          await client.query(
            'UPDATE reservations SET payment_status = $1, updated_at = now() WHERE id = $2',
            [payment.status, resRow.id]
          );
        }
      }
    } else if (code) {
      if (orderRow) {
        linked = { kind: 'order', id: orderRow.id };
        await client.query(
          'UPDATE orders SET payment_status = $1, updated_at = now() WHERE id = $2',
          [payment.status, orderRow.id]
        );
      } else if (resRow) {
        linked = { kind: 'reservation', id: resRow.id };
        await client.query(
          'UPDATE reservations SET payment_status = $1, updated_at = now() WHERE id = $2',
          [payment.status, resRow.id]
        );
      }
    }

    await client.query(
      `INSERT INTO payments (provider_payment_id, external_reference, order_id, reservation_id, status, amount_cents, currency_id, raw)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (provider, provider_payment_id) DO UPDATE
         SET status = EXCLUDED.status, amount_cents = EXCLUDED.amount_cents,
             currency_id = EXCLUDED.currency_id, raw = EXCLUDED.raw, updated_at = now()`,
      [
        String(payment.id), code || null,
        linked && linked.kind === 'order' ? linked.id : null,
        linked && linked.kind === 'reservation' ? linked.id : null,
        payment.status || '', amountCents, currencyId || 'BRL',
        JSON.stringify({
          id: payment.id, status: payment.status,
          status_detail: payment.status_detail,
          currency_id: currencyId || null,
          payment_method_id: payment.payment_method_id,
          payment_type_id: payment.payment_type_id,
          transaction_amount: payment.transaction_amount,
          external_reference: payment.external_reference,
          date_approved: payment.date_approved || null,
        }),
      ]
    );
    return linked;
  });
}

module.exports = {
  configured, createPreference, getPayment, verifyWebhookSignature,
  markPaidByCode, applyPayment, restoreOrderStock, restoreTripSeats,
};
