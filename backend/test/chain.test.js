'use strict';

// The real contract on a local in-memory blockchain (ganache), the real chain
// service, and the real API over the real SQL.
const test = require('node:test');
const assert = require('node:assert/strict');
const { ethers } = require('ethers');
const ganache = require('ganache');
const { createTestDb } = require('../test-support/test-db');
const { compile } = require('../src/lib/compile');
const { createChain } = require('../src/chain');
const { createDb } = require('../src/db');
const { createApp } = require('../src/app');

const ADMIN = '00000000-0000-4000-8000-00000000000a';
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const HASH = `0x${'ab'.repeat(32)}`;

test('blockchain', async (t) => {
  const node = ganache.provider({ logging: { quiet: true }, chain: { chainId: 1337 } });
  const provider = new ethers.BrowserProvider(node, 1337, { cacheTimeout: -1 });
  provider.pollingInterval = 20;
  const keys = Object.values(node.getInitialAccounts()).map((a) => a.secretKey);
  const [owner, registrar, stranger] = keys.map((k) => new ethers.Wallet(k, provider));

  const { abi, bytecode } = compile();
  const factory = new ethers.ContractFactory(abi, bytecode, owner);
  const contract = await (await factory.deploy(registrar.address)).waitForDeployment();
  const address = await contract.getAddress();
  const asRegistrar = contract.connect(registrar);

  await t.test('contract: register once, read back, verify, emit an event', async () => {
    const receipt = await (await asRegistrar.registerIncident('REF-1', HASH)).wait();
    const event = receipt.logs.map((l) => contract.interface.parseLog(l)).find(Boolean);
    assert.equal(event.name, 'IncidentRegistered');
    assert.equal(event.args.recordHash, HASH);
    assert.equal(event.args.referenceId, 'REF-1');
    const [hash, registeredAt, exists] = await contract.getRecord('REF-1');
    assert.deepEqual([hash, registeredAt > 0n, exists], [HASH, true, true]);
    assert.equal(await contract.verifyIncident('REF-1', HASH), true);
    assert.equal(await contract.verifyIncident('REF-1', `0x${'cd'.repeat(32)}`), false);
    assert.equal(await contract.verifyIncident('NONE', ethers.ZeroHash), false);
    assert.equal((await contract.getRecord('NONE'))[2], false);
  });

  await t.test('contract: no duplicates, empty values or outsiders', async () => {
    await assert.rejects(asRegistrar.registerIncident.staticCall('REF-1', `0x${'cd'.repeat(32)}`), /AlreadyRegistered/);
    await assert.rejects(asRegistrar.registerIncident.staticCall('', HASH), /EmptyValue/);
    await assert.rejects(asRegistrar.registerIncident.staticCall('REF-2', ethers.ZeroHash), /EmptyValue/);
    await assert.rejects(contract.connect(stranger).registerIncident.staticCall('REF-2', HASH), /NotAllowed/);
    await assert.rejects(contract.connect(stranger).setRegistrar.staticCall(stranger.address, true), /NotAllowed/);
  });

  // --- the whole system ---
  const pg = await createTestDb();
  const db = createDb((work) => pg.transaction((tx) => work(async (sql, params) => (await tx.query(sql, params)).rows)));
  await pg.query('insert into auth.users (id, email) values ($1, $2)', [ADMIN, 'admin@example.test']);
  await pg.exec(`update public.profiles set role = 'admin', is_active = true where id = '${ADMIN}'`);
  const category = (await pg.query("select id from public.item_categories where name = 'Other'")).rows[0].id;
  const files = new Map();
  const storage = {
    upload: async (path, buffer) => { files.set(path, buffer); },
    download: async (path) => files.get(path) || null,
    signedUrl: async (path) => `https://storage.test/${path}`,
    remove: async (path) => { files.delete(path); },
  };
  const auth = { verifyToken: async () => ({ id: ADMIN }) };
  const serverFor = (chain) => {
    const app = createApp({ db, auth, storage, chain, corsOrigins: [], rateLimit: false });
    const server = app.listen(0);
    t.after(() => server.close());
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const call = async (method, path, body) => {
      const isForm = body instanceof FormData;
      const res = await fetch(base + path, {
        method,
        headers: { Authorization: 'Bearer x', ...(body && !isForm && { 'Content-Type': 'application/json' }) },
        body: isForm ? body : body && JSON.stringify(body),
      });
      return { status: res.status, body: await res.json() };
    };
    return { app, call };
  };
  t.after(async () => { await pg.close(); });

  const chainFor = (wallet) => createChain({
    provider, privateKey: wallet.privateKey, contractAddress: address, chainId: 1337, networkName: 'local',
  });
  const good = serverFor(chainFor(registrar));
  const unauthorized = serverFor(chainFor(stranger));

  async function record(server, photo) {
    const form = new FormData();
    Object.entries({
      student_number: 'SAMPLE-0001', student_name: 'Sample Student One', category_id: category,
      item_name: 'Sample item', item_description: 'Sample description', reason: 'Sample reason',
    }).forEach(([k, v]) => form.set(k, v));
    if (photo) form.set('photo', new Blob([photo]), 'p.png');
    const res = await server.call('POST', '/incidents', form);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    await server.app.locals.registrar.idle();
    return res.body;
  }
  const verify = async (ref) => (await good.call('POST', '/verify', { incident_reference: ref })).body;
  const detail = async (id) => (await good.call('GET', `/incidents/${id}`)).body;
  const tamper = async (sql) => {
    await pg.exec('alter table public.confiscation_records disable trigger protect_record');
    await pg.exec(sql);
    await pg.exec('alter table public.confiscation_records enable trigger protect_record');
  };

  let first;

  await t.test('a new incident is registered and verifies', async () => {
    first = await record(good);
    const { chain } = await detail(first.id);
    assert.equal(chain.registration_status, 'confirmed', chain.error_message);
    assert.match(chain.transaction_hash, /^0x[0-9a-f]{64}$/);
    assert.ok(chain.block_number > 0 && chain.registered_at);
    assert.equal(chain.network_name, 'local');
    assert.equal(chain.contract_address, address);
    const result = await verify(first.incident_reference);
    assert.equal(result.result, 'VERIFIED', result.message);
    assert.equal(result.computed_hash, result.chain_hash);
    assert.equal(result.transaction_hash, chain.transaction_hash);
    assert.equal((await contract.getRecord(first.incident_reference))[0], `0x${chain.record_hash}`);
  });

  await t.test('a modified record is detected', async () => {
    const changed = await record(good);
    await tamper(`update public.confiscation_records set reason = 'tampered' where id = '${changed.id}'`);
    assert.equal((await verify(changed.incident_reference)).result, 'INTEGRITY_MISMATCH');
  });

  await t.test('a swapped or deleted photo is detected', async () => {
    const saved = await record(good, PNG);
    assert.equal((await verify(saved.incident_reference)).result, 'VERIFIED');
    const [path] = [...files.keys()];
    files.set(path, Buffer.concat([PNG, Buffer.from('x')]));
    assert.equal((await verify(saved.incident_reference)).result, 'INTEGRITY_MISMATCH');
    files.delete(path);
    assert.equal((await verify(saved.incident_reference)).result, 'INTEGRITY_MISMATCH');
  });

  await t.test('a failed transaction keeps the record and can be retried', async () => {
    const saved = await record(unauthorized);
    const failed = (await detail(saved.id)).chain;
    assert.equal(failed.registration_status, 'failed');
    assert.ok(failed.error_message);
    assert.equal((await verify(saved.incident_reference)).result, 'NOT_REGISTERED');
    const retry = await good.call('POST', `/incidents/${saved.id}/retry-registration`);
    assert.equal(retry.status, 200, JSON.stringify(retry.body));
    await good.app.locals.registrar.idle();
    assert.equal((await detail(saved.id)).chain.registration_status, 'confirmed');
    assert.equal((await verify(saved.incident_reference)).result, 'VERIFIED');
  });

  await t.test('a record changed before its retry is not registered', async () => {
    const saved = await record(unauthorized);
    await tamper(`update public.confiscation_records set reason = 'tampered' where id = '${saved.id}'`);
    await good.call('POST', `/incidents/${saved.id}/retry-registration`);
    await good.app.locals.registrar.idle();
    assert.equal((await detail(saved.id)).chain.registration_status, 'failed');
    assert.equal((await contract.getRecord(saved.incident_reference))[2], false);
  });

  await t.test('waiting records are picked up at start-up', async () => {
    const offline = serverFor(null);
    const saved = await record({ ...offline, app: { locals: { registrar: { idle: async () => {} } } } });
    assert.equal((await detail(saved.id)).chain.registration_status, 'pending');
    await good.app.locals.registrar.resume();
    await good.app.locals.registrar.idle();
    assert.equal((await detail(saved.id)).chain.registration_status, 'confirmed');
  });

  await t.test('unknown references and network failures are reported honestly', async () => {
    assert.equal((await verify('BCG-2026-000000000000')).result, 'NOT_REGISTERED');
    const down = serverFor({
      ...chainFor(registrar),
      read: async () => { throw new Error('secret rpc address unreachable'); },
    });
    const result = (await down.call('POST', '/verify', { incident_reference: first.incident_reference })).body;
    assert.equal(result.result, 'VERIFICATION_ERROR');
    assert.doesNotMatch(JSON.stringify(result), /secret rpc/);
  });
});
