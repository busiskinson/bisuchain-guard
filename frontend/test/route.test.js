import assert from 'node:assert/strict';
import test from 'node:test';
import { publicScreen } from '../js/lib/route.js';

test('visitors see the landing page first and sign in for anything else', () => {
  assert.equal(publicScreen(''), 'landing');
  assert.equal(publicScreen('login'), 'login');
  assert.equal(publicScreen('dashboard'), 'login');
  assert.equal(publicScreen('incident'), 'login');
});
