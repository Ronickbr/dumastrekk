const crypto = require('crypto');

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

const centsToReais = (cents) => Math.round(Number(cents || 0)) / 100;
const reaisToCents = (reais) => Math.round(Number(reais || 0) * 100);

function genCode() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let s = '';
  for (let i = 0; i < 8; i++) s += chars[bytes[i] % chars.length];
  return `DT-${new Date().getFullYear()}-${s}`;
}

function slugify(text) {
  return String(text || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'item';
}

const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim());
const digits = (v) => String(v || '').replace(/\D/g, '');
const str = (v, max = 500) => String(v == null ? '' : v).trim().slice(0, max);
const intInRange = (v, min, max, fallback) => {
  const n = parseInt(v, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};
const dateOnly = (v) => {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
};

// Converte linhas do banco para o formato usado pelo frontend (nomes em português).
function tripToApi(t) {
  return {
    id: t.id, slug: t.slug, nome: t.name, local: t.location, tipo: t.type,
    inicio: dateOnly(t.start_date), fim: dateOnly(t.end_date) || dateOnly(t.start_date),
    duracao: t.duration, desc: t.description,
    caracteristicas: Array.isArray(t.features) ? t.features : [],
    incluso: t.included, naoIncluso: t.not_included, nivel: t.difficulty,
    vagasTotal: t.seats_total, vagasRestantes: t.seats_remaining,
    encontro: t.meeting_point, levar: t.what_to_bring,
    preco: centsToReais(t.price_cents), sinalPct: t.deposit_percent,
    mpLink: t.mp_payment_link, img: t.image_url, status: t.status,
  };
}

function productToApi(p) {
  return {
    id: p.id, slug: p.slug, nome: p.name, desc: p.description,
    preco: centsToReais(p.price_cents),
    variacoes: Array.isArray(p.variations) ? p.variations : [],
    img: p.image_url, estoque: p.stock, mpLink: p.mp_payment_link,
    ativo: p.active,
  };
}

const DEFAULT_SETTINGS = {
  whatsapp: '5521981895041',
  email: 'dumastrekk@gmail.com',
  sinalPct: 30,
  mpLinkGeral: '',
  valoresExemplo: true, // preços/vagas de exemplo até a empresa confirmar
};

const PUBLIC_SETTINGS_KEYS = ['whatsapp', 'email', 'sinalPct', 'mpLinkGeral', 'valoresExemplo'];

async function getSettings(client) {
  const q = client ? client.query.bind(client) : require('./db').query;
  const { rows } = await q('SELECT key, value FROM settings');
  const out = { ...DEFAULT_SETTINGS };
  for (const row of rows) out[row.key] = row.value;
  return out;
}

async function getPublicSettings(client) {
  const all = await getSettings(client);
  const out = {};
  for (const key of PUBLIC_SETTINGS_KEYS) {
    if (key in all) out[key] = all[key];
  }
  return out;
}

function validatePaymentUrl(raw) {
  const s = str(raw, 500);
  if (!s) return '';
  let parsed;
  try {
    parsed = new URL(s);
  } catch {
    throw httpError(400, 'Link de pagamento inválido. Use uma URL https://.');
  }
  const isHttps = parsed.protocol === 'https:';
  const isDevLocalhost = process.env.NODE_ENV !== 'production'
    && parsed.protocol === 'http:'
    && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
  if (!isHttps && !isDevLocalhost) {
    throw httpError(400, 'Link de pagamento inválido. Use uma URL https://.');
  }
  return parsed.toString();
}

module.exports = {
  httpError, centsToReais, reaisToCents, genCode, slugify,
  isEmail, digits, str, intInRange, dateOnly, tripToApi, productToApi,
  DEFAULT_SETTINGS, PUBLIC_SETTINGS_KEYS, getSettings, getPublicSettings,
  validatePaymentUrl,
};
