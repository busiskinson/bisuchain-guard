'use strict';

// Creates the server's TESTNET wallet. The private key is written to
// backend/.env and never printed. Run: npm --prefix backend run new-wallet
const { ethers } = require('ethers');
const { ENV_PATH, getValue, setValue, readEnv, writeEnv } = require('./lib/env-file');

// A free public Sepolia endpoint. Replace with your own provider if it is slow.
const DEFAULT_RPC = 'https://ethereum-sepolia-rpc.publicnode.com';

function createWallet(file = ENV_PATH) {
  let text = readEnv(file);
  let key = getValue(text, 'REGISTRAR_PRIVATE_KEY');
  const created = !key;
  if (created) {
    key = ethers.Wallet.createRandom().privateKey;
    text = setValue(text, 'REGISTRAR_PRIVATE_KEY', key);
  }
  if (!getValue(text, 'RPC_URL')) text = setValue(text, 'RPC_URL', DEFAULT_RPC);
  writeEnv(file, text);
  return { address: new ethers.Wallet(key).address, created };
}

if (require.main === module) {
  const { address, created } = createWallet();
  console.log(created ? 'OK: new testnet wallet saved in backend\\.env' : 'A wallet already exists; it was not changed.');
  console.log(`Wallet address (safe to share): ${address}`);
  console.log('NEXT: get free Sepolia test ETH for this address. Never send real money to it.');
}

module.exports = { createWallet };
