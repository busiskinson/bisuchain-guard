'use strict';

const { createHash, randomUUID } = require('node:crypto');
const { HttpError } = require('../lib/errors');

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

// Decide the type from the file's first bytes; names and headers can lie.
const TYPES = [
  { ext: 'jpg', mime: 'image/jpeg', matches: (b) => b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) },
  { ext: 'png', mime: 'image/png', matches: (b) => b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) },
  {
    ext: 'webp',
    mime: 'image/webp',
    matches: (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP',
  },
];

// Uploads to a random name and returns what the record must store.
async function savePhoto(storage, buffer) {
  const type = TYPES.find((t) => t.matches(buffer));
  if (!type) throw new HttpError(400, 'The photo must be a real JPG, PNG or WebP image.');
  const path = `${new Date().getUTCFullYear()}/${randomUUID()}.${type.ext}`;
  await storage.upload(path, buffer, type.mime);
  return { path, sha256: createHash('sha256').update(buffer).digest('hex') };
}

module.exports = { MAX_PHOTO_BYTES, savePhoto };
