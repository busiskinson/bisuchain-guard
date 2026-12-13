'use strict';

// Sets a new password for an existing account. Run it yourself in a terminal:
//   npm --prefix backend run set-password -- someone@example.com
const readline = require('node:readline');
const { createClient } = require('@supabase/supabase-js');
const { loadConfig } = require('./config');

// Reads two lines without showing what is typed.
function askHidden(prompts) {
  const terminal = process.stdin.isTTY;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal });
  let muted = false;
  rl._writeToOutput = (text) => { if (!muted) process.stdout.write(text); };
  const lines = rl[Symbol.asyncIterator]();
  return (async () => {
    const answers = [];
    for (const prompt of prompts) {
      process.stdout.write(prompt);
      muted = true;
      answers.push((await lines.next()).value || '');
      muted = false;
      process.stdout.write('\n');
    }
    rl.close();
    return answers;
  })();
}

async function main() {
  const email = (process.argv[2] || '').trim().toLowerCase();
  if (!email) throw new Error('Give the account email after "--".');
  const [password, again] = await askHidden(['New password (12 or more characters): ', 'Type it again: ']);
  if (password.length < 12 || password.length > 72) throw new Error('Use 12 to 72 characters. Nothing was changed.');
  if (password !== again) throw new Error('The two passwords differ. Nothing was changed.');

  const config = loadConfig();
  const client = createClient(config.supabaseUrl, config.supabaseSecretKey,
    { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (error) throw new Error(error.message);
  const user = data.users.find((u) => u.email?.toLowerCase() === email);
  if (!user) throw new Error(`No account with the email ${email}.`);
  const result = await client.auth.admin.updateUserById(user.id, { password });
  if (result.error) throw new Error(result.error.message);
  console.log(`OK: password changed for ${email}.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
