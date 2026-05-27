# Install Sui CLI (macOS)

This document shows two common methods to install the Sui CLI: Homebrew (recommended on macOS) and building from source via Cargo.

## 1) Homebrew (recommended)

```bash
# Add Mysten tap (if available) or install latest `sui` binary
brew tap mystenlabs/tools || true
brew install sui
```

If `mystenlabs/tools` does not expose a `sui` formula, install the prebuilt binary or build from source.

## 2) Install via Cargo (Rust)

Prerequisite: Rust toolchain installed (https://rustup.rs)

```bash
cargo install --git https://github.com/MystenLabs/sui --branch main sui-cli
```

## 3) Verify installation

```bash
sui --version
sui client --help
```

## 4) Notes
- If you are on Linux or Windows, follow platform-specific instructions from the Sui docs: https://docs.sui.io
- Homebrew may lag behind releases; building from source ensures latest features.
