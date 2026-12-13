import assert from 'node:assert/strict';
import test from 'node:test';
import { dayKey, toCsv } from '../js/lib/format.js';

test('CSV quotes separators and blocks spreadsheet formulas', () => {
  assert.equal(toCsv([['a,b', 'say "hi"', null]]), '"a,b","say ""hi""",');
  assert.equal(toCsv([['=1+1', '@x', '-2']]), "'=1+1,'@x,'-2");
});

test('days follow the school time zone, not UTC', () => {
  assert.equal(dayKey('2026-12-12T17:00:00Z'), '2026-12-13');
});

test('demo API enforces roles and never claims a blockchain result', async () => {
  const store = new Map();
  globalThis.sessionStorage = {
    getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k),
  };
  const { demoRequest } = await import('../js/demo-api.js');
  const call = (method, path, query = {}, body) => demoRequest(method, path, query, body);

  await assert.rejects(call('GET', '/me'), /sign in/);

  store.set('bcg-demo-role', 'security_guard');
  await assert.rejects(call('GET', '/users'), /permission/);
  await assert.rejects(call('GET', '/students'), /permission/);
  const own = await call('GET', '/incidents');
  assert.ok(own.items.length && own.items.every((r) => r.recorded_by === 'demo-guard'));

  const categories = await call('GET', '/categories');
  const form = new FormData();
  Object.entries({
    student_number: 'SAMPLE-0001', student_name: 'Someone Else', category_id: categories[0].id,
    item_name: 'Item', item_description: 'Description', reason: 'Reason',
  }).forEach(([k, v]) => form.set(k, v));
  await assert.rejects(call('POST', '/incidents', {}, form), /does not match/);
  form.set('student_name', 'Sample Student One');
  const saved = await call('POST', '/incidents', {}, form);
  assert.equal(saved.chain_status, 'pending');

  store.set('bcg-demo-role', 'verifier');
  await assert.rejects(call('GET', '/incidents'), /permission/);
  const result = await call('POST', '/verify', {}, { incident_reference: saved.incident_reference });
  assert.equal(result.result, 'VERIFICATION_ERROR');
  assert.equal(result.permitted.student_name, undefined);
});
