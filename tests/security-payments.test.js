process.env.NODE_ENV = 'test';
require('dotenv').config({ path: ['.env.local', '.env'], quiet: true });

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const jwt = require('jsonwebtoken');

const db = require('../src/db');
const mp = require('../src/mercadopago');
const auth = require('../src/auth');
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

function signWebhook({ secret, dataId, requestId = 'req-qa-1', ts }) {
  const manifest = `id:${String(dataId).toLowerCase()};request-id:${requestId};ts:${ts};`;
  const v1 = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  return { xSignature: `ts=${ts},v1=${v1}`, xRequestId: requestId };
}

describe('1. Webhook Signature Verification', () => {
  let server;
  let baseUrl;
  const createdEventKeys = [];

  before(async () => {
    ({ server, baseUrl } = await startServer());
  });

  after(async () => {
    if (createdEventKeys.length) {
      await db.query('DELETE FROM webhook_events WHERE event_key = ANY($1)', [createdEventKeys]);
    }
    await new Promise((resolve) => server.close(resolve));
  });

  it('fails closed when MP_WEBHOOK_SECRET is missing (unit + HTTP 401)', async () => {
    const prevSecret = process.env.MP_WEBHOOK_SECRET;
    const prevToken = process.env.MP_ACCESS_TOKEN;
    delete process.env.MP_WEBHOOK_SECRET;
    process.env.MP_ACCESS_TOKEN = 'TEST-TOKEN';
    try {
      const fakeReq = { get: () => '', body: { data: { id: '12345' } }, query: {} };
      assert.equal(mp.verifyWebhookSignature(fakeReq), false);

      const res = await fetch(`${baseUrl}/api/webhooks/mercadopago`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'payment', data: { id: '12345' } }),
      });
      assert.equal(res.status, 401);
    } finally {
      if (prevSecret !== undefined) process.env.MP_WEBHOOK_SECRET = prevSecret;
      if (prevToken !== undefined) process.env.MP_ACCESS_TOKEN = prevToken;
      else delete process.env.MP_ACCESS_TOKEN;
    }
  });

  it('rejects invalid/tampered signature and expired ts (>300s), accepts valid signature', async () => {
    const prevSecret = process.env.MP_WEBHOOK_SECRET;
    const prevToken = process.env.MP_ACCESS_TOKEN;
    process.env.MP_WEBHOOK_SECRET = 'qa-webhook-secret-987654321';
    process.env.MP_ACCESS_TOKEN = 'TEST-TOKEN';
    try {
      const nowSec = Math.floor(Date.now() / 1000);
      const valid = signWebhook({ secret: process.env.MP_WEBHOOK_SECRET, dataId: '555666', ts: nowSec });

      // Tampered signature (last char flipped)
      const tamperedSig = valid.xSignature.slice(0, -1) + (valid.xSignature.endsWith('0') ? '1' : '0');
      const tamperedRes = await fetch(`${baseUrl}/api/webhooks/mercadopago`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-signature': tamperedSig,
          'x-request-id': valid.xRequestId,
        },
        body: JSON.stringify({ type: 'payment', data: { id: '555666' } }),
      });
      assert.equal(tamperedRes.status, 401);

      // Expired timestamp (305s old)
      const expired = signWebhook({ secret: process.env.MP_WEBHOOK_SECRET, dataId: '555666', ts: nowSec - 305 });
      const expiredRes = await fetch(`${baseUrl}/api/webhooks/mercadopago`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-signature': expired.xSignature,
          'x-request-id': expired.xRequestId,
        },
        body: JSON.stringify({ type: 'payment', data: { id: '555666' } }),
      });
      assert.equal(expiredRes.status, 401);

      // Valid signature accepted (verify via unit + HTTP deduplication path)
      const validReq = {
        get: (h) => (h.toLowerCase() === 'x-signature' ? valid.xSignature : valid.xRequestId),
        body: { data: { id: '555666' } },
        query: {},
      };
      assert.equal(mp.verifyWebhookSignature(validReq), true);

      const eventKey = `qa-evt-${Date.now()}`;
      createdEventKeys.push(eventKey);
      await db.query(
        `INSERT INTO webhook_events (provider, event_key, event_type, resource_id, payload, status, processed_at)
         VALUES ('mercadopago', $1, 'payment', '555666', '{}'::jsonb, 'processed', now())`,
        [eventKey]
      );
      const okRes = await fetch(`${baseUrl}/api/webhooks/mercadopago`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-signature': valid.xSignature,
          'x-request-id': valid.xRequestId,
        },
        body: JSON.stringify({ id: eventKey, type: 'payment', data: { id: '555666' } }),
      });
      assert.equal(okRes.status, 200);
      const okBody = await okRes.json();
      assert.equal(okBody.ok, true);
    } finally {
      if (prevSecret !== undefined) process.env.MP_WEBHOOK_SECRET = prevSecret;
      else delete process.env.MP_WEBHOOK_SECRET;
      if (prevToken !== undefined) process.env.MP_ACCESS_TOKEN = prevToken;
      else delete process.env.MP_ACCESS_TOKEN;
    }
  });
});

