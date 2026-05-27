import { Transaction } from '@mysten/sui/transactions';
import { AgentLore } from '../core/client.js';
import { EmbeddingEngine } from '../utils/embeddings.js';

export interface SearchResult {
  listingId: string;
  packageId: string;
  domain: string;
  description: string;
  similarity: number;
  bestMatchingTrigger: string;
  buyPriceMist: bigint;
  leasePricePerEpochMist: bigint;
  tags: string[];
}

export class MemoryBuyer {
  private sdk: AgentLore;

  constructor(sdk: AgentLore) {
    this.sdk = sdk;
  }

  /**
   * Semantically searches the decentralized marketplace by reading index blobs from Walrus
   */
  public async search(query: string, maxResults = 5): Promise<SearchResult[]> {
    // 1. Generate local embedding for search query
    const queryEmbedding = await EmbeddingEngine.embed(query);

    // 2. Fetch active listings from the Sui marketplace using the correct listOwnedObjects options
    const listingsResponse = await this.sdk.suiClient.listOwnedObjects({
      owner: this.sdk.config.marketplaceId,
      include: { json: true }
    });

    const results: SearchResult[] = [];
    const objects = listingsResponse.objects || [];

    for (const obj of objects) {
      const fields = obj.json as any;
      if (!fields) continue;

      const embeddingBlobId = Buffer.from(fields.embedding_blob_id).toString();
      const listingId = fields.id.id;
      const packageId = fields.memory_package_id;
      const domain = Buffer.from(fields.domain).toString();
      const description = Buffer.from(fields.description).toString();
      const buyPrice = BigInt(fields.buy_price);
      const leasePrice = BigInt(fields.lease_price_per_epoch);
      const tags = (fields.tags || []).map((t: any) => Buffer.from(t).toString());

      try {
        // Fetch public embedding index blob from Walrus using HTTP Aggregator URL
        const aggregatorUrl = `${this.sdk.config.walrusAggregatorUrl}/v1/blobs/${embeddingBlobId}`;
        const response = await fetch(aggregatorUrl);
        if (!response.ok) continue;

        const indexData = (await response.json()) as { embeddings: number[][]; triggers: string[] };
        const triggerEmbeddings: number[][] = indexData.embeddings;
        const triggers: string[] = indexData.triggers;

        // Find the best matching trigger using local cosine similarity
        let maxSimilarity = -1;
        let bestMatchingTrigger = "";

        for (let i = 0; i < triggerEmbeddings.length; i++) {
          const similarity = EmbeddingEngine.cosineSimilarity(queryEmbedding, triggerEmbeddings[i]);
          if (similarity > maxSimilarity) {
            maxSimilarity = similarity;
            bestMatchingTrigger = triggers[i];
          }
        }

        results.push({
          listingId,
          packageId,
          domain,
          description,
          similarity: maxSimilarity,
          bestMatchingTrigger,
          buyPriceMist: buyPrice,
          leasePricePerEpochMist: leasePrice,
          tags,
        });
      } catch (err) {
        // Silently skip if index blob fails to fetch or parse
        console.warn(`Failed to fetch embedding index for listing ${listingId}:`, err);
      }
    }

    // Sort by highest cosine similarity
    return results.sort((a, b) => b.similarity - a.similarity).slice(0, maxResults);
  }

  /**
   * Buys permanent access to a MemoryPackage listing on-chain
   */
  public async buy(listingObjectId: string, priceMist: bigint): Promise<string> {
    const txb = new Transaction();
    
    // Split coin for exact price payment
    const [feeCoin] = txb.splitCoins(txb.gas, [txb.pure.u64(priceMist)]);

    // Call marketplace::buy_and_transfer
    txb.moveCall({
      target: `${this.sdk.config.packageId}::marketplace::buy_and_transfer`,
      arguments: [
        txb.object(listingObjectId),
        feeCoin,
        txb.object('0x6'), // Clock
      ],
    });

    const executionResult = await this.sdk.signAndExecuteTransaction(txb);

    // Extract AccessToken object ID
    const accessTokenId = executionResult.effects.created.find(
      (o: any) => o.owner.AddressOwner === this.sdk.keypair?.toSuiAddress()
    )?.reference.objectId;

    if (!accessTokenId) {
      throw new Error("Failed to purchase memory: AccessToken not created in transaction execution.");
    }

    return accessTokenId;
  }

  /**
   * Leases access to a MemoryPackage for a specified number of epochs
   */
  public async lease(listingObjectId: string, pricePerEpochMist: bigint, numEpochs: number): Promise<string> {
    const txb = new Transaction();
    const totalPrice = pricePerEpochMist * BigInt(numEpochs);
    
    // Split coin for exact price payment
    const [feeCoin] = txb.splitCoins(txb.gas, [txb.pure.u64(totalPrice)]);

    // Call marketplace::lease_and_transfer
    txb.moveCall({
      target: `${this.sdk.config.packageId}::marketplace::lease_and_transfer`,
      arguments: [
        txb.object(listingObjectId),
        feeCoin,
        txb.pure.u64(BigInt(numEpochs)),
        txb.object('0x6'), // Clock
      ],
    });

    const executionResult = await this.sdk.signAndExecuteTransaction(txb);

    // Extract AccessToken object ID
    const accessTokenId = executionResult.effects.created.find(
      (o: any) => o.owner.AddressOwner === this.sdk.keypair?.toSuiAddress()
    )?.reference.objectId;

    if (!accessTokenId) {
      throw new Error("Failed to lease memory: AccessToken not created in transaction execution.");
    }

    return accessTokenId;
  }
}
