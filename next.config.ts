import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep native/ML packages external for local and self-hosted runs. On
  // serverless hosts the local embedding model is skipped at runtime, so
  // route modules never load the native ONNX runtime.
  serverExternalPackages: ["@huggingface/transformers", "rehydra"],
};

export default nextConfig;