describe('2. Payment & Reservation State Machine', () => {
  let server;
  let baseUrl;
  let adminToken;
  const createdProductIds = [];
  const createdTripIds = [];
  const createdOrderCodes = [];
  const createdResCodes = [];
  const createdPaymentIds = [];

  before(async () => {
    ({ server, baseUrl } = await startServer());
    adminToken = auth.signAdmin({ id: '00000000-0000-0000-0000-000000000002', email: 'qa@dumastrekk.local' });
  });

  after(async () => {
    if (createdPaymentIds.length) {
      await db.query('DELETE FROM payments WHERE provider_payment_id = ANY($1)', [createdPaymentIds]);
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
    await new Promise((resolve) => server.close(resolve));
  });

  it('rejects currency != BRL and flags amount_mismatch without confirming', async () => {
    const prod = (await db.query(
      `INSERT INTO products (slug, name, price_cents, variations, stock, active)
       VALUES ($1, 'Bota QA', 10000, '[]'::jsonb, 5, true) RETURNING *`,
      [`qa-bota-${Date.now()}`]
    )).rows[0];
    createdProductIds.push(prod.id);

    const orderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'QA Buyer',
        whatsapp: '21999990000',
        items: [{ productId: prod.id, qty: 1 }],
      }),
    });
    assert.equal(orderRes.status, 201);
    const { code: orderCode } = await orderRes.json();
    createdOrderCodes.push(orderCode);

    // Currency != BRL
    const payUsd = `qa-usd-${Date.now()}`;
    createdPaymentIds.push(payUsd);
    await mp.applyPayment({
      id: payUsd,
      status: 'approved',
      currency_id: 'USD',
      transaction_amount: 100,
      external_reference: orderCode,
    });
    let row = (await db.query('SELECT status, reconciliation_status FROM orders WHERE code = $1', [orderCode])).rows[0];
    assert.equal(row.status, 'aguardando_pagamento');
    assert.equal(row.reconciliation_status, 'currency_mismatch');

    // Amount mismatch (paid 50 instead of 100)
    const payShort = `qa-short-${Date.now()}`;
    createdPaymentIds.push(payShort);
    await mp.applyPayment({
      id: payShort,
      status: 'approved',
      currency_id: 'BRL',
      transaction_amount: 50,
      external_reference: orderCode,
    });
    row = (await db.query('SELECT status, paid_cents, reconciliation_status FROM orders WHERE code = $1', [orderCode])).rows[0];
    assert.equal(row.status, 'aguardando_pagamento');
    assert.equal(row.paid_cents, 5000);
    assert.equal(row.reconciliation_status, 'amount_mismatch');

    // Also verify reservation amount_mismatch
    const trip = (await db.query(
      `INSERT INTO trips (slug, name, start_date, seats_total, seats_remaining, price_cents, deposit_percent, status)
       VALUES ($1, 'Trip QA Mismatch', '2027-07-01', 10, 10, 20000, 50, 'abertas') RETURNING *`,
      [`qa-trip-mm-${Date.now()}`]
    )).rows[0];
    createdTripIds.push(trip.id);

    const resResp = await fetch(`${baseUrl}/api/reservations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tripId: trip.id,
        travelers: 1,
        payType: 'sinal',
        nome: 'QA Res',
        whatsapp: '21999990001',
        email: 'qares@example.com',
      }),
    });
    assert.equal(resResp.status, 201);
    const { code: resCode } = await resResp.json();
    createdResCodes.push(resCode);

    const payResShort = `qa-res-short-${Date.now()}`;
    createdPaymentIds.push(payResShort);
    await mp.applyPayment({
      id: payResShort,
      status: 'approved',
      currency_id: 'BRL',
      transaction_amount: 10, // due is 100
      external_reference: resCode,
    });
    const resRow = (await db.query('SELECT status, paid_cents, reconciliation_status FROM reservations WHERE code = $1', [resCode])).rows[0];
    assert.equal(resRow.status, 'aguardando_pagamento');
    assert.equal(resRow.paid_cents, 1000);
    assert.equal(resRow.reconciliation_status, 'amount_mismatch');
  });

  it('prevents unpaid orders/reservations from skipping states and prevents cancelled/expired from re-decrementing', async () => {
    const prod = (await db.query(
      `INSERT INTO products (slug, name, price_cents, variations, stock, active)
       VALUES ($1, 'Bastao QA', 8000, '[]'::jsonb, 4, true) RETURNING *`,
      [`qa-bastao-${Date.now()}`]
    )).rows[0];
    createdProductIds.push(prod.id);

    const orderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'QA Skip',
        whatsapp: '21999990002',
        items: [{ productId: prod.id, qty: 2 }],
      }),
    });
    assert.equal(orderRes.status, 201);
    const { code: orderCode } = await orderRes.json();
    createdOrderCodes.push(orderCode);
    const orderRow = (await db.query('SELECT id FROM orders WHERE code = $1', [orderCode])).rows[0];

    // Cannot skip aguardando_pagamento -> enviado or entregue
    for (const target of ['enviado', 'entregue']) {
      const skipRes = await fetch(`${baseUrl}/api/admin/orders/${orderRow.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status: target }),
      });
      assert.equal(skipRes.status, 409);
    }

    // Cancel order -> restores stock to 4
    const cancelRes = await fetch(`${baseUrl}/api/admin/orders/${orderRow.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'cancelado' }),
    });
    assert.equal(cancelRes.status, 200);
    const stockAfterCancel = (await db.query('SELECT stock FROM products WHERE id = $1', [prod.id])).rows[0].stock;
    assert.equal(stockAfterCancel, 4);

    // Late approved webhook on cancelled order must NOT re-decrement stock
    const latePayId = `qa-late-cancel-${Date.now()}`;
    createdPaymentIds.push(latePayId);
    await mp.applyPayment({
      id: latePayId,
      status: 'approved',
      currency_id: 'BRL',
      transaction_amount: 160,
      external_reference: orderCode,
    });
    const orderAfterLate = (await db.query('SELECT status, stock_decremented, reconciliation_status FROM orders WHERE code = $1', [orderCode])).rows[0];
    assert.equal(orderAfterLate.status, 'cancelado');
    assert.equal(orderAfterLate.stock_decremented, false);
    assert.equal(orderAfterLate.reconciliation_status, 'late_payment_refund_required');
    const stockAfterLate = (await db.query('SELECT stock FROM products WHERE id = $1', [prod.id])).rows[0].stock;
    assert.equal(stockAfterLate, 4);

    // Reservation: cancelled reservation cannot be confirmed or re-decrement seats on late webhook
    const trip = (await db.query(
      `INSERT INTO trips (slug, name, start_date, seats_total, seats_remaining, price_cents, deposit_percent, status)
       VALUES ($1, 'Trip QA Cancel', '2027-08-01', 6, 6, 15000, 100, 'abertas') RETURNING *`,
      [`qa-trip-cancel-${Date.now()}`]
    )).rows[0];
    createdTripIds.push(trip.id);

    const resCreate = await fetch(`${baseUrl}/api/reservations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tripId: trip.id,
        travelers: 2,
        nome: 'QA Res Cancel',
        whatsapp: '21999990003',
        email: 'qacancel@example.com',
      }),
    });
    assert.equal(resCreate.status, 201);
    const { code: resCode } = await resCreate.json();
    createdResCodes.push(resCode);
    const resRow = (await db.query('SELECT id FROM reservations WHERE code = $1', [resCode])).rows[0];

    // Cancel reservation -> restores seats to 6
    const resCancel = await fetch(`${baseUrl}/api/admin/reservations/${resRow.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'cancelada' }),
    });
    assert.equal(resCancel.status, 200);
    assert.equal((await db.query('SELECT seats_remaining FROM trips WHERE id = $1', [trip.id])).rows[0].seats_remaining, 6);

    // Late approved webhook on cancelled reservation
    const lateResPayId = `qa-late-res-${Date.now()}`;
    createdPaymentIds.push(lateResPayId);
    await mp.applyPayment({
      id: lateResPayId,
      status: 'approved',
      currency_id: 'BRL',
      transaction_amount: 300,
      external_reference: resCode,
    });
    const resAfterLate = (await db.query('SELECT status, seats_decremented, reconciliation_status FROM reservations WHERE code = $1', [resCode])).rows[0];
    assert.equal(resAfterLate.status, 'cancelada');
    assert.equal(resAfterLate.seats_decremented, false);
    assert.equal(resAfterLate.reconciliation_status, 'late_payment_refund_required');
    assert.equal((await db.query('SELECT seats_remaining FROM trips WHERE id = $1', [trip.id])).rows[0].seats_remaining, 6);
  });

  it('reverses paid/confirmed state and restores inventory on refunded and charged_back', async () => {
    // 1. Order: approved -> pago, then charged_back -> estornado & stock restored
    const prod = (await db.query(
      `INSERT INTO products (slug, name, price_cents, variations, stock, active)
       VALUES ($1, 'Mochila QA', 12000, '[]'::jsonb, 5, true) RETURNING *`,
      [`qa-mochila-${Date.now()}`]
    )).rows[0];
    createdProductIds.push(prod.id);

    const orderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'QA Chargeback',
        whatsapp: '21999990004',
        items: [{ productId: prod.id, qty: 2 }],
      }),
    });
    assert.equal(orderRes.status, 201);
    const { code: orderCode } = await orderRes.json();
    createdOrderCodes.push(orderCode);

    const payOrderId = `qa-cb-${Date.now()}`;
    createdPaymentIds.push(payOrderId);
    await mp.applyPayment({
      id: payOrderId,
      status: 'approved',
      currency_id: 'BRL',
      transaction_amount: 240,
      external_reference: orderCode,
    });
    let orderRow = (await db.query('SELECT status, stock_decremented FROM orders WHERE code = $1', [orderCode])).rows[0];
    assert.equal(orderRow.status, 'pago');
    assert.equal(orderRow.stock_decremented, true);
    assert.equal((await db.query('SELECT stock FROM products WHERE id = $1', [prod.id])).rows[0].stock, 3);

    await mp.applyPayment({
      id: payOrderId,
      status: 'charged_back',
      currency_id: 'BRL',
      transaction_amount: 240,
      external_reference: orderCode,
    });
    orderRow = (await db.query('SELECT status, stock_decremented FROM orders WHERE code = $1', [orderCode])).rows[0];
    assert.equal(orderRow.status, 'estornado');
    assert.equal(orderRow.stock_decremented, false);
    assert.equal((await db.query('SELECT stock FROM products WHERE id = $1', [prod.id])).rows[0].stock, 5);

    // 2. Reservation: approved -> confirmada, then refunded -> estornada & seats restored
    const trip = (await db.query(
      `INSERT INTO trips (slug, name, start_date, seats_total, seats_remaining, price_cents, deposit_percent, status)
       VALUES ($1, 'Trip QA Refund', '2027-09-01', 4, 4, 10000, 50, 'abertas') RETURNING *`,
      [`qa-trip-ref-${Date.now()}`]
    )).rows[0];
    createdTripIds.push(trip.id);

    const resCreate = await fetch(`${baseUrl}/api/reservations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tripId: trip.id,
        travelers: 4,
        nome: 'QA Refund',
        whatsapp: '21999990005',
        email: 'qarefund@example.com',
      }),
    });
    assert.equal(resCreate.status, 201);
    const { code: resCode } = await resCreate.json();
    createdResCodes.push(resCode);

    const payResId = `qa-ref-${Date.now()}`;
    createdPaymentIds.push(payResId);
    await mp.applyPayment({
      id: payResId,
      status: 'approved',
      currency_id: 'BRL',
      transaction_amount: 200,
      external_reference: resCode,
    });
    assert.equal((await db.query('SELECT status FROM trips WHERE id = $1', [trip.id])).rows[0].status, 'esgotado');

    await mp.applyPayment({
      id: payResId,
      status: 'refunded',
      currency_id: 'BRL',
      transaction_amount: 200,
      external_reference: resCode,
    });
    const resAfter = (await db.query('SELECT status, seats_decremented FROM reservations WHERE code = $1', [resCode])).rows[0];
    assert.equal(resAfter.status, 'estornada');
    assert.equal(resAfter.seats_decremented, false);
    const tripAfter = (await db.query('SELECT seats_remaining, status FROM trips WHERE id = $1', [trip.id])).rows[0];
    assert.equal(tripAfter.seats_remaining, 4);
    assert.equal(tripAfter.status, 'abertas');
  });
});

