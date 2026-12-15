const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { httpError } = require('./utils');

const TEST_JWT_SECRET = crypto.randomBytes(32).toString('hex');

function resolveJwtSecret() {
  const secret = process.env.JWT_SECRET;
  const isWeak = !secret || secret.startsWith('troque') || secret.length < 32;
  if (isWeak) {
    if (process.env.NODE_ENV === 'test') {
      return secret && secret.length >= 32 && !secret.startsWith('troque')
        ? secret
        : TEST_JWT_SECRET;
    }
    throw new Error('Defina JWT_SECRET (mínimo 32 caracteres) no .env antes de iniciar o servidor.');
  }
  return secret;
}

const JWT_SECRET = resolveJwtSecret();

function signAdmin(admin) {
  return jwt.sign(
    { sub: admin.id, email: admin.email, role: 'admin' },
    JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '12h' }
  );
}

function requireAdmin(req, res, next) {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return next(httpError(401, 'Login necessário.'));
  try {
    const payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    if (payload.role !== 'admin') throw new Error('role');
    req.admin = payload;
    next();
  } catch {
    next(httpError(401, 'Sessão expirada ou inválida. Faça login de novo.'));
  }
}

// Limite simples de tentativas (login e criação de pedido/reserva), por IP.
const buckets = new Map();
let lastCleanup = Date.now();

function cleanupBuckets(now) {
  if (now - lastCleanup < 60 * 1000 && buckets.size <= 1000) return;
  lastCleanup = now;
  for (const [key, entry] of buckets.entries()) {
    const active = entry.hits.filter((t) => now - t < entry.windowMs);
    if (active.length) entry.hits = active;
    else buckets.delete(key);
  }
}

function rateLimit({ windowMs = 15 * 60 * 1000, max = 30 } = {}) {
  return (req, res, next) => {
    const key = `${req.ip}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    cleanupBuckets(now);
    const entry = buckets.get(key);
    const hits = entry ? entry.hits.filter((t) => now - t < windowMs) : [];
    if (hits.length >= max) {
      buckets.set(key, { hits, windowMs });
      return next(httpError(429, 'Muitas tentativas. Aguarde alguns minutos e tente de novo.'));
    }
    hits.push(now);
    buckets.set(key, { hits, windowMs });
    next();
  };
}

module.exports = { signAdmin, requireAdmin, rateLimit };
