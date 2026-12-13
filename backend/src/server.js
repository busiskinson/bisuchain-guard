'use strict';

const fs = require('node:fs');
const { Pool } = require('pg');
const { loadConfig } = require('./config');
const { createDb, pgTransaction } = require('./db');
const { createSupabaseServices } = require('./supabase');
const { createChainFromConfig } = require('./chain');
const { createApp } = require('./app');

async function main() {
  const config = loadConfig();
  const pool = new Pool({
    connectionString: config.databaseUrl,
    max: 10,
    connectionTimeoutMillis: 10000,
    // Always verified TLS, except for a database on this same machine.
    ssl: !['localhost', '127.0.0.1'].includes(new URL(config.databaseUrl).hostname) && {
      rejectUnauthorized: true,
      ...((config.databaseCa || config.databaseCaFile)
        && { ca: config.databaseCa || fs.readFileSync(config.databaseCaFile, 'utf8') }),
    },
  });
  pool.on('error', (error) => console.error(`Database connection lost: ${error.message}`));
  const db = createDb(pgTransaction(pool));
  const services = createSupabaseServices({ url: config.supabaseUrl, secretKey: config.supabaseSecretKey });

  // Fail now, with a clear message, rather than on the first user's request.
  await db.system((q) => q('select 1 from public.app_settings'));
  await services.checkBucket();
  const chain = createChainFromConfig(config);
  // A blockchain problem is reported but does not stop incident recording.
  const problem = chain
    ? await chain.diagnose().catch(() => 'The blockchain network could not be reached.')
    : `Blockchain is off. Not set: ${config.blockchainMissing.join(', ')}.`;
  if (problem) console.warn(`WARNING: ${problem}`);
  else console.log(`OK: blockchain ready (${chain.networkName}, contract ${chain.contractAddress}).`);
  if (process.argv.includes('--check')) {
    console.log('OK: database, roles and photo storage are reachable.');
    await pool.end();
    return;
  }

  const app = createApp({ db, ...services, chain, corsOrigins: config.corsOrigins, trustProxy: config.trustProxy });
  app.listen(config.port, () => console.log(`API listening on port ${config.port}`));
  await app.locals.registrar.resume();
}

main().catch((error) => {
  console.error(`Cannot start: ${error.message || error.code || error.name}`);
  process.exit(1);
});