describe('3. Unpaid Booking Prevention & Concurrency', () => {
  let server;
  let baseUrl;
  const createdProductIds = [];
  const createdTripIds = [];
  const createdOrderCodes = [];
  const createdResCodes = [];

  before(async () => {
    ({ server, baseUrl } = await startServer());
  });

  after(async () => {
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
    await new Promise((resolve) => server.close(resolve));
  });

  it('rejects zero-value reservation and empty variant when variations exist', async () => {
    const tripZero = (await db.query(
      `INSERT INTO trips (slug, name, start_date, seats_total, seats_remaining, price_cents, deposit_percent, status)
       VALUES ($1, 'Trip Zero QA', '2027-10-01', 10, 10, 0, 30, 'abertas') RETURNING *`,
      [`qa-zero-${Date.now()}`]
    )).rows[0];
    createdTripIds.push(tripZero.id);

    const zeroRes = await fetch(`${baseUrl}/api/reservations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tripId: tripZero.id,
        travelers: 1,
        nome: 'Zero QA',
        whatsapp: '21999990006',
        email: 'zeroqa@example.com',
      }),
    });
    assert.equal(zeroRes.status, 400);

    const prodVar = (await db.query(
      `INSERT INTO products (slug, name, price_cents, variations, stock, active)
       VALUES ($1, 'Jaqueta QA', 25000, '["P","M","G"]'::jsonb, 5, true) RETURNING *`,
      [`qa-var-${Date.now()}`]
    )).rows[0];
    createdProductIds.push(prodVar.id);

    const emptyVarRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'Var QA',
        whatsapp: '21999990007',
        items: [{ productId: prodVar.id, variant: '', qty: 1 }],
      }),
    });
    assert.equal(emptyVarRes.status, 400);
  });

  it('aggregates duplicate cart items and locks deterministically under concurrency', async () => {
    const p1 = (await db.query(
      `INSERT INTO products (slug, name, price_cents, variations, stock, active)
       VALUES ($1, 'Item A QA', 3000, '["U"]'::jsonb, 3, true) RETURNING *`,
      [`qa-agg-a-${Date.now()}`]
    )).rows[0];
    const p2 = (await db.query(
      `INSERT INTO products (slug, name, price_cents, variations, stock, active)
       VALUES ($1, 'Item B QA', 4000, '["U"]'::jsonb, 3, true) RETURNING *`,
      [`qa-agg-b-${Date.now()}`]
    )).rows[0];
    createdProductIds.push(p1.id, p2.id);

    // Duplicate lines for p1 totaling 4 > stock 3 must fail with 409
    const overRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'Agg Over',
        whatsapp: '21999990008',
        items: [
          { productId: p1.id, variant: 'U', qty: 2 },
          { productId: p1.id, variant: 'U', qty: 2 },
        ],
      }),
    });
    assert.equal(overRes.status, 409);

    // Concurrent opposite-order multi-item carts for remaining stock (2 each -> 1 wins, 1 gets 409, no deadlock)
    const [rA, rB] = await Promise.all([
      fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: 'Conc A',
          whatsapp: '21999990009',
          items: [
            { productId: p1.id, variant: 'U', qty: 2 },
            { productId: p2.id, variant: 'U', qty: 2 },
          ],
        }),
      }),
      fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: 'Conc B',
          whatsapp: '21999990010',
          items: [
            { productId: p2.id, variant: 'U', qty: 2 },
            { productId: p1.id, variant: 'U', qty: 2 },
          ],
        }),
      }),
    ]);
    assert.deepEqual([rA.status, rB.status].sort(), [201, 409]);
    const winner = rA.status === 201 ? await rA.json() : await rB.json();
    createdOrderCodes.push(winner.code);
  });

  it('TTL expiration sweep restores both order stock and reservation seats', async () => {
    const prod = (await db.query(
      `INSERT INTO products (slug, name, price_cents, variations, stock, active)
       VALUES ($1, 'Lanterna QA', 5000, '[]'::jsonb, 2, true) RETURNING *`,
      [`qa-ttl-prod-${Date.now()}`]
    )).rows[0];
    createdProductIds.push(prod.id);

    const trip = (await db.query(
      `INSERT INTO trips (slug, name, start_date, seats_total, seats_remaining, price_cents, deposit_percent, status)
       VALUES ($1, 'Trip TTL QA', '2027-11-01', 3, 3, 10000, 30, 'abertas') RETURNING *`,
      [`qa-ttl-trip-${Date.now()}`]
    )).rows[0];
    createdTripIds.push(trip.id);

    const orderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'TTL Order',
        whatsapp: '21999990011',
        items: [{ productId: prod.id, qty: 2 }],
      }),
    });
    assert.equal(orderRes.status, 201);
    const { code: orderCode } = await orderRes.json();
    createdOrderCodes.push(orderCode);

    const resResp = await fetch(`${baseUrl}/api/reservations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tripId: trip.id,
        travelers: 3,
        nome: 'TTL Res',
        whatsapp: '21999990012',
        email: 'ttlres@example.com',
      }),
    });
    assert.equal(resResp.status, 201);
    const { code: resCode } = await resResp.json();
    createdResCodes.push(resCode);

    assert.equal((await db.query('SELECT stock FROM products WHERE id = $1', [prod.id])).rows[0].stock, 0);
    assert.equal((await db.query('SELECT seats_remaining FROM trips WHERE id = $1', [trip.id])).rows[0].seats_remaining, 0);

    await db.query("UPDATE orders SET expires_at = now() - interval '2 minutes' WHERE code = $1", [orderCode]);
    await db.query("UPDATE reservations SET expires_at = now() - interval '2 minutes' WHERE code = $1", [resCode]);
    await db.withTransaction((client) => publicRouter.expirePendingHolds(client));

    const orderAfter = (await db.query('SELECT status, stock_decremented FROM orders WHERE code = $1', [orderCode])).rows[0];
    assert.equal(orderAfter.status, 'expirado');
    assert.equal(orderAfter.stock_decremented, false);
    assert.equal((await db.query('SELECT stock FROM products WHERE id = $1', [prod.id])).rows[0].stock, 2);

    const resAfter = (await db.query('SELECT status, seats_decremented FROM reservations WHERE code = $1', [resCode])).rows[0];
    assert.equal(resAfter.status, 'expirada');
    assert.equal(resAfter.seats_decremented, false);
    const tripAfter = (await db.query('SELECT seats_remaining, status FROM trips WHERE id = $1', [trip.id])).rows[0];
    assert.equal(tripAfter.seats_remaining, 3);
    assert.equal(tripAfter.status, 'abertas');
  });
});

