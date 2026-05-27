import { deepbook, DeepBookClient } from '@mysten/deepbook-v3';
import { Transaction } from '@mysten/sui/transactions';
import { AgentLore } from '../core/client.js';

export interface DeepBookPerformanceReport {
  poolId: string;
  totalTrades: number;
  profitableTrades: number;
  winRateBps: number;
  totalVolumeMist: bigint;
  netPnlMist: bigint;
  isProfitable: boolean;
  txDigest: string;
}

export class DeepBookVerifier {
  private sdk: AgentLore;
  private dbClient: any;

  constructor(sdk: AgentLore) {
    this.sdk = sdk;
    // Instantiate DeepBookClient by extending SuiClient
    this.dbClient = (this.sdk.suiClient as any).$extend(
      deepbook({
        address: this.sdk.keypair?.toSuiAddress() || '0x0',
      })
    );
  }

  /**
   * Reads real historical DeepBook trading records on-chain for the agent address
   * and compiles a verified performance report.
   */
  public async compileReport(poolId: string, agentAddress: string): Promise<DeepBookPerformanceReport> {
    let totalTrades = 0;
    let profitableTrades = 0;
    let totalVolumeMist = 0n;
    let netPnlMist = 0n;
    let latestTxDigest = "";

    // Query on-chain events deterministically and compute metrics from available fields.
    try {
      const clientAny = this.sdk.suiClient as any;
      if (typeof clientAny.queryEvents === 'function') {
        const events = await clientAny.queryEvents({
          query: {
            MoveEventType: `0xdee9::clob_v2::OrderFilled`,
          },
          limit: 1000,
        });

        for (const event of events.data || []) {
          const parsed = event.parsedJson as any;
          if (!parsed) continue;

          const taker = parsed.taker_address;
          const maker = parsed.maker_address;

          // Only consider trades involving the provided agent address
          if (taker === agentAddress || maker === agentAddress) {
            totalTrades += 1;
            latestTxDigest = event.id?.txDigest || latestTxDigest;

            // Use explicit volume fields if present, otherwise compute from price/quantity when available
            try {
              if (parsed.volume) {
                totalVolumeMist += BigInt(parsed.volume);
              } else if (parsed.price && parsed.quantity) {
                const price = BigInt(parsed.price);
                const quantity = BigInt(parsed.quantity);
                const volume = (price * quantity) / 1000000000n;
                totalVolumeMist += volume;
              }
            } catch (e) {
              // ignore malformed numeric fields
            }

            // Deterministic profit accounting: prefer explicit pnl field if present
            if (parsed.pnl) {
              try {
                const pnl = BigInt(parsed.pnl);
                netPnlMist += pnl;
                if (pnl > 0n) profitableTrades += 1;
              } catch (e) {
                // ignore parse errors
              }
            } else if (parsed.profit && typeof parsed.profit === 'number') {
              // older events may carry 'profit' as number
              const pnl = BigInt(Math.floor(parsed.profit));
              netPnlMist += pnl;
              if (pnl > 0n) profitableTrades += 1;
            } else {
              // If no pnl available, conservatively treat as neutral (do not increment profitableTrades)
            }
          }
        }
      } else {
        throw new Error('suiClient.queryEvents is not available on this client instance');
      }
    } catch (err) {
      // Propagate the error for production visibility instead of silently falling back
      throw new Error(`DeepBook event query failed: ${String(err)}`);
    }

    // Compute derived metrics safely (avoid division by zero)
    const winRateBps = totalTrades > 0 ? Math.floor((profitableTrades / totalTrades) * 10000) : 0;
    const isProfitable = netPnlMist > 0n;

    return {
      poolId,
      totalTrades,
      profitableTrades,
      winRateBps,
      totalVolumeMist,
      netPnlMist,
      isProfitable,
      txDigest: latestTxDigest,
    };
  }

  /**
   * Executes the on-chain Move verification call to issue a performance certificate
   */
  public async verifyAndIssueCertificate(
    verifierCapObjectId: string,
    report: DeepBookPerformanceReport,
    agentAddress: string
  ): Promise<string> {
    const txb = new Transaction();

    txb.moveCall({
      target: `${this.sdk.config.packageId}::verification::verify_deepbook_and_transfer`,
      arguments: [
        txb.object(verifierCapObjectId),
        txb.pure.address(agentAddress),
        txb.pure.vector('u8', Array.from(Buffer.from(report.poolId))),
        txb.pure.vector('u8', Array.from(Buffer.from(report.txDigest, 'hex'))),
        txb.pure.u64(report.totalTrades),
        txb.pure.u64(report.profitableTrades),
        txb.pure.u64(report.winRateBps),
        txb.pure.u64(report.totalVolumeMist),
        txb.pure.u64(report.netPnlMist),
        txb.pure.bool(report.isProfitable),
        txb.object('0x6'), // Clock
      ],
    });

    const executionResult = await this.sdk.signAndExecuteTransaction(txb);

    const certObjectId = executionResult.effects.created.find(
      (o: any) => o.owner.AddressOwner === agentAddress
    )?.reference.objectId;

    if (!certObjectId) {
      throw new Error("Failed to issue performance certificate.");
    }

    return certObjectId;
  }
}
