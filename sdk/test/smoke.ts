import { MemorySerializer, MemoryPackagePayload } from '../src/memory/schema.js';
import { EmbeddingEngine } from '../src/utils/embeddings.js';

async function run() {
  // Construct a minimal valid payload according to zod schema
  const payload: MemoryPackagePayload = {
    version: '1.0.0',
    domain: 'testing',
    description: 'Smoke test memory payload',
    decisions: [
      {
        id: '11111111-1111-1111-1111-111111111111',
        timestamp: Date.now(),
        trigger: 'price drops below 1.0',
        action: { type: 'trade', details: { side: 'buy', size: 1 } },
        outcome: { success: true, pnlMist: 1000, details: { note: 'sample' } },
        metadata: {},
      },
    ],
    contextTemplate: 'When {{trigger}} => {{action}} => {{outcome}}',
  };

  // Serialize and deserialize
  const serialized = MemorySerializer.serialize(payload);
  const deserialized = MemorySerializer.deserialize(serialized);

  if (deserialized.domain !== payload.domain) {
    throw new Error('Serializer roundtrip mismatch');
  }

  // Test cosine similarity with small vectors using the SDK's utility
  const a = Array.from({ length: 384 }).map((_, i) => Math.sin(i + 1));
  const b = Array.from({ length: 384 }).map((_, i) => Math.cos(i + 1));

  const sim = EmbeddingEngine.cosineSimilarity(a, b);
  console.log('Cosine similarity (sample vectors):', sim.toFixed(6));

  console.log('Smoke test passed');
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