describe('4. AppSec (JWT, URI sanitization, Settings allowlist, Security headers)', () => {
  let server;
  let baseUrl;
  let adminToken;

  before(async () => {
    ({ server, baseUrl } = await startServer());
    adminToken = auth.signAdmin({ id: '00000000-0000-0000-0000-000000000003', email: 'appsec@dumastrekk.local' });
  });

  after(async () => {
    await db.query("DELETE FROM settings WHERE key = 'qa_secret_internal'");
    await new Promise((resolve) => server.close(resolve));
    await db.closePool();
  });

  it('rejects weak or missing JWT_SECRET outside test mode', () => {
    const authPath = path.join(__dirname, '..', 'src', 'auth.js');
    for (const secret of ['', 'short', 'troque-essa-chave-secreta-por-algo-longo']) {
      assert.throws(() => {
        execFileSync(process.execPath, ['-e', `require(${JSON.stringify(authPath)})`], {
          env: { ...process.env, NODE_ENV: 'production', JWT_SECRET: secret },
          stdio: 'pipe',
        });
      });
    }
  });

  it('rejects alg=none and non-HS256 JWTs on admin endpoints', async () => {
    const headerNone = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ sub: '1', email: 'a@b.com', role: 'admin' })).toString('base64url');
    const algNoneToken = `${headerNone}.${payload}.`;

    const resNone = await fetch(`${baseUrl}/api/admin/orders`, {
      headers: { Authorization: `Bearer ${algNoneToken}` },
    });
    assert.equal(resNone.status, 401);

    const hs384Token = jwt.sign({ sub: '1', email: 'a@b.com', role: 'admin' }, 'some-secret-32-chars-minimum-1234', { algorithm: 'HS384' });
    const res384 = await fetch(`${baseUrl}/api/admin/orders`, {
      headers: { Authorization: `Bearer ${hs384Token}` },
    });
    assert.equal(res384.status, 401);
  });

  it('rejects javascript: URI in mp_payment_link (trips/products) and mpLinkGeral (settings)', async () => {
    const prodRes = await fetch(`${baseUrl}/api/admin/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ nome: 'XSS Prod', preco: 50, mpLink: 'javascript:alert(1)' }),
    });
    assert.equal(prodRes.status, 400);

    const tripRes = await fetch(`${baseUrl}/api/admin/trips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ nome: 'XSS Trip', inicio: '2027-12-01', preco: 100, mpLink: 'javascript:alert(1)' }),
    });
    assert.equal(tripRes.status, 400);

    const settingsRes = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ mpLinkGeral: 'javascript:alert(document.cookie)' }),
    });
    assert.equal(settingsRes.status, 400);
  });

  it('GET /api/settings only exposes allowlisted keys and includes CSP/security headers', async () => {
    await db.query(
      "INSERT INTO settings (key, value) VALUES ('qa_secret_internal', '\"do-not-leak\"'::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value"
    );
    const res = await fetch(`${baseUrl}/api/settings`);
    assert.equal(res.status, 200);

    // Security headers
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    const csp = res.headers.get('content-security-policy') || '';
    assert.ok(csp.includes("default-src 'self'"));
    assert.ok(csp.includes("script-src 'self'"));

    // Allowlist check
    const { settings } = await res.json();
    assert.equal(settings.qa_secret_internal, undefined);
    const allowlist = new Set(['whatsapp', 'email', 'sinalPct', 'mpLinkGeral', 'valoresExemplo']);
    for (const key of Object.keys(settings)) {
      assert.ok(allowlist.has(key), `Unexpected non-allowlisted key in /api/settings: ${key}`);
    }
  });
});
