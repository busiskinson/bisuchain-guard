'use strict';

// Reads and updates single lines of backend/.env, leaving the rest as it is.
const fs = require('node:fs');
const path = require('node:path');

const ENV_PATH = path.join(__dirname, '..', '..', '.env');
const line = (name) => new RegExp(`^${name}=[^\\r\\n]*`, 'm');

const getValue = (text, name) => (line(name).exec(text)?.[0].slice(name.length + 1) || '').trim();

function setValue(text, name, value) {
  const entry = `${name}=${value}`;
  return line(name).test(text) ? text.replace(line(name), () => entry) : `${text.replace(/\s*$/, '')}\n${entry}\n`;
}

const readEnv = (file) => fs.readFileSync(file, 'utf8');
const writeEnv = (file, text) => fs.writeFileSync(file, text);

module.exports = { ENV_PATH, getValue, setValue, readEnv, writeEnv };
