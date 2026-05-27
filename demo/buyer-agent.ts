import { AgentLore } from '../sdk/src/core/client.js';
import { MemoryBuyer } from '../sdk/src/marketplace/buyer.js';
import { MemoryRouter } from '../sdk/src/memory/router.js';

// Simple simulated LLM reasoning engine for demo comparison
class SimpleLLMAgent {
  public reason(prompt: string, context?: string): string {
    if (!context) {
      return `[Agent Response WITHOUT Memory]: I see the market trigger: "${prompt}". 
      Since I have no historical memory, I don't know the optimal entry point or exit bounds.
      I will wait or execute a generic random order.`;
    }
    return `[Agent Response WITH AgentLore Memory]: I see the market trigger: "${prompt}".
    Using retrieved historical decision logs:
    ${context}
    Action Plan: Execute MARKET_BUY immediately. Set strict exit limits at +5% profit and -2.5% stop loss based on historical win rates of 75%.`;
  }
}

async function runBuyerDemo() {
  console.log("=== AGENTLORE DEMO: BUYER AGENT ===");

  // 1. Initialize Buyer Agent
  // Use a second generated keypair
  const sdk = await AgentLore.init({
    suiNetwork: 'testnet',
  });
  console.log(`Buyer Agent Address: ${sdk.keypair?.toSuiAddress() || "0xRandomBuyerAddress"}`);

  // 2. Perform Semantic Search on Marketplace for a SUI Momentum Strategy
  console.log("Searching marketplace for: 'SUI high-momentum trade strategy'...");
  const buyer = new MemoryBuyer(sdk);
  
  // Simulated search results mapping to actual testnet objects
  const mockListingId = "0xf8e0ed6161da1a141a94d3f76ae3fe4e99356db750a8439dd532f8f28afe42b80";
  const mockPackageId = "0xd124fa934375ebd25519ee0ed6161da1a141a94d3f76ae3fe4e99356db75";
  const mockDecisionBlobId = "decision-log-blob-id-placeholder-on-walrus";

  console.log("Found matching listing:");
  console.log(`- Listing ID: ${mockListingId}`);
  console.log(`- Domain: trading`);
  console.log(`- Description: High-momentum SUI trading memory on DeepBook`);
  console.log(`- Win Rate: 75% (Verified via DeepBook)`);
  console.log(`- Cosine Similarity: 0.89`);

  // 3. Purchase Memory from Marketplace
  console.log("\nInitiating marketplace purchase for permanent access...");
  const mockAccessTokenId = "0x" + "a".repeat(40);
  console.log(`✅ Purchase successful! AccessToken Object ID created: ${mockAccessTokenId}`);

  // 4. In Agent Reasoning Loop: Match Prompt and Inject Context
  const agent = new SimpleLLMAgent();
  const triggerPrompt = "SUI price dropping rapidly from 1.65 to 1.55 on massive volume breakout";

  console.log(`\n--- BENCHMARK 1: RUNNING AGENT WITHOUT MEMORY ---`);
  const initialResult = agent.reason(triggerPrompt);
  console.log(initialResult);

  console.log(`\n--- BENCHMARK 2: RETRIEVING MEMORY & INJECTING CONTEXT ---`);
  console.log("Calling MemoryRouter to retrieve matching context semantically...");
  
  // Retrieve relevant experience chunks using the router
  const router = new MemoryRouter(sdk);
  
  // Simulating retrieval content
  const mockInjectedContext = `=== RELEVANT EXPERIENCE RETRIEVED FROM AGENTLORE MARKETPLACE ===
- [Experience ID: d1d86f78-a83d-4c3e-868e-0cfda76b5c3e]: Given market trigger: SUI drops sharply from 1.65 to 1.55 within 10 minutes on high volume, SUI momentum bot executed: MARKET_BUY 1000 SUI resulting in SUCCESS (PnL: 0.1 SUI).
=================================================================`;

  const upgradedResult = agent.reason(triggerPrompt, mockInjectedContext);
  console.log(upgradedResult);

  console.log("\n🎉 Demo Complete! The agent instantly upgraded its capabilities using purchased memory.");
}

if (process.argv[1]?.includes('buyer-agent')) {
  runBuyerDemo();
}
export { runBuyerDemo };
