// Sign in and out. Supabase Auth issues the token; the API decides the role.
import { config, demoMode } from './config.js';

const DEMO_KEY = 'bcg-demo-role';
let clientPromise = null;

function client() {
  if (!config.supabaseUrl) throw new Error('Supabase is not configured. See js/config.js.');
  clientPromise ||= import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.1/+esm')
    .then(({ createClient }) => createClient(config.supabaseUrl, config.supabasePublishableKey, {
      // sessionStorage: the session ends when the browser tab is closed.
      auth: { storage: window.sessionStorage, persistSession: true, autoRefreshToken: true },
    }));
  return clientPromise;
}

// Visitors with no saved session see the page without waiting for the library.
const hasStoredSession = () => Object.keys(window.sessionStorage)
  .some((key) => key.startsWith('sb-') && key.endsWith('-auth-token'));

export async function getToken() {
  if (!demoMode && !hasStoredSession()) return null;
  if (demoMode) return null;
  const { data } = await (await client()).auth.getSession();
  return data.session?.access_token || null;
}

export const demoRole = () => sessionStorage.getItem(DEMO_KEY);
export const demoSignIn = (role) => sessionStorage.setItem(DEMO_KEY, role);

export async function signIn(email, password) {
  const { error } = await (await client()).auth.signInWithPassword({ email, password });
  if (!error) return;
  // Say "wrong password" only when that is the problem.
  if (error.code === 'invalid_credentials') throw new Error('Wrong email or password.');
  throw new Error(`Cannot sign in: ${error.message}`);
}

export async function signOut() {
  if (demoMode) sessionStorage.removeItem(DEMO_KEY);
  else if (config.supabaseUrl) await (await client()).auth.signOut();
}
