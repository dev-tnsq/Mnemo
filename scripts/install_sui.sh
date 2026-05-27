#!/usr/bin/env bash
set -euo pipefail

echo "Installing Sui CLI (attempt Homebrew first)..."

if command -v brew >/dev/null 2>&1; then
  echo "Homebrew detected, attempting to install 'sui' via brew..."
  brew tap mystenlabs/tools || true
  brew install sui || true
fi

if command -v sui >/dev/null 2>&1; then
  echo "sui CLI installed:" $(sui --version)
  exit 0
fi

if command -v cargo >/dev/null 2>&1; then
  echo "Falling back to building from source with cargo..."
  cargo install --git https://github.com/MystenLabs/sui --branch main sui-cli
fi

if command -v sui >/dev/null 2>&1; then
  echo "sui CLI installed:" $(sui --version)
else
  echo "Failed to install sui CLI. See docs/INSTALL_SUI.md for instructions." >&2
  exit 1
fi
