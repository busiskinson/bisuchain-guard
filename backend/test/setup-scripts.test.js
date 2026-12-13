'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ethers } = require('ethers');
const ganache = require('ganache');
const { createWallet } = require('../src/new-wallet');
const { deploy } = require('../src/deploy-contract');

function envFile(extra = '') {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bcg-')), '.env');
  fs.writeFileSync(file, `PORT=4000\nRPC_URL=\nCHAIN_ID=1337\nCONTRACT_ADDRESS=\nREGISTRAR_PRIVATE_KEY=\n${extra}`);
  return file;
}
const read = (file, name) => new RegExp(`^${name}=(.*)$`, 'm').exec(fs.readFileSync(file, 'utf8'))[1];

test('new wallet: key goes to the file, only the address is returned, never replaced', () => {
  const file = envFile();
  const first = createWallet(file);
  assert.equal(first.address, new ethers.Wallet(read(file, 'REGISTRAR_PRIVATE_KEY')).address);
  assert.ok(!JSON.stringify(first).includes(read(file, 'REGISTRAR_PRIVATE_KEY').slice(2)));
  assert.match(read(file, 'RPC_URL'), /^https:\/\//);
  assert.equal(read(file, 'PORT'), '4000');
  const again = createWallet(file);
  assert.deepEqual([again.address, again.created], [first.address, false]);
});

test('deploy: needs funds, then writes the contract address once', async () => {
  const node = ganache.provider({ logging: { quiet: true }, chain: { chainId: 1337 } });
  const provider = new ethers.BrowserProvider(node, 1337, { cacheTimeout: -1 });
  provider.pollingInterval = 20;
  const file = envFile();
  const { address } = createWallet(file);
  await assert.rejects(deploy(file, { provider }), /no test ETH/);

  const rich = new ethers.Wallet(Object.values(node.getInitialAccounts())[0].secretKey, provider);
  await (await rich.sendTransaction({ to: address, value: ethers.parseEther('1') })).wait();
  const contract = await deploy(file, { provider });
  assert.equal(read(file, 'CONTRACT_ADDRESS'), contract);
  assert.notEqual(await provider.getCode(contract), '0x');
  await assert.rejects(deploy(file, { provider }), /already/);
});

test('deploy refuses a chain that does not match CHAIN_ID', async () => {
  const node = ganache.provider({ logging: { quiet: true }, chain: { chainId: 1 } });
  const file = envFile();
  createWallet(file);
  await assert.rejects(deploy(file, { provider: new ethers.BrowserProvider(node) }), /chain/);
});
