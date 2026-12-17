const path = require('path');
const express = require('express');
const cors = require('cors');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const origins = String(process.env.CORS_ORIGIN || '')
  .split(',').map((s) => s.trim()).filter(Boolean);
app.use(cors(origins.length ? { origin: origins } : { origin: false }));
app.use(express.json({ limit: '3mb' })); // admin pode enviar imagem reduzida em base64

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'"
  );
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

app.use('/api', require('./routes/public'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/webhooks', require('./routes/webhook'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir, { maxAge: '1h', index: false }));
app.get(['/loja', '/loja/'], (req, res) => res.sendFile(path.join(publicDir, 'loja.html')));
app.get('*', (req, res) => res.sendFile(path.join(publicDir, 'index.html')));

// Tratamento de erros em JSON (sem vazar detalhes internos).
app.use((err, req, res, next) => {
  const isPgBadInput = err.code === '22P02' || err.code === '23514';
  const status = err.status || (isPgBadInput ? 400 : 500);
  if (status >= 500) console.error('[erro]', err);
  const message = status >= 500
    ? 'Algo deu errado no servidor. Tente de novo em instantes.'
    : (isPgBadInput && !err.status ? 'Dados inválidos.' : err.message);
  res.status(status).json({ error: message });
});

module.exports = app;
