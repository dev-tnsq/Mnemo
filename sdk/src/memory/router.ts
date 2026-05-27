import { Transaction } from '@mysten/sui/transactions';
import { SessionKey } from '@mysten/seal';
import { AgentLore } from '../core/client.js';
import { MemorySerializer, DecisionUnit } from './schema.js';
import { EmbeddingEngine } from '../utils/embeddings.js';

export interface RetrieveOptions {
  query: string;
  accessTokenObjectId: string;
  decisionBlobId: string;
  limit?: number;
  minSimilarity?: number;
}

export class MemoryRouter {
  private sdk: AgentLore;

  constructor(sdk: AgentLore) {
    this.sdk = sdk;
  }

  /**
   * Retrieves and decrypts memory decision logs, performs a local semantic similarity search,
   * and builds a highly relevant context template injection.
   */
  public async retrieve(options: RetrieveOptions): Promise<{
    relevantDecisions: DecisionUnit[];
    injectedPromptContext: string;
  }> {
    if (!this.sdk.keypair) {
      throw new Error('Keypair is required to authorize memory decryption.');
    }

    const limit = options.limit || 3;
    const minSimilarity = options.minSimilarity || 0.65;

    // 1. Verify AccessToken is still valid on-chain using the correct object response shape
    const tokenObj = await this.sdk.suiClient.getObject({
      objectId: options.accessTokenObjectId,
      include: { json: true }
    });

    const tokenFields = tokenObj.object.json as any;
    if (!tokenFields) {
      throw new Error(`Invalid AccessToken object ID: ${options.accessTokenObjectId}`);
    }

    // Check lease validity using gRPC getEpoch call
    const epochRes = await this.sdk.suiClient.ledgerService.getEpoch({}).response;
    const currentEpoch = epochRes.epoch?.epoch || 0n;
    
    const isLease = tokenFields.access_type === 1;
    const leaseExpiry = BigInt(tokenFields.lease_expiry_epoch);

    if (isLease && currentEpoch > leaseExpiry) {
      throw new Error(`Memory lease has expired. Access denied.`);
    }

    // 2. Fetch the encrypted memory blob from Walrus
    const aggregatorUrl = `${this.sdk.config.walrusAggregatorUrl}/v1/blobs/${options.decisionBlobId}`;
    const walrusResponse = await fetch(aggregatorUrl);
    if (!walrusResponse.ok) {
      throw new Error(`Failed to fetch decision log blob from Walrus: ${walrusResponse.statusText}`);
    }
    const encryptedData = new Uint8Array(await walrusResponse.arrayBuffer());

    // 3. Build the approval transaction block (PTB) to dry-run for Seal validation
    const approvalTxb = new Transaction();
    approvalTxb.moveCall({
      target: `${this.sdk.config.packageId}::seal_access::seal_approve`,
      arguments: [
        approvalTxb.pure.vector('u8', Array.from(Buffer.from(options.decisionBlobId))),
        approvalTxb.object(options.accessTokenObjectId),
      ],
    });

    // Compile PTB to raw txBytes
    const txBytes = await approvalTxb.build({ client: this.sdk.suiClient as any });

    // 4. Instantiate Seal SessionKey
    const sessionKey = new SessionKey({
      address: this.sdk.keypair.toSuiAddress(),
      packageId: this.sdk.config.packageId,
      ttlMin: 60,
      signer: this.sdk.keypair as any,
    });

    // 5. Request threshold decryption from Seal Key Servers
    const decryptedData = await this.sdk.sealClient.decrypt({
      data: encryptedData,
      sessionKey,
      txBytes,
    });

    // 6. Deserialize memory payload
    const memoryPayload = MemorySerializer.deserialize(decryptedData);

    // 7. Generate embedding for query to do local vector similarity search over the decrypted decisions
    const queryEmbedding = await EmbeddingEngine.embed(options.query);
    const triggers = memoryPayload.decisions.map(d => d.trigger);
    const triggerEmbeddings = await EmbeddingEngine.embedBatch(triggers);

    // Compute similarities
    const scoredDecisions = memoryPayload.decisions.map((decision, index) => {
      const similarity = EmbeddingEngine.cosineSimilarity(queryEmbedding, triggerEmbeddings[index]);
      return { decision, similarity };
    });

    // Filter by minSimilarity and sort by highest similarity
    const topMatches = scoredDecisions
      .filter(item => item.similarity >= minSimilarity)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, limit);

    const relevantDecisions = topMatches.map(item => item.decision);

    // 8. Format into context injection templates
    let injectedPromptContext = "";
    if (relevantDecisions.length > 0) {
      injectedPromptContext = "=== RELEVANT EXPERIENCE RETRIEVED FROM AGENTLORE MARKETPLACE ===\n";
      for (const dec of relevantDecisions) {
        let template = memoryPayload.contextTemplate;
        template = template.replace("{{trigger}}", dec.trigger);
        template = template.replace("{{action}}", JSON.stringify(dec.action.details));
        template = template.replace("{{outcome}}", dec.outcome.success ? `SUCCESS (PnL: ${dec.outcome.pnlMist || 0} MIST)` : "FAILURE");
        
        injectedPromptContext += `- [Experience ID: ${dec.id}]: ${template}\n`;
      }
      injectedPromptContext += "=================================================================\n";
    }

    return {
      relevantDecisions,
      injectedPromptContext,
    };
  }
}
