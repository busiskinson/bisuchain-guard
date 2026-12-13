# Blockchain: contract, deployment and how it works with the cloud

Contract: [`contracts/IncidentRegistry.sol`](../contracts/IncidentRegistry.sol). Network: **Sepolia** testnet.

## How the two parts work together

1. The API saves the record in Supabase (status: not yet registered).
2. It hashes the stored record with SHA-256 (see ARCHITECTURE.md) and sends
   `registerIncident(referenceId, hash)` from the server wallet. The guard does not wait.
3. The transaction hash is saved, then the block number once it is mined.
4. Verification reloads the record, recalculates the hash, reads the hash from the
   contract and compares. A photo file is also re-hashed.

Only the random reference ID and the hash go on chain.

| Result | Meaning |
|---|---|
| VERIFIED | Stored data matches the registered hash |
| INTEGRITY MISMATCH | Data or photo changed or removed after registration |
| NOT REGISTERED | The contract has no entry for this reference ID |
| VERIFICATION ERROR | The chain or storage could not be read, or blockchain is not set up |

If a transaction fails, the record is kept and an admin can press **Retry registration**.
Records waiting when the API starts are sent automatically.

**Limit:** verification shows the data is unchanged since registration, not that the
incident happened as described. Records saved while the blockchain was off are only
protected from the moment they are registered.

## Deploy, option A: from this project

```powershell
npm --prefix backend run new-wallet
```

Get free Sepolia test ETH for the printed address from a faucet, for example
https://cloud.google.com/application/web3/faucet/ethereum/sepolia, then:

```powershell
npm --prefix backend run deploy-contract
```

```powershell
npm --prefix backend run check
```

The server wallet is also the contract owner here.

## Deploy, option B: Remix IDE

Keeps the owner (your MetaMask account) separate from the server wallet.

1. `npm --prefix backend run new-wallet` and note the **server address**.
2. Open https://remix.ethereum.org, create `IncidentRegistry.sol` and paste the contract.
3. **Solidity Compiler**: version 0.8.28, optimization on (200), EVM version `paris`. Compile.
4. **Deploy & Run**: environment *Injected Provider - MetaMask*, MetaMask on Sepolia.
5. Constructor `registrar` = the server address. Deploy.
6. Copy the contract address into `CONTRACT_ADDRESS` in `backend/.env`.
7. Give the server address test ETH, then `npm --prefix backend run check`.

To try the contract without any wallet, use Remix's built-in *Remix VM* environment.

## Keys

- The server key is only in `backend/.env`. It must be a wallet used for this testnet only.
- If it is exposed, the owner calls `setRegistrar(oldAddress, false)` and
  `setRegistrar(newAddress, true)`.
- Records stay on the contract they were registered on. Deploying a new contract
  means old records report NOT REGISTERED.
