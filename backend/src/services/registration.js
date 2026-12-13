'use strict';

// Registers record hashes on the blockchain. A failure never loses the record:
// the row stays "failed" or "pending" and can be retried.
const { hashRecord } = require('../lib/record-hash');
const { audit } = require('./common');

const LOAD = `select r.*, b.record_hash, b.transaction_hash, b.registration_status
  from public.confiscation_records r join public.blockchain_records b on b.incident_id = r.id
  where r.id = $1`;

// Never store whole library errors: they can contain the RPC address.
const describe = (error) => String(error.shortMessage || error.message || 'Unknown error')
  .replace(/https?:\/\/\S+/g, '[address]').slice(0, 200);

function createRegistrar({ db, chain }) {
  // One send at a time, so two records never use the same wallet nonce.
  let queue = Promise.resolve();
  const running = new Set();
  const track = (promise) => {
    running.add(promise);
    promise.finally(() => running.delete(promise));
    return promise;
  };

  async function update(id, actorId, fields) {
    const names = Object.keys(fields);
    await db.system(async (q) => {
      // Column names come from this file only, never from a request.
      const rows = await q(`update public.blockchain_records
        set ${names.map((n, i) => `${n} = $${i + 2}`).join(', ')}
        where incident_id = $1 and registration_status <> 'confirmed' returning registration_status`,
      [id, ...names.map((n) => fields[n])]);
      if (rows.length && ['confirmed', 'failed'].includes(fields.registration_status)) {
        await audit(q, actorId, 'CHAIN_REGISTRATION',
          { result: fields.registration_status, error: fields.error_message || undefined }, id);
      }
    });
  }

  const confirmed = (id, actorId, transactionHash, blockNumber, registeredAt = new Date()) => update(id, actorId, {
    registration_status: 'confirmed', transaction_hash: transactionHash, block_number: blockNumber,
    registered_at: registeredAt, error_message: null,
  });
  const failed = (id, actorId, message) => update(id, actorId,
    { registration_status: 'failed', error_message: message });

  async function watch(id, actorId, transactionHash) {
    try {
      const block = await chain.waitFor(transactionHash);
      if (block !== null) await confirmed(id, actorId, transactionHash, block);
    } catch (error) {
      await failed(id, actorId, describe(error));
    }
  }

  async function submit(id, actorId) {
    const [record] = await db.system((q) => q(LOAD, [id]));
    if (!record || record.registration_status === 'confirmed') return;
    try {
      const hash = hashRecord(record);
      // The first hash is kept. A different one now means the record changed.
      if (record.record_hash && record.record_hash !== hash) {
        await failed(id, actorId, 'The record changed after it was saved. It was not registered.');
        return;
      }
      const network = {
        record_hash: hash, network_name: chain.networkName, chain_id: chain.chainId,
        contract_address: chain.contractAddress,
      };
      await update(id, actorId, network);

      const existing = await chain.read(record.incident_reference);
      if (existing.exists) {
        if (existing.hash !== hash) {
          await failed(id, actorId, 'A different hash is already registered for this reference ID.');
          return;
        }
        const found = await chain.findRegistration(record.incident_reference).catch(() => null);
        await confirmed(id, actorId, found?.transactionHash || record.transaction_hash,
          found?.blockNumber || null, existing.registeredAt);
        return;
      }

      const transactionHash = await chain.register(record.incident_reference, hash);
      await update(id, actorId, {
        registration_status: 'submitted', transaction_hash: transactionHash, error_message: null,
      });
      track(watch(id, actorId, transactionHash));
    } catch (error) {
      console.error(`Registration of ${record.incident_reference} failed: ${describe(error)}`);
      await failed(id, actorId, describe(error));
    }
  }

  const registrar = {
    // Resolves once the transaction is sent; confirmation continues afterwards.
    register(id, actorId) {
      if (!chain) return Promise.resolve();
      queue = queue.then(() => submit(id, actorId))
        .catch((error) => console.error(`Registration could not be recorded: ${describe(error)}`));
      return queue;
    },
    // Records saved while the chain was unavailable, or still unconfirmed.
    async resume() {
      if (!chain) return;
      const rows = await db.system((q) => q(`select incident_id from public.blockchain_records
        where registration_status in ('pending', 'submitted') order by created_at`));
      for (const row of rows) registrar.register(row.incident_id, null);
    },
    async idle() {
      await queue;
      while (running.size) await Promise.all(running);
    },
  };
  return registrar;
}

module.exports = { createRegistrar };
