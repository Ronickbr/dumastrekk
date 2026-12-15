require('dotenv').config({ path: ['.env.local', '.env'], quiet: true });

module.exports = require('../src/app');
