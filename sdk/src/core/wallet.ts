import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { toB64 } from '@mysten/sui/dist/utils/base64';

/**
 * Wallet / keypair helpers for AgentLore SDK
 */
export class WalletUtils {
  /**
   * Derive an Ed25519 keypair from a mnemonic (12/24-word) phrase.
   * Uses the Ed25519Keypair.deriveKeypair helper exposed by @mysten/sui.
   */
  public static deriveFromMnemonic(mnemonic: string): Ed25519Keypair {
    return Ed25519Keypair.deriveKeypair(mnemonic);
  }

  /**
   * Create an Ed25519 keypair from a raw hex secret (32 or 64 bytes depending on format).
   */
  public static fromSecretKeyHex(hex: string): Ed25519Keypair {
    const clean = hex.replace(/^0x/, '');
    const bytes = Buffer.from(clean, 'hex');
    return Ed25519Keypair.fromSecretKey(bytes);
  }

  /**
   * Returns a Sui address string for a given keypair.
   */
  public static addressOf(keypair: Ed25519Keypair): string {
    return keypair.toSuiAddress();
  }

  /**
   * Export a compact base64 representation of the private key for secure storage.
   */
  public static exportPrivateKeyBase64(keypair: Ed25519Keypair): string {
    // The underlying keypair exposes a secret key buffer via toBytes()
    // Convert to base64 for safe copy/paste storage (not encrypted)
    const sk = (keypair as any).toBytes?.() as Uint8Array | undefined;
    if (!sk) throw new Error('Unsupported keypair: cannot export secret bytes');
    return Buffer.from(sk).toString('base64');
  }
}

export default WalletUtils;
