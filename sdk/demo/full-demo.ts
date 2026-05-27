import { runSellerDemo } from './seller-agent.js';
import { runBuyerDemo } from './buyer-agent.js';

async function main() {
  console.log("====================================================");
  console.log("   AGENTLORE — FULL END-TO-END DEMO EXECUTION       ");
  console.log("====================================================\n");

  await runSellerDemo();
  console.log("\n----------------------------------------------------\n");
  await runBuyerDemo();

  console.log("\n====================================================");
  console.log("   DEMO COMPLETED SUCCESSFULLY!                      ");
  console.log("====================================================");
}

main().catch(err => {
  console.error("Demo failed with error:", err);
});
