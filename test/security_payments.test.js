process.env.NODE_ENV = 'test';
require('dotenv').config({ path: ['.env.local', '.env'], quiet: true });

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const db = require('../src/db');
const mp = require('../src/mercadopago');
const auth = require('../src/auth');
const utils = require('../src/utils');
const app = require('../src/app');
const publicRouter = require('../src/routes/public');

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

function signWebhook({ secret, dataId, requestId = 'req-123', ts }) {
  const manifest = `id:${String(dataId).toLowerCase()};request-id:${requestId};ts:${ts};`;
  const v1 = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  return { xSignature: `ts=${ts},v1=${v1}`, xRequestId: requestId };
}

describe('Unit: Webhook signature & Auth & Utils', () => {
  it('verifyWebhookSignature fails closed when MP_WEBHOOK_SECRET is missing', () => {
    const prev = process.env.MP_WEBHOOK_SECRET;
    delete process.env.MP_WEBHOOK_SECRET;
    try {
      const req = { get: () => '', body: { data: { id: '123' } }, query: {} };
      assert.equal(mp.verifyWebhookSignature(req), false);
    } finally {
      if (prev !== undefined) process.env.MP_WEBHOOK_SECRET = prev;
    }
  });

  it('verifyWebhookSignature enforces ts freshness (<=300s) and parses uppercase hex / extra =', () => {
    const prev = process.env.MP_WEBHOOK_SECRET;
    process.env.MP_WEBHOOK_SECRET = 'test-webhook-secret-123456';
    try {
      const nowSec = Math.floor(Date.now() / 1000);
      const { xSignature, xRequestId } = signWebhook({
        secret: process.env.MP_WEBHOOK_SECRET,
        dataId: '987654321',
        ts: nowSec,
      });
      const validReq = {
        get: (h) => (h.toLowerCase() === 'x-signature' ? xSignature.toUpperCase().replace('V1=', 'v1=').replace('TS=', 'ts=') : xRequestId),
        body: { data: { id: '987654321' } },
        query: {},
      };
      assert.equal(mp.verifyWebhookSignature(validReq), true);

      const staleTs = nowSec - 301;
      const stale = signWebhook({
        secret: process.env.MP_WEBHOOK_SECRET,
        dataId: '987654321',
        ts: staleTs,
      });
      const staleReq = {
        get: (h) => (h.toLowerCase() === 'x-signature' ? stale.xSignature : stale.xRequestId),
        body: { data: { id: '987654321' } },
        query: {},
      };
      assert.equal(mp.verifyWebhookSignature(staleReq), false);
    } finally {
      if (prev !== undefined) process.env.MP_WEBHOOK_SECRET = prev;
      else delete process.env.MP_WEBHOOK_SECRET;
    }
  });

  it('genCode uses >=6 random chars and validatePaymentUrl blocks javascript: URIs', () => {
    const code = utils.genCode();
    assert.match(code, /^DT-\d{4}-[A-Z2-9]{6,}$/);
    assert.throws(() => utils.validatePaymentUrl('javascript:alert(1)'), /inválido/i);
    assert.throws(() => utils.validatePaymentUrl('http://evil.example.com/pay'), /inválido/i);
    assert.equal(utils.validatePaymentUrl('https://mpago.la/abc123'), 'https://mpago.la/abc123');
    assert.equal(utils.validatePaymentUrl(''), '');
  });

  it('requireAdmin pins HS256 and rejects non-HS256 tokens', () => {
    const token = auth.signAdmin({ id: 'admin-1', email: 'a@b.com' });
    const decoded = jwt.decode(token, { complete: true });
    assert.equal(decoded.header.alg, 'HS256');

    const forged = jwt.sign({ sub: 'admin-1', email: 'a@b.com', role: 'admin' }, 'any', { algorithm: 'HS384' });
    let nextErr = null;
    auth.requireAdmin({ get: () => `Bearer ${forged}` }, {}, (err) => { nextErr = err; });
    assert.equal(nextErr?.status, 401);
  });
});

