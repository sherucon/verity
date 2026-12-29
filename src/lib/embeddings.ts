import os from "node:os";
import path from "node:path";
import { env, pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";

export const EMBEDDING_MODEL = "Xenova/all-MiniLM-L6-v2";

const BATCH_SIZE = 32;

// Vercel's function filesystem is read-only except for /tmp.
env.cacheDir = process.env.VERCEL
  ? path.join(os.tmpdir(), "verity-transformers")
  : path.join(process.cwd(), ".cache", "transformers");

const globalKey = Symbol.for("__VERITY_EMBEDDINGS__");
const globalWithEmbeddings = globalThis as unknown as {
  [globalKey]?: Promise<FeatureExtractionPipeline>;
};

function getExtractor(): Promise<FeatureExtractionPipeline> {
  if (!globalWithEmbeddings[globalKey]) {
    globalWithEmbeddings[globalKey] = pipeline("feature-extraction", EMBEDDING_MODEL, {
      dtype: "q8",
    }).catch((err) => {
      delete globalWithEmbeddings[globalKey];
      throw err;
    });
  }
  return globalWithEmbeddings[globalKey];
}

export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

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
