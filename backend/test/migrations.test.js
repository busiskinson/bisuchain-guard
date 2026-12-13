'use strict';

// Runs the real migration files in an in-process PostgreSQL (PGlite). Only the
// parts Supabase normally provides (auth, storage, roles) are stubbed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { hashRecord } = require('../src/lib/record-hash');

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean,
    file_size_limit bigint, allowed_mime_types text[]);
  -- Supabase grants broadly by default; 003 must take that back.
  alter default privileges in schema public grant all on tables to anon, authenticated;
`;

const ADMIN = '00000000-0000-0000-0000-00000000000a';
const GUARD = '00000000-0000-0000-0000-00000000000b';
const GUARD2 = '00000000-0000-0000-0000-00000000000c';
const VERIFIER = '00000000-0000-0000-0000-00000000000d';
const PENDING = '00000000-0000-0000-0000-00000000000e';

test('database migrations and security rules', async (t) => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const root = path.join(__dirname, '..', '..', 'supabase');
  const run = (file) => db.exec(fs.readFileSync(path.join(root, file), 'utf8'));

  await db.exec(SUPABASE_STUB);
  for (const file of fs.readdirSync(path.join(root, 'migrations')).sort()) {
    await run(path.join('migrations', file));
  }
  await run('seed.sql');

  for (const [id, name] of [[ADMIN, 'admin'], [GUARD, 'guard'], [GUARD2, 'guard2'],
    [VERIFIER, 'verifier'], [PENDING, 'pending']]) {
    await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${name}@example.test`]);
  }
  await db.exec(`
    update public.profiles set is_active = true where id <> '${PENDING}';
    update public.profiles set role = 'admin' where id = '${ADMIN}';
    update public.profiles set role = 'verifier' where id = '${VERIFIER}';
  `);
  const category = (await db.query("select id from public.item_categories where name = 'Other'")).rows[0].id;

  // Run SQL as a given database role and user, then switch back.
  async function as(role, uid, sql, params) {
    await db.query("select set_config('test.uid', $1, false)", [uid || '']);
    await db.exec(`set role ${role}`);
    try {
      return (await db.query(sql, params)).rows;
    } finally {
      await db.exec('reset role');
    }
  }
  const create = (actor, extra = {}) => as('service_role', null,
    `select public.create_incident($1,$2,$3,$4,$5,$6,$7,null,null,null,$8,$9) as id`,
    [actor, extra.number || 'SAMPLE-0001', extra.name || 'Sample Student One', category,
      'Sample item', 'Sample description', 'Sample reason',
      extra.supersedes || null, extra.correction || null]).then((rows) => rows[0].id);
  const count = async (uid, table) =>
    (await as('authenticated', uid, `select count(*)::int as n from public.${table}`))[0].n;

  const first = await create(GUARD);
  await create(GUARD2);

  await t.test('incident creation adds pending chain row and audit entry', async () => {
    assert.equal((await db.query('select registration_status from public.blockchain_records where incident_id = $1', [first])).rows[0].registration_status, 'pending');
    assert.equal((await db.query("select count(*)::int as n from public.audit_logs where action = 'INCIDENT_CREATED'")).rows[0].n, 2);
  });

  await t.test('a stored record can be hashed', async () => {
    const row = (await db.query('select * from public.confiscation_records where id = $1', [first])).rows[0];
    assert.match(hashRecord(row), /^[0-9a-f]{64}$/);
  });

  await t.test('each role reads only what it should', async () => {
    // columns: records, chain rows, students, audit rows
    const expected = [
      [ADMIN, 2, 2, 3, 2], [GUARD, 1, 1, 3, 0], [GUARD2, 1, 1, 3, 0],
      [VERIFIER, 0, 2, 0, 0], [PENDING, 0, 0, 0, 0],
    ];
    for (const [uid, records, chain, students, audit] of expected) {
      assert.deepEqual([
        await count(uid, 'confiscation_records'), await count(uid, 'blockchain_records'),
        await count(uid, 'students'), await count(uid, 'audit_logs'),
      ], [records, chain, students, audit], uid);
    }
    await db.exec("update public.app_settings set value = 'true' where key = 'guards_can_view_all'");
    assert.equal(await count(GUARD, 'confiscation_records'), 2);
  });

  await t.test('invalid actors and mismatched names are rejected', async () => {
    await assert.rejects(create(VERIFIER), /NOT_ALLOWED/);
    await assert.rejects(create(PENDING), /NOT_ALLOWED/);
    await assert.rejects(create(GUARD, { name: 'Someone Else' }), /STUDENT_NAME_MISMATCH/);
  });

  await t.test('signed-in users cannot write or call create_incident', async () => {
    for (const sql of [
      'delete from public.confiscation_records',
      "update public.profiles set role = 'admin'",
      "update public.blockchain_records set record_hash = null",
      "insert into public.audit_logs (action) values ('X')",
      'select hash_salt from public.confiscation_records',
      `select public.create_incident('${ADMIN}','A-1','Ab','${category}','cd','efg','hij')`,
    ]) {
      await assert.rejects(as('authenticated', GUARD, sql), /permission denied/, sql);
    }
    await assert.rejects(as('anon', null, 'select 1 from public.students'), /permission denied/);
  });

  await t.test('finalized records, audit logs and chain hashes are protected', async () => {
    await assert.rejects(db.exec("update public.confiscation_records set reason = 'changed'"), /IMMUTABLE/);
    await assert.rejects(db.exec('delete from public.confiscation_records'), /IMMUTABLE/);
    await assert.rejects(db.exec('truncate public.audit_logs'), /APPEND_ONLY/);
    await assert.rejects(db.exec('delete from public.audit_logs'), /APPEND_ONLY/);
    await db.exec(`update public.blockchain_records set record_hash = repeat('a', 64) where incident_id = '${first}'`);
    await assert.rejects(db.exec(`update public.blockchain_records set record_hash = repeat('b', 64) where incident_id = '${first}'`), /PROTECTED/);
    await assert.rejects(db.exec('delete from public.blockchain_records'), /PROTECTED/);
  });

  await t.test('only an admin can correct, once, leaving the original intact', async () => {
    const fix = { supersedes: first, correction: 'Sample correction' };
    await assert.rejects(create(GUARD, fix), /NOT_ALLOWED/);
    await create(ADMIN, fix);
    await assert.rejects(create(ADMIN, fix), /ORIGINAL_NOT_CORRECTABLE/);
    const rows = (await db.query('select status from public.confiscation_records where id = $1', [first])).rows;
    assert.equal(rows[0].status, 'superseded');
  });

  await db.close();
});
