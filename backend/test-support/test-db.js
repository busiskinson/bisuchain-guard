'use strict';

// The real migration files in an in-process PostgreSQL (PGlite). Only what
// Supabase normally provides (auth, storage, built-in roles) is stubbed.
const fs = require('node:fs');
const path = require('node:path');

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable
    as $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean,
    file_size_limit bigint, allowed_mime_types text[]);
  alter default privileges in schema public grant all on tables to anon, authenticated;
`;

async function createTestDb() {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const root = path.join(__dirname, '..', '..', 'supabase');
  const run = (file) => db.exec(fs.readFileSync(path.join(root, file), 'utf8'));
  await db.exec(SUPABASE_STUB);
  for (const file of fs.readdirSync(path.join(root, 'migrations')).sort()) {
    await run(path.join('migrations', file));
  }
  await run('seed.sql');
  return db;
}

module.exports = { createTestDb };
