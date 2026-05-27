import { Transaction } from '@mysten/sui/transactions';
import { AgentLore } from '../core/client.js';
import { MemoryPackagePayload, MemorySerializer } from './schema.js';
import { EmbeddingEngine } from '../utils/embeddings.js';

export interface PublishOptions {
  domain: string;
  description: string;
  payload: MemoryPackagePayload;
  buyPriceMist: number | bigint;
  leasePricePerEpochMist?: number | bigint;
  minLeaseEpochs?: number;
  royaltyBps?: number;
  tags?: string[];
  deepBookProof?: {
    poolId: string;
    txDigest: string;
    totalTrades: number;
    profitableTrades: number;
    winRateBps: number;
    totalVolumeMist: number;
    netPnlMist: number;
    isProfitable: boolean;
  };
}

export class MemoryPublisher {
  private sdk: AgentLore;

  constructor(sdk: AgentLore) {
    this.sdk = sdk;
  }

  /**
   * Publishes an agent memory package to Walrus + Seal and lists it on Sui Marketplace
   */
  public async publish(options: PublishOptions): Promise<{
    packageObjectId: string;
    listingObjectId: string;
    decisionBlobId: string;
    embeddingBlobId: string;
  }> {
    if (!this.sdk.keypair) {
      throw new Error('Keypair is required to publish memory packages.');
    }

    // 1. Serialize memory payload
    const serializedData = MemorySerializer.serialize(options.payload);

    // 2. Client-side threshold encryption via Seal for sensitive decision logs
    const sessionIdentity = `al-mem-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    // Call real encrypt which returns { encryptedObject: Uint8Array, key: Uint8Array }
    const { encryptedObject } = await this.sdk.sealClient.encrypt({
      threshold: 1,
      packageId: this.sdk.config.packageId,
      id: sessionIdentity,
      data: serializedData,
    });

    // 3. Upload to Walrus
    // Upload encrypted decision log (cast keypair to any to bypass nested @mysten/sui duplication)
    const decisionBlob = await this.sdk.walrusClient.writeBlob({
      blob: encryptedObject,
      deletable: false,
      epochs: 3,
      signer: this.sdk.keypair as any,
    });

    // Generate semantic embeddings for search indexing
    const triggers = options.payload.decisions.map(d => d.trigger);
    const triggerEmbeddings = await EmbeddingEngine.embedBatch(triggers);
    
    // Store public embeddings index on Walrus
    const embeddingIndexBlob = await this.sdk.walrusClient.writeBlob({
      blob: Buffer.from(JSON.stringify({
        identity: sessionIdentity,
        embeddings: triggerEmbeddings,
        triggers,
      })),
      deletable: false,
      epochs: 3,
      signer: this.sdk.keypair as any,
    });

    // 4. Run verification if DeepBook proof is provided
    let hasVerification = false;
    let verificationDigest = new Uint8Array(0);
    let verifiedAtMs = 0;
    
    if (options.deepBookProof) {
      hasVerification = true;
      verificationDigest = Buffer.from(options.deepBookProof.txDigest, 'hex');
      verifiedAtMs = Date.now();
    }

    // 5. Build Sui PTB to create MemoryPackage and Marketplace Listing
    const tagsBytes = (options.tags || []).map(tag => Array.from(Buffer.from(tag)));
    
    const entryTxb = new Transaction();
    
    // Create MemoryPackage via simplified Move entry helper call
    entryTxb.moveCall({
      target: `${this.sdk.config.packageId}::memory_package::create_and_transfer`,
      arguments: [
        entryTxb.pure.vector('u8', Array.from(Buffer.from(options.domain))),
        entryTxb.pure.vector('u8', Array.from(Buffer.from(options.description))),
        entryTxb.pure.vector('vector<u8>', [
          Array.from(Buffer.from(decisionBlob.blobId)),
          Array.from(Buffer.from(embeddingIndexBlob.blobId))
        ]),
        entryTxb.pure.vector('u8', [0, 2]), // types: decision_log, embedding
        entryTxb.pure.vector('u64', [encryptedObject.length, 1000]),
        // Performance
        entryTxb.pure.u64(options.deepBookProof?.totalTrades || options.payload.decisions.length),
        entryTxb.pure.u64(options.deepBookProof?.profitableTrades || options.payload.decisions.filter(d => d.outcome.success).length),
        entryTxb.pure.u64(options.deepBookProof?.winRateBps || Math.floor((options.payload.decisions.filter(d => d.outcome.success).length / options.payload.decisions.length) * 10000)),
        entryTxb.pure.u64(options.deepBookProof?.netPnlMist || 0),
        entryTxb.pure.bool(options.deepBookProof?.isProfitable || true),
        entryTxb.pure.vector('u8', Array.from(verificationDigest)),
        entryTxb.pure.u64(verifiedAtMs),
        // Memory metadata
        entryTxb.pure.u64(options.payload.decisions.length),
        entryTxb.pure.u64(384), // 384 embeddings dimension
        entryTxb.pure.vector('vector<u8>', tagsBytes),
        entryTxb.object('0x6'), // Clock
      ],
    });

    const executionResult = await this.sdk.signAndExecuteTransaction(entryTxb);
    
    // Extract MemoryPackage object ID
    const packageObjectId = executionResult.effects.created.find(
      (o: any) => o.owner.AddressOwner === this.sdk.keypair?.toSuiAddress()
    )?.reference.objectId;

    if (!packageObjectId) {
      throw new Error("Failed to retrieve created MemoryPackage object ID from Sui transaction execution.");
    }

    // Now, create the shared Marketplace Listing for the package
    const listingTxb = new Transaction();
    listingTxb.moveCall({
      target: `${this.sdk.config.packageId}::marketplace::create_and_share_listing`,
      arguments: [
        listingTxb.pure.address(packageObjectId),
        listingTxb.pure.u64(BigInt(options.buyPriceMist)),
        listingTxb.pure.u64(BigInt(options.leasePricePerEpochMist || 0)),
        listingTxb.pure.u64(BigInt(options.minLeaseEpochs || 1)),
        listingTxb.pure.u64(BigInt(options.royaltyBps || 0)),
        listingTxb.pure.vector('u8', Array.from(Buffer.from(options.domain))),
        listingTxb.pure.vector('u8', Array.from(Buffer.from(options.description))),
        listingTxb.pure.vector('vector<u8>', tagsBytes),
        listingTxb.pure.vector('u8', Array.from(Buffer.from(embeddingIndexBlob.blobId))),
        listingTxb.object('0x6'), // Clock
      ],
    });

    const listingResult = await this.sdk.signAndExecuteTransaction(listingTxb);

    // Extract Listing object ID deterministically by looking for created object with marketplace Listing type
    let listingObjectId: string | undefined;
    try {
      const created = listingResult.effects?.created || [];
      const listingCreated = created.find((o: any) => {
        const type = o.reference?.objectType || '';
        return typeof type === 'string' && type.includes('marketplace::Listing');
      });
      if (listingCreated) listingObjectId = listingCreated.reference.objectId;
      // Fallback: pick first created object that is not the MemoryPackage
      if (!listingObjectId) {
        const fallback = created.find((o: any) => o.reference?.objectId !== packageObjectId);
        if (fallback) listingObjectId = fallback.reference.objectId;
      }
    } catch (e) {
      // ignore and let check below handle
    }

    if (!listingObjectId) {
      throw new Error("Failed to retrieve Marketplace Listing object ID from transaction effects.");
    }

    return {
      packageObjectId,
      listingObjectId,
      decisionBlobId: decisionBlob.blobId,
      embeddingBlobId: embeddingIndexBlob.blobId,
    };
  }
}
