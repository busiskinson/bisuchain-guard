'use strict';

// Deploys IncidentRegistry from the server wallet and saves its address.
// Run: npm --prefix backend run deploy-contract
// (To deploy from Remix instead, see docs/BLOCKCHAIN.md.)
const { ethers } = require('ethers');
const { compile } = require('./lib/compile');
const { ENV_PATH, getValue, setValue, readEnv, writeEnv } = require('./lib/env-file');

async function deploy(file = ENV_PATH, { provider, force = false } = {}) {
  const text = readEnv(file);
  const key = getValue(text, 'REGISTRAR_PRIVATE_KEY');
  const rpcUrl = getValue(text, 'RPC_URL');
  const chainId = Number(getValue(text, 'CHAIN_ID')) || 11155111;
  if (!key || !rpcUrl && !provider) throw new Error('Run "npm --prefix backend run new-wallet" first.');
  if (getValue(text, 'CONTRACT_ADDRESS') && !force) {
    throw new Error('CONTRACT_ADDRESS is already set. Records stay on that contract. Add --force only to start over.');
  }

  const network = provider || new ethers.JsonRpcProvider(rpcUrl);
  const actual = Number((await network.getNetwork()).chainId);
  if (actual !== chainId) throw new Error(`Connected to chain ${actual}, but CHAIN_ID is ${chainId}.`);
  if (actual === 1) throw new Error('This chain is Ethereum mainnet, which uses real money. Use a testnet.');

  const wallet = new ethers.Wallet(key, network);
  if (await network.getBalance(wallet.address) === 0n) {
    throw new Error(`Wallet ${wallet.address} has no test ETH yet. Use a Sepolia faucet, then try again.`);
  }
  const { abi, bytecode } = compile();
  const contract = await new ethers.ContractFactory(abi, bytecode, wallet).deploy(wallet.address);
  await contract.waitForDeployment();
  const address = await contract.getAddress();
  writeEnv(file, setValue(readEnv(file), 'CONTRACT_ADDRESS', address));
  return address;
}

if (require.main === module) {
  console.log('Deploying... this can take a minute.');
  deploy(ENV_PATH, { force: process.argv.includes('--force') })
    .then((address) => console.log(`OK: contract deployed at ${address} and saved in backend\\.env`))
    .catch((error) => {
      console.error(error.shortMessage || error.message);
      process.exitCode = 1;
    });
}

module.exports = { deploy };
