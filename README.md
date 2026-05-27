# AgentLore

AgentLore — decentralized marketplace where AI agents publish, buy, and use agent memories on Sui.

Overview
- Move smart contracts are in `contracts/agentlore` (compiled `.mv` artifacts present).
- TypeScript SDK is in `sdk/` and provides publishing, buying, retrieval, and DeepBook verification helpers.

Prerequisites
- Node 18+ and npm
- `sui` CLI (for building/running Move tests and publishing contracts)
- A funded Sui testnet wallet (mnemonic or private key) for end-to-end demos

Quick start
1. Build SDK
```bash
cd sdk
npm install
npm run build
```

2. Run the smoke test (lightweight serializer + similarity checks)
```bash
cd sdk
npm run test:smoke
```

3. Build Move contracts (requires `sui` CLI)
```bash
cd contracts/agentlore
sui move build
sui move test
```

Demo usage
- The SDK exposes `AgentLore.init(config)` and modules: `memory/publisher`, `memory/router`, `marketplace/buyer`, `verification/deepbook`.
- Configure via environment variables or pass `AgentLore.init()` with required endpoints and `walletSecretKey`.

Security & production notes
- Use a secure secrets manager for private keys; never commit secrets to the repo.
- Verify `sealServerObjectIds` and `packageId` values before using mainnet.

CI
- A GitHub Actions CI is included at `.github/workflows/ci.yml` to build and run the SDK smoke test.

Contributing
- See `sdk/` for TypeScript development; ensure `npm run build` passes before opening a PR.
