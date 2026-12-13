// PUBLIC values only. The Supabase publishable key is safe in the browser
// because Row Level Security protects the data. NEVER put the secret key or a
// wallet private key here.
// After deploying the backend, put its address here, ending in /api.
const productionApi = 'https://bisu-chain-guard-api.onrender.com/api';

export const config = {
  supabaseUrl: 'https://hglnozfztlottfkpgqof.supabase.co',
  supabasePublishableKey: 'sb_publishable_YC4HDEhHTepsOetQKlIh9Q_ahpfQrSr',
  apiBaseUrl: ['localhost', '127.0.0.1'].includes(globalThis.location?.hostname)
    ? 'http://localhost:4000/api'
    : productionApi,
};

// With no Supabase configured, a developer's own machine gets a clearly
// labelled demo with sample data. A deployed site never does.
export const demoMode = !config.supabaseUrl
  && ['localhost', '127.0.0.1'].includes(globalThis.location?.hostname);
