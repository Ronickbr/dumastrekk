require('dotenv').config({ path: ['.env.local', '.env'], quiet: true });
const fs = require('fs');
const path = require('path');
const { pool } = require('../src/db');

(async () => {
  try {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
    await pool.query(sql);
    console.log('Migração aplicada: tabelas criadas/atualizadas.');
  } catch (err) {
    console.error('Falha na migração:', err.message);
    console.error('Confira DATABASE_URL (ou PG*) no .env e se o Postgres está no ar.');
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
