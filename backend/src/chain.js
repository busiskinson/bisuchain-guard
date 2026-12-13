'use strict';

// All talking to the smart contract happens here. The private key stays in
// this process and is never logged or returned.
const { ethers } = require('ethers');

const ABI = [
  'function registerIncident(string referenceId, bytes32 recordHash)',
  'function getRecord(string referenceId) view returns (bytes32 recordHash, uint64 registeredAt, bool exists)',
  'function isRegistrar(address) view returns (bool)',
  'event IncidentRegistered(bytes32 indexed referenceKey, string referenceId, bytes32 recordHash, address indexed registrar, uint256 registeredAt)',
  'error NotAllowed()',
  'error EmptyValue()',
  'error AlreadyRegistered()',
];

function createChain({ provider, privateKey, contractAddress, chainId, networkName }) {
  const wallet = new ethers.Wallet(privateKey, provider);
  const contract = new ethers.Contract(contractAddress, ABI, wallet);

  return {
    chainId,
    networkName,
    contractAddress,
    walletAddress: wallet.address,

    // Hashes are 64 hex characters here, without "0x".
    async read(reference) {
      const [hash, registeredAt, exists] = await contract.getRecord(reference);
      return { exists, hash: hash.slice(2), registeredAt: new Date(Number(registeredAt) * 1000) };
    },

    // Sends the transaction and returns its hash without waiting for a block.
    async register(reference, hash) {
      const transaction = await contract.registerIncident(reference, `0x${hash}`);
      return transaction.hash;
    },

    // Resolves with the block number once mined; null if it is not mined in time.
    async waitFor(transactionHash, timeoutMs = 180000) {
      let receipt;
      try {
        receipt = await provider.waitForTransaction(transactionHash, 1, timeoutMs);
      } catch (error) {
        if (error.code === 'TIMEOUT') return null;
        throw error;
      }
      if (!receipt) return null;
      if (receipt.status !== 1) throw new Error('The transaction was rejected by the blockchain.');
      return receipt.blockNumber;
    },

    // For a registration whose transaction hash was never saved.
    async findRegistration(reference) {
      const events = await contract.queryFilter(contract.filters.IncidentRegistered(ethers.id(reference)));
      return events[0]
        ? { transactionHash: events[0].transactionHash, blockNumber: events[0].blockNumber }
        : null;
    },

    // Problems worth telling the operator about at start-up.
    async diagnose() {
      const network = await provider.getNetwork();
      if (Number(network.chainId) !== chainId) return `RPC_URL is chain ${network.chainId}, but CHAIN_ID is ${chainId}.`;
      if (await provider.getCode(contractAddress) === '0x') return 'There is no contract at CONTRACT_ADDRESS.';
      if (!await contract.isRegistrar(wallet.address)) return `Wallet ${wallet.address} is not a registrar of this contract.`;
      if (await provider.getBalance(wallet.address) === 0n) return `Wallet ${wallet.address} has no test ETH.`;
      return null;
    },
  };
}

// The real network connection, or null while the blockchain is not configured.
function createChainFromConfig(config) {
  if (!config.blockchain) return null;
  const { rpcUrl, ...settings } = config.blockchain;
  const provider = new ethers.JsonRpcProvider(rpcUrl, settings.chainId, { staticNetwork: true });
  return createChain({ provider, ...settings });
}

module.exports = { createChain, createChainFromConfig };
