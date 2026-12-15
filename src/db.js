require('dotenv').config({ path: ['.env.local', '.env'], quiet: true });
const { Pool } = require('pg');

function shouldUseSsl(connectionString) {
  const pgSsl = String(process.env.PGSSL || '').trim().toLowerCase();
  const url = String(connectionString || '');
  if (/neon\.tech/i.test(url)) return true;
  if (/[?&]sslmode=(require|verify-ca|verify-full|no-verify)/i.test(url)) return true;
  if (pgSsl === 'true') return true;
  if (pgSsl === 'false') return false;
  return false;
}

function poolConfig() {
  const ssl = shouldUseSsl(process.env.DATABASE_URL)
    ? { rejectUnauthorized: false }
    : undefined;
  const common = {
    ssl,
    max: Number(process.env.PGPOOL_MAX || 10),
    connectionTimeoutMillis: Number(process.env.PG_CONNECT_TIMEOUT_MS || 10000),
    idleTimeoutMillis: Number(process.env.PG_IDLE_TIMEOUT_MS || 20000),
  };

  if (process.env.DATABASE_URL) {
    return { connectionString: process.env.DATABASE_URL, ...common };
  }
  return {
    host: process.env.PGHOST || 'localhost',
    port: Number(process.env.PGPORT || 5432),
    database: process.env.PGDATABASE || 'dumastrekk',
    user: process.env.PGUSER || 'dumastrekk',
    password: process.env.PGPASSWORD || '',
    ...common,
  };
}

const pool = new Pool(poolConfig());
pool.on('error', (err) => console.error('[db] erro no pool:', err.message));

async function query(text, params) {
  return pool.query(text, params);
}

async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function checkConnection() {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

async function closePool() {
  await pool.end();
}

module.exports = { pool, query, withTransaction, checkConnection, closePool };
