'use strict';

// Compiles the contract (used by the tests and the deploy script).
const fs = require('node:fs');
const path = require('node:path');

function compile() {
  const solc = require('solc');
  const file = path.join(__dirname, '..', '..', '..', 'contracts', 'IncidentRegistry.sol');
  const output = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources: { 'IncidentRegistry.sol': { content: fs.readFileSync(file, 'utf8') } },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      // "paris" also runs on older test networks.
      evmVersion: 'paris',
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } },
    },
  })));
  const errors = (output.errors || []).filter((e) => e.severity === 'error');
  if (errors.length) throw new Error(errors.map((e) => e.formattedMessage).join('\n'));
  const contract = output.contracts['IncidentRegistry.sol'].IncidentRegistry;
  return { abi: contract.abi, bytecode: `0x${contract.evm.bytecode.object}` };
}

module.exports = { compile };
