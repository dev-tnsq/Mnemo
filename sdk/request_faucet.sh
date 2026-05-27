#!/bin/bash
recipient="0x7f391edcec8bf83704c8bb37704a8439dd532f8f28afe42b8066ab80fb535309"
echo "Requesting testnet SUI for $recipient..."
for i in {1..5}; do
  response=$(curl -s -X POST https://faucet.testnet.sui.io/v1/gas -H 'Content-Type: application/json' -d "{\"FixedAmountRequest\":{\"recipient\":\"$recipient\"}}")
  echo "Response: $response"
  if [[ $response == *"transfers"* ]]; then
    echo "Success!"
    break
  fi
  sleep 3
done
