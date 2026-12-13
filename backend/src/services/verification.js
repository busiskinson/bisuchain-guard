'use strict';

// Recalculate the hash from the stored record and compare it with the chain.
const { createHash } = require('node:crypto');
const { hashRecord } = require('../lib/record-hash');

const MESSAGES = {
  unconfigured: 'The blockchain is not connected yet, so this record cannot be verified.',
  unreachable: 'The blockchain or the stored data could not be read. Try again later.',
  missing: 'This reference is registered on the blockchain but the record is gone from the database.',
  photo: 'The stored photo was changed or removed.',
};

async function verifyRecord({ chain, storage }, reference, record) {
  const outcome = (result, extra = {}) => ({ result, computed_hash: null, chain_hash: null, ...extra });
  if (!chain) return outcome('VERIFICATION_ERROR', { message: MESSAGES.unconfigured });
  try {
    const onChain = await chain.read(reference);
    if (!onChain.exists) return outcome('NOT_REGISTERED');
    if (!record) return outcome('INTEGRITY_MISMATCH', { chain_hash: onChain.hash, message: MESSAGES.missing });

    const computed = hashRecord(record);
    const hashes = { computed_hash: computed, chain_hash: onChain.hash };
    if (computed !== onChain.hash) return outcome('INTEGRITY_MISMATCH', hashes);

    // The hash covers the photo's fingerprint; also check the file itself.
    if (record.photo_path) {
      const file = await storage.download(record.photo_path);
      if (!file || createHash('sha256').update(file).digest('hex') !== record.photo_sha256) {
        return outcome('INTEGRITY_MISMATCH', { ...hashes, message: MESSAGES.photo });
      }
    }
    return outcome('VERIFIED', hashes);
  } catch (error) {
    console.error(`Verification of ${reference} failed: ${error.shortMessage || error.code || 'read error'}`);
    return outcome('VERIFICATION_ERROR', { message: MESSAGES.unreachable });
  }
}

module.exports = { verifyRecord };