describe('Integration: Concurrency, TTL, State Machine, Admin & Headers', () => {
  let server;
  let baseUrl;
  let adminToken;
  const createdProductIds = [];
  const createdTripIds = [];
  const createdOrderCodes = [];
  const createdResCodes = [];
  const createdEventKeys = [];
  const createdPaymentIds = [];

  before(async () => {
    const started = await startServer();
    server = started.server;
    baseUrl = started.baseUrl;
    adminToken = auth.signAdmin({ id: '00000000-0000-0000-0000-000000000001', email: 'test-admin@dumastrekk.local' });
  });

  after(async () => {
    if (createdPaymentIds.length) {
      await db.query('DELETE FROM payments WHERE provider_payment_id = ANY($1)', [createdPaymentIds]);
    }
    if (createdEventKeys.length) {
      await db.query('DELETE FROM webhook_events WHERE event_key = ANY($1)', [createdEventKeys]);
    }
    if (createdOrderCodes.length) {
      await db.query('DELETE FROM orders WHERE code = ANY($1)', [createdOrderCodes]);
    }
    if (createdResCodes.length) {
      await db.query('DELETE FROM reservations WHERE code = ANY($1)', [createdResCodes]);
    }
    if (createdProductIds.length) {
      await db.query('DELETE FROM products WHERE id = ANY($1)', [createdProductIds]);
    }
    if (createdTripIds.length) {
      await db.query('DELETE FROM trips WHERE id = ANY($1)', [createdTripIds]);
    }
    await db.query("DELETE FROM settings WHERE key = 'secret_internal_test_key'");
    await new Promise((resolve) => server.close(resolve));
    await db.closePool();
  });

  it('sets CSP header and masks non-allowlisted settings', async () => {
    await db.query(
      "INSERT INTO settings (key, value) VALUES ('secret_internal_test_key', '\"top-secret\"'::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value"
    );
    const res = await fetch(`${baseUrl}/api/settings`);
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('content-security-policy')?.includes("script-src 'self'"));
    const body = await res.json();
    assert.equal(body.settings.secret_internal_test_key, undefined);
    assert.ok('whatsapp' in body.settings);
  });

  it('POST /api/orders decrements stock atomically, prevents oversell, and requires non-empty variant', async () => {
    const slug = `test-prod-${Date.now()}`;
    const prod = (await db.query(
      `INSERT INTO products (slug, name, price_cents, variations, stock, active)
       VALUES ($1, 'Camiseta Teste', 5000, '["P","M"]'::jsonb, 1, true) RETURNING *`,
      [slug]
    )).rows[0];
    createdProductIds.push(prod.id);

    // Empty variant rejected when variations exist
    const badVar = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'Tester',
        whatsapp: '21999999999',
        items: [{ productId: prod.id, variant: '', qty: 1 }],
      }),
    });
    assert.equal(badVar.status, 400);

    // Concurrent orders for last 1 item in stock: 1 succeeds, 1 gets 409
    const payload = {
      nome: 'Tester',
      whatsapp: '21999999999',
      items: [{ productId: prod.id, variant: 'M', qty: 1 }],
    };
    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
      fetch(`${baseUrl}/api/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [201, 409]);

    const winner = r1.status === 201 ? await r1.json() : await r2.json();
    createdOrderCodes.push(winner.code);

    const prodAfter = (await db.query('SELECT stock FROM products WHERE id = $1', [prod.id])).rows[0];
    assert.equal(prodAfter.stock, 0);

    // Admin cannot delete product with active order
    const delRes = await fetch(`${baseUrl}/api/admin/products/${prod.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(delRes.status, 409);

    // Admin cannot jump aguardando_pagamento -> enviado
    const orderRow = (await db.query('SELECT id FROM orders WHERE code = $1', [winner.code])).rows[0];
    const jumpRes = await fetch(`${baseUrl}/api/admin/orders/${orderRow.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'enviado' }),
    });
    assert.equal(jumpRes.status, 409);
  });

  it('TTL sweep expires pending order and restores stock, and late payment flags reconciliation_status', async () => {
    const slug = `test-ttl-${Date.now()}`;
    const prod = (await db.query(
      `INSERT INTO products (slug, name, price_cents, variations, stock, active)
       VALUES ($1, 'Garrafa Teste', 4000, '[]'::jsonb, 3, true) RETURNING *`,
      [slug]
    )).rows[0];
    createdProductIds.push(prod.id);

    const res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'TTL User',
        whatsapp: '21988887777',
        items: [{ productId: prod.id, qty: 2 }],
      }),
    });
    assert.equal(res.status, 201);
    const { code } = await res.json();
    createdOrderCodes.push(code);

    // Force expires_at into the past and run sweep
    await db.query("UPDATE orders SET expires_at = now() - interval '1 minute' WHERE code = $1", [code]);
    await db.withTransaction((client) => publicRouter.expirePendingHolds(client));

    const expiredOrder = (await db.query('SELECT status, stock_decremented FROM orders WHERE code = $1', [code])).rows[0];
    assert.equal(expiredOrder.status, 'expirado');
    assert.equal(expiredOrder.stock_decremented, false);

    const prodRestored = (await db.query('SELECT stock FROM products WHERE id = $1', [prod.id])).rows[0];
    assert.equal(prodRestored.stock, 3);

    // Late approved webhook for expired order must NOT decrement stock or mark pago
    const payId = String(Date.now());
    createdPaymentIds.push(payId);
    await mp.applyPayment({
      id: payId,
      status: 'approved',
      currency_id: 'BRL',
      transaction_amount: 80,
      external_reference: code,
    });
    const afterLate = (await db.query('SELECT status, stock_decremented, reconciliation_status FROM orders WHERE code = $1', [code])).rows[0];
    assert.equal(afterLate.status, 'expirado');
    assert.equal(afterLate.stock_decremented, false);
    assert.equal(afterLate.reconciliation_status, 'late_payment_refund_required');
  });

  it('POST /api/reservations rejects due <= 0 and decrements seats on creation', async () => {
    const slugZero = `test-trip-zero-${Date.now()}`;
    const tripZero = (await db.query(
      `INSERT INTO trips (slug, name, start_date, seats_total, seats_remaining, price_cents, deposit_percent, status)
       VALUES ($1, 'Trip Gratis', '2027-05-01', 10, 10, 0, 30, 'abertas') RETURNING *`,
      [slugZero]
    )).rows[0];
    createdTripIds.push(tripZero.id);

    const badRes = await fetch(`${baseUrl}/api/reservations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tripId: tripZero.id,
        travelers: 1,
        nome: 'Zero User',
        whatsapp: '21977776666',
        email: 'zero@example.com',
      }),
    });
    assert.equal(badRes.status, 400);

    const slugPaid = `test-trip-paid-${Date.now()}`;
    const tripPaid = (await db.query(
      `INSERT INTO trips (slug, name, start_date, seats_total, seats_remaining, price_cents, deposit_percent, status)
       VALUES ($1, 'Trip Paga', '2027-06-01', 5, 5, 10000, 30, 'abertas') RETURNING *`,
      [slugPaid]
    )).rows[0];
    createdTripIds.push(tripPaid.id);

    const okRes = await fetch(`${baseUrl}/api/reservations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tripId: tripPaid.id,
        travelers: 2,
        nome: 'Paid User',
        whatsapp: '21977776666',
        email: 'paid@example.com',
      }),
    });
    assert.equal(okRes.status, 201);
    const body = await okRes.json();
    createdResCodes.push(body.code);

    const tripAfter = (await db.query('SELECT seats_remaining FROM trips WHERE id = $1', [tripPaid.id])).rows[0];
    assert.equal(tripAfter.seats_remaining, 3);

    // Currency mismatch check
    const payId = String(Date.now() + 1);
    createdPaymentIds.push(payId);
    await mp.applyPayment({
      id: payId,
      status: 'approved',
      currency_id: 'USD',
      transaction_amount: 60,
      external_reference: body.code,
    });
    const resAfterUsd = (await db.query('SELECT status, reconciliation_status FROM reservations WHERE code = $1', [body.code])).rows[0];
    assert.equal(resAfterUsd.status, 'aguardando_pagamento');
    assert.equal(resAfterUsd.reconciliation_status, 'currency_mismatch');

    // Valid BRL approval -> confirmada, then refunded -> estornada & seats restored
    const payIdBrl = String(Date.now() + 2);
    createdPaymentIds.push(payIdBrl);
    await mp.applyPayment({
      id: payIdBrl,
      status: 'approved',
      currency_id: 'BRL',
      transaction_amount: 60,
      external_reference: body.code,
    });
    const resConfirmed = (await db.query('SELECT status, paid_cents FROM reservations WHERE code = $1', [body.code])).rows[0];
    assert.equal(resConfirmed.status, 'confirmada');
    assert.equal(resConfirmed.paid_cents, 6000);

    await mp.applyPayment({
      id: payIdBrl,
      status: 'refunded',
      currency_id: 'BRL',
      transaction_amount: 60,
      external_reference: body.code,
    });
    const resRefunded = (await db.query('SELECT status, seats_decremented FROM reservations WHERE code = $1', [body.code])).rows[0];
    assert.equal(resRefunded.status, 'estornada');
    assert.equal(resRefunded.seats_decremented, false);

    const tripRestored = (await db.query('SELECT seats_remaining FROM trips WHERE id = $1', [tripPaid.id])).rows[0];
    assert.equal(tripRestored.seats_remaining, 5);
  });

  it('Webhook route validates paymentId format and deduplicates via webhook_events', async () => {
    const prevToken = process.env.MP_ACCESS_TOKEN;
    const prevSecret = process.env.MP_WEBHOOK_SECRET;
    process.env.MP_ACCESS_TOKEN = 'TEST-TOKEN';
    process.env.MP_WEBHOOK_SECRET = 'test-secret-webhook';

    try {
      const ts = Math.floor(Date.now() / 1000);
      const badSig = signWebhook({ secret: process.env.MP_WEBHOOK_SECRET, dataId: 'not-a-number', ts });
      const badRes = await fetch(`${baseUrl}/api/webhooks/mercadopago`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-signature': badSig.xSignature,
          'x-request-id': badSig.xRequestId,
        },
        body: JSON.stringify({ type: 'payment', data: { id: 'not-a-number' } }),
      });
      assert.equal(badRes.status, 400);

      // Seed a processed webhook_event and verify deduplication returns 200 without calling MP API
      const eventKey = `evt-dedup-${Date.now()}`;
      createdEventKeys.push(eventKey);
      await db.query(
        `INSERT INTO webhook_events (provider, event_key, event_type, resource_id, payload, status, processed_at)
         VALUES ('mercadopago', $1, 'payment', '123456', '{}'::jsonb, 'processed', now())`,
        [eventKey]
      );
      const validSig = signWebhook({ secret: process.env.MP_WEBHOOK_SECRET, dataId: '123456', ts });
      const dedupRes = await fetch(`${baseUrl}/api/webhooks/mercadopago`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-signature': validSig.xSignature,
          'x-request-id': validSig.xRequestId,
        },
        body: JSON.stringify({ id: eventKey, type: 'payment', data: { id: '123456' } }),
      });
      assert.equal(dedupRes.status, 200);
      const dedupBody = await dedupRes.json();
      assert.equal(dedupBody.deduplicated, true);
    } finally {
      if (prevToken !== undefined) process.env.MP_ACCESS_TOKEN = prevToken;
      else delete process.env.MP_ACCESS_TOKEN;
      if (prevSecret !== undefined) process.env.MP_WEBHOOK_SECRET = prevSecret;
      else delete process.env.MP_WEBHOOK_SECRET;
    }
  });
});
