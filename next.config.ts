import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@huggingface/transformers", "rehydra"],
  // onnxruntime-node loads its shared library dynamically, so Vercel's file
  // tracing misses libonnxruntime.so.1 unless it is included explicitly.
  outputFileTracingIncludes: {
    "/api/extract-text": [
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/**/*",
    ],
    "/api/ask": [
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/**/*",
    ],
  },
};

export default nextConfig;
