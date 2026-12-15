require('dotenv').config({ path: ['.env.local', '.env'], quiet: true });
const app = require('./app');
const db = require('./db');

const port = Number(process.env.PORT || 3000);
const server = app.listen(port, () => {
  console.log(`DumasTrekk rodando em http://localhost:${port}`);
  console.log(process.env.MP_ACCESS_TOKEN
    ? 'Mercado Pago: Checkout Pro configurado.'
    : 'Mercado Pago: sem token — checkout cai no WhatsApp/link cadastrado.');
});

function shutdown(signal) {
  console.log(`[server] ${signal} recebido, encerrando...`);
  server.close(async () => {
    try {
      if (typeof db.closePool === 'function') await db.closePool();
      else if (db.pool) await db.pool.end();
    } catch (err) {
      console.error('[server] erro ao fechar pool:', err.message);
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
