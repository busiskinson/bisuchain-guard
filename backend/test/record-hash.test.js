'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { HASHED_FIELDS, hashRecord } = require('../src/lib/record-hash');

const sample = {
  incident_reference: 'BCG-2026-0123456789AB',
  student_number_snapshot: 'SAMPLE-0001',
  student_name_snapshot: 'Sample Student One',
  category_snapshot: 'Other',
  item_name_snapshot: 'Sample item',
  item_description: 'Sample description',
  reason: 'Sample reason',
  incident_datetime: '2026-12-13T05:00:00.000Z',
  recorded_by: '00000000-0000-0000-0000-000000000001',
  photo_sha256: null,
  hash_salt: 'a'.repeat(64),
};

test('same record gives the same hash regardless of key order', () => {
  const reversed = Object.fromEntries(Object.entries(sample).reverse());
  assert.equal(hashRecord(reversed), hashRecord(sample));
  assert.match(hashRecord(sample), /^[0-9a-f]{64}$/);
});

test('different spellings of the same instant hash the same', () => {
  assert.equal(
    hashRecord({ ...sample, incident_datetime: '2026-12-13T13:00:00+08:00' }),
    hashRecord(sample));
});

test('changing any hashed field changes the hash', () => {
  for (const field of HASHED_FIELDS) {
    const changed = field === 'incident_datetime' ? '2026-12-13T05:00:00.001Z' : `${sample[field]}x`;
    assert.notEqual(hashRecord({ ...sample, [field]: changed }), hashRecord(sample), field);
  }
});

test('fields that may change later are not hashed', () => {
  assert.equal(hashRecord({ ...sample, status: 'superseded', course: 'X' }), hashRecord(sample));
});

test('a missing field is an error, not a silent hash', () => {
  const { reason, ...incomplete } = sample;
  assert.throws(() => hashRecord(incomplete), /reason/);
});
