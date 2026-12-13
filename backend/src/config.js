'use strict';

// Reads and checks environment variables once, at start-up.
function loadConfig(env = process.env) {
  const required = ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'CORS_ORIGIN'];
  const missing = required.filter((name) => !env[name]?.trim());
  if (missing.length) {
    throw new Error(`Missing settings: ${missing.join(', ')}. Copy backend/.env.example to backend/.env.`);
  }
  // All three, or none: the system records incidents without a blockchain.
  const chainNames = ['RPC_URL', 'CONTRACT_ADDRESS', 'REGISTRAR_PRIVATE_KEY'];
  const chainMissing = chainNames.filter((name) => !env[name]?.trim());
  const blockchain = chainMissing.length ? null : {
    rpcUrl: env.RPC_URL.trim(),
    contractAddress: env.CONTRACT_ADDRESS.trim(),
    privateKey: env.REGISTRAR_PRIVATE_KEY.trim(),
    chainId: Number(env.CHAIN_ID) || 11155111,
    networkName: env.NETWORK_NAME?.trim() || 'sepolia',
  };
  return {
    blockchain,
    blockchainMissing: chainMissing,
    port: Number(env.PORT) || 4000,
    databaseUrl: env.DATABASE_URL,
    // Supabase's certificate authority file (Database settings), for verified TLS.
    databaseCaFile: env.DATABASE_CA_FILE || null,
    // Or the certificate's text, for hosts where uploading a file is awkward.
    databaseCa: env.DATABASE_CA_CERT?.replaceAll('\\n', '\n').trim() || null,
    supabaseUrl: env.SUPABASE_URL,
    supabaseSecretKey: env.SUPABASE_SECRET_KEY,
    corsOrigins: env.CORS_ORIGIN.split(',').map((o) => o.trim().replace(/\/$/, '')),
    // Number of reverse proxies in front of the app (1 on most hosts).
    trustProxy: Number(env.TRUST_PROXY) || 0,
  };
}

module.exports = { loadConfig };
