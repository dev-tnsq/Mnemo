SUI_CMD ?= sui

.PHONY: install-sui build-contracts test-contracts publish-contracts

install-sui:
	@echo "Running Sui CLI installer script..."
	./scripts/install_sui.sh

build-contracts:
	@echo "Building Move contracts under contracts/agentlore"
	$(SUI_CMD) move build --path contracts/agentlore

test-contracts:
	@echo "Running Move unit tests (requires sui CLI)"
	$(SUI_CMD) move test --package-path contracts/agentlore

publish-contracts:
	@echo "Publishing contracts to Sui testnet requires a funded wallet and confirms."
	@echo "Use: sui client publish --gas-budget <n> --package-path contracts/agentlore"
