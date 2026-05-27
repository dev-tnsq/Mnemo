// Embedding utility using @huggingface/transformers for local, free, premium execution
import { pipeline } from '@huggingface/transformers';

export class EmbeddingEngine {
  private static extractor: any = null;

  /**
   * Initializes or returns the cached transformer pipeline
   */
  private static async getExtractor(): Promise<any> {
    if (!this.extractor) {
      // Use Xenova/all-MiniLM-L6-v2, which is lightweight (384-dimensions) and executes locally inside Node
      this.extractor = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
    }
    return this.extractor;
  }

  /**
   * Generates a 384-dimensional vector embedding for the given text
   */
  public static async embed(text: string): Promise<number[]> {
    const extractor = await this.getExtractor();
    const output = await extractor(text, { pooling: 'mean', normalize: true });
    return Array.from(output.data) as number[];
  }

  /**
   * Batch embeds multiple texts
   */
  public static async embedBatch(texts: string[]): Promise<number[][]> {
    const extractor = await this.getExtractor();
    const outputs = await extractor(texts, { pooling: 'mean', normalize: true });
    
    const embeddings: number[][] = [];
    const dim = 384;
    const flatData = Array.from(outputs.data) as number[];
    
    for (let i = 0; i < texts.length; i++) {
      embeddings.push(flatData.slice(i * dim, (i + 1) * dim));
    }
    
    return embeddings;
  }

  /**
   * Calculates the cosine similarity between two vectors
   */
  public static cosineSimilarity(vecA: number[], vecB: number[]): number {
    let dotProduct = 0.0;
    let normA = 0.0;
    let normB = 0.0;
    
    for (let i = 0; i < vecA.length; i++) {
      dotProduct += vecA[i] * vecB[i];
      normA += vecA[i] * vecA[i];
      normB += vecB[i] * vecB[i];
    }
    
    if (normA === 0 || normB === 0) return 0;
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  }
}
