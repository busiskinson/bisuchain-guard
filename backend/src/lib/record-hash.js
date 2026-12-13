'use strict';

// The single definition of what gets hashed. Registration and verification MUST
// both use this function. Never edit version 1 once records are registered:
// add a new version instead.
const { createHash } = require('node:crypto');

const HASH_VERSION = 'bcg-v1';

// Order matters. All are columns of confiscation_records that never change.
const HASHED_FIELDS = Object.freeze([
  'incident_reference',
  'student_number_snapshot',
  'student_name_snapshot',
  'category_snapshot',
  'item_name_snapshot',
  'item_description',
  'reason',
  'incident_datetime',
  'recorded_by',
  'photo_sha256',
  'hash_salt',
]);

// Returns the exact text that is hashed: a JSON array of [name, value] pairs.
function canonicalize(record) {
  const pairs = HASHED_FIELDS.map((field) => {
    let value = record[field];
    if (value === undefined) {
      throw new Error(`Cannot hash record: field "${field}" was not loaded`);
    }
    // The database may return "+00:00" text or a Date; hash one spelling only.
    if (field === 'incident_datetime') value = new Date(value).toISOString();
    return [field, value];
  });
  return JSON.stringify([HASH_VERSION, pairs]);
}

function hashRecord(record) {
  return createHash('sha256').update(canonicalize(record), 'utf8').digest('hex');
}

module.exports = { HASH_VERSION, HASHED_FIELDS, canonicalize, hashRecord };
