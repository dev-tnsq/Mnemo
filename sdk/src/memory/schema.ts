import { z } from 'zod';
import { pack, unpack } from 'msgpackr';

// ============ Zod Schemas for Memory Formats ============

export const DecisionUnitSchema = z.object({
  id: z.string().uuid(),
  timestamp: z.number(),
  // Semantic trigger description (e.g. "SUI price drops below 1.50 with high volume")
  trigger: z.string(),
  // Structured action taken
  action: z.object({
    type: z.string(),
    details: z.record(z.any()),
  }),
  // Structured outcome achieved
  outcome: z.object({
    success: z.boolean(),
    pnlMist: z.number().optional(), // MIST reward if applicable
    details: z.record(z.any()),
  }),
  // Metadata for search filtering
  metadata: z.record(z.string()).default({}),
});

export type DecisionUnit = z.infer<typeof DecisionUnitSchema>;

export const MemoryPackagePayloadSchema = z.object({
  version: z.string(),
  domain: z.string(),
  description: z.string(),
  decisions: z.array(DecisionUnitSchema),
  strategyRules: z.array(z.string()).optional(),
  contextTemplate: z.string().default("Given the trigger: {{trigger}}, the recommended action is {{action}} because it previously resulted in {{outcome}}."),
});

export type MemoryPackagePayload = z.infer<typeof MemoryPackagePayloadSchema>;

export class MemorySerializer {
  /**
   * Serializes memory payload to compact MessagePack binary format for Walrus storage
   */
  public static serialize(payload: MemoryPackagePayload): Uint8Array {
    // Validate first before serialization
    const validated = MemoryPackagePayloadSchema.parse(payload);
    return pack(validated);
  }

  /**
   * Deserializes memory payload from MessagePack binary format
   */
  public static deserialize(data: Uint8Array): MemoryPackagePayload {
    const raw = unpack(data);
    return MemoryPackagePayloadSchema.parse(raw);
  }
}
