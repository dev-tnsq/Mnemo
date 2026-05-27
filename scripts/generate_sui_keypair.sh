#!/usr/bin/env bash
set -euo pipefail

echo "This script generates a Sui keypair and prints the recovery phrase and address."

if ! command -v sui >/dev/null 2>&1; then
  echo "sui CLI not found. Run scripts/install_sui.sh first." >&2
  exit 1
fi

# Create a new keypair (ed25519) and save to default keystore
echo "Generating new keypair..."
sui keytool new --mnemonic-file ./sui_mnemonic.txt

if [ -f ./sui_mnemonic.txt ]; then
  echo "Mnemonic written to ./sui_mnemonic.txt"
  echo "To get the address, run: sui keytool derive --mnemonic-file ./sui_mnemonic.txt"
fi

echo "To fund the address on testnet, use the Sui faucet (example):"
echo "curl -X POST https://faucet.testnet.sui.io/gas -d '{\"FixedAmountRequest\":{\"amount\":1000000000}}'"
