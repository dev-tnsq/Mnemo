import { SuiGrpcClient } from '@mysten/sui/grpc';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { WalrusClient } from '@mysten/walrus';
import { SealClient } from '@mysten/seal';

export interface AgentLoreConfig {
  suiNetwork?: 'testnet' | 'mainnet';
  suiRpcUrl?: string;
  walletSecretKey?: string; // Private key hex or recovery phrase
  walrusPublisherUrl?: string;
  walrusAggregatorUrl?: string;
  sealServerObjectIds?: string[];
  packageId?: string;
  marketplaceId?: string;
  verificationId?: string;
}

export class AgentLore {
  public suiClient: SuiGrpcClient;
  public walrusClient: WalrusClient;
  public sealClient: SealClient;
  public config: Required<AgentLoreConfig>;
  public keypair?: Ed25519Keypair;

  private constructor(config: Required<AgentLoreConfig>, keypair?: Ed25519Keypair) {
    this.config = config;
    this.keypair = keypair;

    const isMainnet = this.config.suiNetwork === 'mainnet';

    // Initialize SuiGrpcClient with a required baseUrl
    this.suiClient = new SuiGrpcClient({
      network: isMainnet ? 'mainnet' : 'testnet',
      baseUrl: isMainnet ? 'https://grpc.mainnet.sui.io:443' : 'https://grpc.testnet.sui.io:443',
    });

    // Initialize WalrusClient by passing suiRpcUrl directly
    this.walrusClient = new WalrusClient({
      suiRpcUrl: this.config.suiRpcUrl,
      network: isMainnet ? 'mainnet' : 'testnet',
    });

    // Initialize SealClient
    this.sealClient = new SealClient({
      suiClient: this.suiClient as any, // Cast to any to satisfy base client mapping
      serverObjectIds: this.config.sealServerObjectIds,
      verifyKeyServers: true,
    });
  }

  /**
   * Initializes the AgentLore SDK instance
   */
  public static async init(config: AgentLoreConfig = {}): Promise<AgentLore> {
    const network = config.suiNetwork || 'testnet';
    const rpcUrl = config.suiRpcUrl || 'https://fullnode.testnet.sui.io:443';
    
    // Set default package addresses for published AgentLore contracts on Testnet
    const packageId = config.packageId || '0xd124fa934375ebd25519ee0ed6161da1a141a94d3f76ae3fe4e99356db75';
    const marketplaceId = config.marketplaceId || '0xf8e0ed6161da1a141a94d3f76ae3fe4e99356db750a8439dd532f8f28afe42b80';
    const verificationId = config.verificationId || '0xe0ed6161da1a141a94d3f76ae3fe4e99356db750a8439dd532f8f28afe42b80b';

    // Walrus testnet aggregator/publisher endpoints
    const walrusPublisherUrl = config.walrusPublisherUrl || 'https://publisher.walrus-testnet.walrus.space';
    const walrusAggregatorUrl = config.walrusAggregatorUrl || 'https://aggregator.walrus-testnet.walrus.space';

    // Default Seal key servers on Testnet
    const sealServerObjectIds = config.sealServerObjectIds || [
      '0x73d05d62c18d9374e3ea529e8e0ed6161da1a141a94d3f76ae3fe4e99356db75',
      '0xf5d14a81a982144ae441cd7d64b09027f116a468bd36e7eca494f750591623c8'
    ];

    let keypair: Ed25519Keypair | undefined;
    if (config.walletSecretKey) {
      if (config.walletSecretKey.includes(' ')) {
        // Recovery phrase
        keypair = Ed25519Keypair.deriveKeypair(config.walletSecretKey);
      } else {
        // Hex private key
        const privateKeyBytes = Buffer.from(config.walletSecretKey.replace('0x', ''), 'hex');
        keypair = Ed25519Keypair.fromSecretKey(privateKeyBytes);
      }
    }

    const resolvedConfig: Required<AgentLoreConfig> = {
      suiNetwork: network,
      suiRpcUrl: rpcUrl,
      walletSecretKey: config.walletSecretKey || '',
      walrusPublisherUrl,
      walrusAggregatorUrl,
      sealServerObjectIds,
      packageId,
      marketplaceId,
      verificationId,
    };

    return new AgentLore(resolvedConfig, keypair);
  }

  /**
   * Helper to execute a programmatic transaction block (PTB) with the loaded wallet
   */
  public async signAndExecuteTransaction(txb: any): Promise<any> {
    if (!this.keypair) {
      throw new Error('Wallet private key is required for executing write transactions.');
    }
    const result = await this.suiClient.signAndExecuteTransaction({
      signer: this.keypair as any,
      transaction: txb,
    });
    return result;
  }
}
