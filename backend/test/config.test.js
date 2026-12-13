'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config');

const base = {
  DATABASE_URL: 'postgresql://u:p@db.example.test:5432/postgres',
  SUPABASE_URL: 'https://x.example.test',
  SUPABASE_SECRET_KEY: 'k',
  CORS_ORIGIN: 'https://site.example.test/',
};

test('hosts without files can give the certificate as a variable', () => {
  const pem = '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----';
  assert.equal(loadConfig({ ...base, DATABASE_CA_CERT: pem }).databaseCa, pem);
  // Some dashboards turn line breaks into the two characters \n.
  assert.equal(loadConfig({ ...base, DATABASE_CA_CERT: pem.replaceAll('\n', '\\n') }).databaseCa, pem);
  assert.equal(loadConfig(base).databaseCa, null);
});

test('origins lose a trailing slash and required settings are named', () => {
  assert.deepEqual(loadConfig(base).corsOrigins, ['https://site.example.test']);
  assert.throws(() => loadConfig({}), /DATABASE_URL.*CORS_ORIGIN/);
});
