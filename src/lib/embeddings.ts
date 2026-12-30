import os from "node:os";
import path from "node:path";

export const EMBEDDING_MODEL = "Xenova/all-MiniLM-L6-v2";

const BATCH_SIZE = 32;

type FeatureExtractionPipeline = (
  texts: string[],
  options: { pooling: "mean"; normalize: boolean }
) => Promise<{ tolist(): unknown }>;

const globalKey = Symbol.for("__VERITY_EMBEDDINGS__");
const globalWithEmbeddings = globalThis as unknown as {
  [globalKey]?: Promise<FeatureExtractionPipeline>;
};

function getExtractor(): Promise<FeatureExtractionPipeline> {
  if (!globalWithEmbeddings[globalKey]) {
    globalWithEmbeddings[globalKey] = (async () => {
      // Load transformers lazily so server routes do not require the native
      // ONNX runtime at module startup (important on serverless hosts).
      const { env, pipeline } = await import("@huggingface/transformers");
      env.cacheDir = process.env.VERCEL
        ? path.join(os.tmpdir(), "verity-transformers")
        : path.join(process.cwd(), ".cache", "transformers");
      return (await pipeline("feature-extraction", EMBEDDING_MODEL, {
        dtype: "q8",
      })) as unknown as FeatureExtractionPipeline;
    })().catch((err) => {
      delete globalWithEmbeddings[globalKey];
      throw err;
    });
  }
  return globalWithEmbeddings[globalKey];
}

export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  // Serverless functions do not share the in-memory vector store across
  // routes, so skip the local model download there and use lexical retrieval.
  if (process.env.VERCEL) return [];

  const extractor = await getExtractor();
  const embeddings: number[][] = [];

  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const output = await extractor(texts.slice(i, i + BATCH_SIZE), {
      pooling: "mean",
      normalize: true,
    });
    embeddings.push(...(output.tolist() as number[][]));
  }

  return embeddings;
}
