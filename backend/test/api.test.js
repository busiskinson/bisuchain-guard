'use strict';

// HTTP tests of the real API over the real SQL. Only the two outside services
// (Supabase Auth and Storage) are replaced with in-memory stand-ins.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createTestDb } = require('../test-support/test-db');
const { createDb } = require('../src/db');
const { createApp } = require('../src/app');

const ADMIN = '00000000-0000-4000-8000-00000000000a';
const GUARD = '00000000-0000-4000-8000-00000000000b';
const GUARD2 = '00000000-0000-4000-8000-00000000000c';
const VERIFIER = '00000000-0000-4000-8000-00000000000d';
const PENDING = '00000000-0000-4000-8000-00000000000e';
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

test('API', async (t) => {
  const pg = await createTestDb();
  const db = createDb((work) => pg.transaction((tx) => work(async (sql, params) => (await tx.query(sql, params)).rows)));
  const files = new Map();
  const addUser = async (id, email, name) => {
    await pg.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)',
      [id, email, { full_name: name }]);
  };
  const auth = {
    verifyToken: async (token) => (/^[0-9a-f-]{36}$/.test(token) ? { id: token } : null),
    createUser: async ({ email, full_name: name }) => {
      const id = crypto.randomUUID();
      await addUser(id, email, name);
      return id;
    },
    deleteUser: async () => {},
  };
  const storage = {
    upload: async (path, buffer) => { files.set(path, buffer); },
    signedUrl: async (path) => `https://storage.test/${path}?token=x`,
    remove: async (path) => { files.delete(path); },
  };
  for (const [id, name] of [[ADMIN, 'Admin'], [GUARD, 'Guard'], [GUARD2, 'Guard Two'],
    [VERIFIER, 'Verifier'], [PENDING, 'Pending']]) {
    await addUser(id, `${name.replace(' ', '')}@example.test`, `Sample ${name}`);
  }
  await pg.exec(`
    update public.profiles set is_active = true where id <> '${PENDING}';
    update public.profiles set role = 'admin' where id = '${ADMIN}';
    update public.profiles set role = 'verifier' where id = '${VERIFIER}';
  `);

  const app = createApp({ db, auth, storage, corsOrigins: ['http://localhost:5500'], rateLimit: false });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  t.after(async () => { server.close(); await pg.close(); });

  async function call(user, method, path, body) {
    const headers = user ? { Authorization: `Bearer ${user}` } : {};
    const isForm = body instanceof FormData;
    if (body && !isForm) headers['Content-Type'] = 'application/json';
    const res = await fetch(base + path, { method, headers, body: isForm ? body : body && JSON.stringify(body) });
    return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
  }

  const category = (await pg.query("select id from public.item_categories where name = 'Other'")).rows[0].id;
  function form(extra = {}, photo) {
    const data = new FormData();
    const values = {
      student_number: 'SAMPLE-0001', student_name: 'Sample Student One', category_id: category,
      item_name: 'Sample item', item_description: 'Sample description', reason: 'Sample reason', ...extra,
    };
    for (const [key, value] of Object.entries(values)) data.set(key, value);
    if (photo) data.set('photo', new Blob([photo], { type: 'image/png' }), 'p.png');
    return data;
  }

  let firstId;
  let firstRef;

  await t.test('rejects missing, invalid and inactive sign-ins', async () => {
    assert.equal((await call(null, 'GET', '/me')).status, 401);
    assert.equal((await call('nonsense', 'GET', '/me')).status, 401);
    assert.equal((await call(PENDING, 'GET', '/me')).status, 403);
    const me = await call(GUARD, 'GET', '/me');
    assert.deepEqual([me.body.role, me.body.full_name], ['security_guard', 'Sample Guard']);
    assert.equal((await call(null, 'GET', '/health')).status, 200);
  });

  await t.test('role permissions are enforced on the server', async () => {
    const forbidden = [
      [GUARD, 'GET', '/users'], [GUARD, 'GET', '/audit'], [GUARD, 'GET', '/students'],
      [GUARD, 'GET', '/reports?type=daily&date=2026-01-01'], [GUARD, 'PUT', '/settings', {}],
      [GUARD, 'POST', '/verify', {}], [VERIFIER, 'GET', '/incidents'], [VERIFIER, 'GET', '/dashboard'],
    ];
    for (const [user, method, path, body] of forbidden) {
      assert.equal((await call(user, method, path, body)).status, 403, `${method} ${path}`);
    }
    assert.equal((await call(VERIFIER, 'POST', '/incidents', form())).status, 403);
  });

  await t.test('a guard records an incident with a photo', async () => {
    const res = await call(GUARD, 'POST', '/incidents', form({}, PNG));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    firstId = res.body.id;
    firstRef = res.body.incident_reference;
    assert.match(firstRef, /^BCG-/);
    assert.equal(files.size, 1);
    const detail = (await call(GUARD, 'GET', `/incidents/${firstId}`)).body;
    assert.equal(detail.student_name, 'Sample Student One');
    assert.equal(detail.recorded_by_name, 'Sample Guard');
    assert.equal(detail.category_id, category);
    assert.equal(detail.chain.registration_status, 'pending');
    assert.match(detail.photo_url, /^https:\/\/storage\.test\//);
    assert.equal(detail.hash_salt, undefined);
    assert.equal(detail.photo_path, undefined);
  });

  await t.test('bad input is rejected and leaves nothing behind', async () => {
    const before = files.size;
    assert.equal((await call(GUARD, 'POST', '/incidents', form({ reason: '  ' }))).status, 400);
    assert.equal((await call(GUARD, 'POST', '/incidents', form({ category_id: 'x' }))).status, 400);
    assert.equal((await call(GUARD, 'POST', '/incidents', form({}, Buffer.from('<svg/>')))).status, 400);
    const mismatch = await call(GUARD, 'POST', '/incidents', form({ student_name: 'Someone Else' }, PNG));
    assert.equal(mismatch.status, 409);
    assert.equal(files.size, before, 'orphan photo was removed');
  });

  await t.test('guards see their own records; search and filters work', async () => {
    await call(GUARD2, 'POST', '/incidents', form({ student_number: 'SAMPLE-0002', student_name: 'Sample Student Two' }));
    const total = async (user, query = '') => (await call(user, 'GET', `/incidents${query}`)).body.total;
    assert.equal(await total(GUARD), 1);
    assert.equal(await total(ADMIN), 2);
    assert.equal(await total(ADMIN, '?q=student%20two'), 1);
    assert.equal(await total(ADMIN, '?q=%25'), 0, 'wildcards are literal text');
    assert.equal(await total(ADMIN, `?guard=${GUARD}`), 1);
    assert.equal(await total(ADMIN, `?category=${category}`), 2);
    assert.equal(await total(ADMIN, '?to=2000-01-01'), 0);
    assert.equal((await call(GUARD2, 'GET', `/incidents/${firstId}`)).status, 404);
  });

  await t.test('dashboard, reports and guard list', async () => {
    const dash = (await call(ADMIN, 'GET', '/dashboard')).body;
    assert.deepEqual(dash.totals, { all: 2, today: 2, week: 2, month: 2 });
    assert.equal(dash.trend.length, 14);
    assert.equal(dash.trend.at(-1).count, 2);
    assert.deepEqual(dash.top_categories, [{ name: 'Other', count: 2 }]);
    assert.equal(dash.chain.pending, 2);
    assert.equal((await call(GUARD, 'GET', '/dashboard')).body.totals.all, 1);
    const today = dash.trend.at(-1).date;
    for (const type of ['daily', 'weekly', 'monthly']) {
      const report = (await call(ADMIN, 'GET', `/reports?type=${type}&date=${today}`)).body;
      assert.equal(report.total, 2, type);
      assert.ok(report.from <= today && report.to >= today);
    }
    const student = await call(ADMIN, 'GET', '/reports?type=student&student_number=SAMPLE-0002');
    assert.equal(student.body.total, 1);
    // Includes inactive guard accounts, so their old records stay filterable.
    assert.equal((await call(ADMIN, 'GET', '/guards')).body.length, 3);
  });

  await t.test('a correction makes a new version that the original guard can see', async () => {
    const res = await call(ADMIN, 'POST', `/incidents/${firstId}/corrections`,
      form({ reason: 'Corrected reason', correction_reason: 'Typo' }));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const original = (await call(GUARD, 'GET', `/incidents/${firstId}`)).body;
    assert.equal(original.status, 'superseded');
    assert.equal(original.superseded_by.id, res.body.id);
    const corrected = (await call(GUARD, 'GET', `/incidents/${res.body.id}`)).body;
    assert.equal(corrected.supersedes.incident_reference, firstRef);
    assert.equal(corrected.correction_reason, 'Typo');
    assert.equal((await call(ADMIN, 'POST', `/incidents/${firstId}/corrections`,
      form({ correction_reason: 'Again' }))).status, 409);
  });

  await t.test('verification never claims a result without a blockchain', async () => {
    const res = await call(VERIFIER, 'POST', '/verify', { incident_reference: firstRef });
    assert.equal(res.body.result, 'VERIFICATION_ERROR');
    assert.deepEqual(Object.keys(res.body.permitted).sort(), ['category', 'incident_datetime', 'status']);
    const list = await call(VERIFIER, 'GET', '/blockchain');
    assert.equal(list.body.total, 3);
    assert.ok(list.body.items[0].incident_reference);
    assert.equal((await call(ADMIN, 'POST', `/incidents/${firstId}/retry-registration`)).status, 503);
    assert.equal((await call(ADMIN, 'GET', '/dashboard')).body.verification.VERIFICATION_ERROR, 1);
  });

  await t.test('students and categories', async () => {
    const student = { student_number: 'SAMPLE-0100', full_name: 'Sample New', course: null, year_level: 2, section: null };
    assert.equal((await call(ADMIN, 'POST', '/students', student)).status, 201);
    assert.equal((await call(ADMIN, 'POST', '/students', student)).status, 409);
    const found = (await call(ADMIN, 'GET', '/students?q=sample%20new')).body;
    assert.equal(found.total, 1);
    assert.equal((await call(ADMIN, 'PUT', `/students/${found.items[0].id}`, { ...student, section: 'B' })).status, 200);
    assert.equal((await call(GUARD, 'GET', '/students/lookup?number=SAMPLE-0100')).body.full_name, 'Sample New');
    assert.equal((await call(ADMIN, 'POST', '/categories', { name: 'New category' })).status, 201);
    const list = (await call(GUARD, 'GET', '/categories')).body;
    const added = list.find((c) => c.name === 'New category');
    assert.equal((await call(ADMIN, 'PUT', `/categories/${added.id}`, { is_active: false })).status, 200);
  });

  await t.test('account management', async () => {
    const account = {
      full_name: 'Sample Fresh', email: 'fresh@example.test', role: 'verifier', password: 'long-enough-password',
    };
    assert.equal((await call(ADMIN, 'POST', '/users', { ...account, password: 'short' })).status, 400);
    assert.equal((await call(ADMIN, 'POST', '/users', account)).status, 201);
    const fresh = (await call(ADMIN, 'GET', '/users')).body.find((u) => u.email === account.email);
    assert.deepEqual([fresh.role, fresh.is_active], ['verifier', true]);
    assert.equal((await call(ADMIN, 'PATCH', `/users/${fresh.id}`, { is_active: false })).status, 200);
    assert.equal((await call(fresh.id, 'GET', '/me')).status, 403);
    assert.equal((await call(ADMIN, 'PATCH', `/users/${ADMIN}`, { is_active: false })).status, 400);
  });

  await t.test('settings change behaviour and everything is audited', async () => {
    const settings = { school_name: 'Sample School', guards_can_view_all: true, photos_enabled: false };
    assert.equal((await call(ADMIN, 'PUT', '/settings', settings)).status, 200);
    assert.equal((await call(GUARD, 'GET', '/settings')).body.school_name, 'Sample School');
    assert.equal((await call(GUARD, 'GET', '/incidents')).body.total, 3);
    assert.equal((await call(GUARD, 'POST', '/incidents', form({}, PNG))).status, 400);
    const actions = (await call(ADMIN, 'GET', '/audit')).body.items.map((a) => a.action);
    for (const action of ['SETTINGS_UPDATED', 'USER_SAVED', 'STUDENT_CREATED', 'CATEGORY_SAVED',
      'VERIFICATION', 'REPORT_GENERATED']) {
      assert.ok(actions.includes(action), action);
    }
    const filtered = (await call(ADMIN, 'GET', '/audit?action=VERIFICATION')).body;
    assert.equal(filtered.total, 1);
    assert.equal(filtered.items[0].user_name, 'Sample Verifier');
  });

  await t.test('the API database role cannot alter tables or disable protection', async () => {
    await pg.exec('set role chain_guard_api');
    try {
      await assert.rejects(pg.exec('alter table public.confiscation_records disable trigger protect_record'), /owner|permission/);
      await assert.rejects(pg.exec('select 1 from public.students'), /permission denied/);
    } finally {
      await pg.exec('reset role');
    }
  });

  await t.test('CORS only allows the configured site', async () => {
    const res = await fetch(`${base}/health`, { headers: { Origin: 'https://evil.example' } });
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  });
});
