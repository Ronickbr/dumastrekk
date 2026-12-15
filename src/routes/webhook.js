const express = require('express');
const mp = require('../mercadopago');
const { query } = require('../db');
const { rateLimit } = require('../auth');

const router = express.Router();

// Webhook do Mercado Pago: valida assinatura, deduplica via webhook_events,
// consulta o pagamento na API e atualiza pedido/reserva de forma idempotente.
router.post('/mercadopago', rateLimit({ windowMs: 60 * 1000, max: 120 }), async (req, res) => {
  let eventId = null;
  try {
    if (!mp.configured()) return res.json({ ok: true, ignored: 'sem MP_ACCESS_TOKEN' });
    if (!mp.verifyWebhookSignature(req)) {
      return res.status(401).json({ ok: false, error: 'Assinatura inválida.' });
    }
    const body = req.body || {};
    const type = String(body.type || req.query.type || req.query.topic || '').trim();
    const rawPaymentId = (body.data && body.data.id) || req.query['data.id'] || req.query.id;
    if (type && type !== 'payment') return res.json({ ok: true, ignored: type });
    if (rawPaymentId == null || rawPaymentId === '') {
      return res.json({ ok: true, ignored: 'sem id de pagamento' });
    }
    const paymentId = String(rawPaymentId).trim();
    if (!/^\d+$/.test(paymentId)) {
      return res.status(400).json({ ok: false, error: 'ID de pagamento inválido.' });
    }

    const requestId = req.get('x-request-id') || '';
    const eventKey = body.id
      ? String(body.id)
      : `payment:${paymentId}:${requestId}:${String(body.action || '')}`.slice(0, 200);

    const inserted = await query(
      `INSERT INTO webhook_events (provider, event_key, event_type, resource_id, payload, status, attempts)
       VALUES ('mercadopago', $1, $2, $3, $4, 'pending', 1)
       ON CONFLICT (provider, event_key) DO NOTHING
       RETURNING id, status`,
      [eventKey, type || 'payment', paymentId, JSON.stringify(body)]
    );

    if (inserted.rows[0]) {
      eventId = inserted.rows[0].id;
    } else {
      const existing = (await query(
        `SELECT id, status FROM webhook_events WHERE provider = 'mercadopago' AND event_key = $1`,
        [eventKey]
      )).rows[0];
      if (existing) {
        if (existing.status === 'processed') {
          return res.json({ ok: true, deduplicated: true });
        }
        eventId = existing.id;
        await query(
          `UPDATE webhook_events SET status = 'pending', attempts = attempts + 1 WHERE id = $1`,
          [eventId]
        );
      }
    }

    const payment = await mp.getPayment(paymentId);
    await mp.applyPayment(payment);

    if (eventId) {
      await query(
        `UPDATE webhook_events SET status = 'processed', processed_at = now(), last_error = NULL WHERE id = $1`,
        [eventId]
      );
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[webhook] erro:', err.message);
    if (eventId) {
      await query(
        `UPDATE webhook_events SET status = 'failed', last_error = $1 WHERE id = $2`,
        [String(err.message || 'error').slice(0, 500), eventId]
      ).catch(() => {});
    }
    // 500 faz o Mercado Pago tentar de novo depois.
    res.status(500).json({ ok: false });
  }
});

module.exports = router;
