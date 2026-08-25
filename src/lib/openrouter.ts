import OpenAI from "openai";

const DEFAULT_CHAT_MODEL =
  process.env.OPENROUTER_MODEL || "google/gemma-4-26b-a4b-it:free";
const DEFAULT_EMBEDDING_MODEL =
  process.env.OPENROUTER_EMBEDDING_MODEL || "nvidia/nemotron-3-embed-1b:free";

// List of fallback free & high-reliability models specified by user
const FALLBACK_CHAT_MODELS = [
  "google/gemma-4-26b-a4b-it:free",
  "minimax/minimax-m2.7:free",
  "minimax/minimax-m3:free",
  "thinkingmachines/inkling-small:free",
  "liquid/lfm-2.5-2.6b:free",
];

const FALLBACK_EMBEDDING_MODELS = [
  "nvidia/nemotron-3-embed-1b:free",
  "nvidia/llama-nemotron-embed-vl-1b-v2:free",
  "liquid/lfm-2.5-embedding-350m:free",
];

export function getOpenRouterClient(): OpenAI {
  const apiKey = process.env.OR_API_KEY || process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Missing OPENROUTER_API_KEY (or OR_API_KEY) environment variable. Please set it in your .env.local file."
    );
  }

  return new OpenAI({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: apiKey,
    defaultHeaders: {
      "HTTP-Referer": process.env.OPENROUTER_SITE_URL || "http://localhost:3000",
      "X-Title": process.env.OPENROUTER_SITE_NAME || "Verity Legal Analyzer",
    },
  });
}

function normalizeMessages(
  input: string | OpenAI.Chat.Completions.ChatCompletionMessageParam[],
  systemPrompt?: string
): OpenAI.Chat.Completions.ChatCompletionMessageParam[] {
  if (Array.isArray(input)) {
    if (systemPrompt && !input.some((m) => m.role === "system")) {
      return [{ role: "system", content: systemPrompt }, ...input];
    }
    return input;
  }

  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [];
  if (systemPrompt) {
    messages.push({ role: "system", content: systemPrompt });
  }
  messages.push({ role: "user", content: input });
  return messages;
}

/**
 * Generate a non-streaming chat completion with automatic fallback
 */
export async function generateChatCompletion(
  messagesOrPrompt: string | OpenAI.Chat.Completions.ChatCompletionMessageParam[],
  systemPrompt?: string,
  modelName: string = DEFAULT_CHAT_MODEL
): Promise<string> {
  const client = getOpenRouterClient();
  const messages = normalizeMessages(messagesOrPrompt, systemPrompt);

  const candidateModels = Array.from(
    new Set([modelName, ...FALLBACK_CHAT_MODELS])
  );

  let lastError: unknown = null;

  for (const candidate of candidateModels) {
    try {
      const response = await client.chat.completions.create({
        model: candidate,
        messages: messages,
        temperature: 0.2,
      });

      const content = response.choices[0]?.message?.content;
      if (content) {
        return content;
      }
    } catch (err) {
      lastError = err;
      console.warn(
        `[OpenRouter] Model ${candidate} failed. Trying next fallback model...`,
        (err as Error).message || err
      );
      await new Promise((res) => setTimeout(res, 500));
    }
  }

  throw lastError || new Error("All chat candidate models failed");
}

/**
 * Generate a real-time streaming chat completion with automatic fallback
 */
export async function streamChatCompletion(
  messagesOrPrompt: string | OpenAI.Chat.Completions.ChatCompletionMessageParam[],
  systemPrompt?: string,
  modelName: string = DEFAULT_CHAT_MODEL
): Promise<ReadableStream<Uint8Array>> {
  const client = getOpenRouterClient();
  const messages = normalizeMessages(messagesOrPrompt, systemPrompt);

  const candidateModels = Array.from(
    new Set([modelName, ...FALLBACK_CHAT_MODELS])
  );

  let lastError: unknown = null;

  for (const candidate of candidateModels) {
    try {
      const stream = await client.chat.completions.create({
        model: candidate,
        messages: messages,
        temperature: 0.2,
        stream: true,
      });

      const encoder = new TextEncoder();

      return new ReadableStream({
        async start(controller) {
          try {
            for await (const chunk of stream) {
              const content = chunk.choices[0]?.delta?.content || "";
              if (content) {
                controller.enqueue(encoder.encode(content));
              }
            }
          } catch (streamErr) {
            controller.error(streamErr);
          } finally {
            controller.close();
          }
        },
      });
    } catch (err) {
      lastError = err;
      console.warn(
        `[OpenRouter Stream] Model ${candidate} failed (rate-limited / error). Trying next fallback model...`,
        (err as Error).message || err
      );
      await new Promise((res) => setTimeout(res, 500));
    }
  }

  throw (
    lastError ||
    new Error(
      "OpenRouter rate limit reached across all available fallback models. Please wait a moment and try again."
    )
  );
}

/**
 * Generate embeddings with automatic model fallback and parallel batching
 */
export async function generateEmbeddings(
  texts: string[],
  modelName: string = DEFAULT_EMBEDDING_MODEL
): Promise<number[][]> {
  if (texts.length === 0) return [];

  const client = getOpenRouterClient();

  const candidateModels = Array.from(
    new Set([modelName, ...FALLBACK_EMBEDDING_MODELS])
  );

  const BATCH_SIZE = 32;
  const batches: { batch: string[]; offset: number }[] = [];
  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    batches.push({
      batch: texts.slice(i, i + BATCH_SIZE),
      offset: i,
    });
  }

  let lastError: unknown = null;

  for (const candidate of candidateModels) {
    try {
      const batchResults = await Promise.all(
        batches.map(async ({ batch, offset }) => {
          const response = await client.embeddings.create({
            model: candidate,
            input: batch,
            encoding_format: "float",
          });

          return response.data
            .sort((a, b) => a.index - b.index)
            .map((item, idx) => ({
              globalIndex: offset + idx,
              embedding: item.embedding,
            }));
        })
      );

      const flattened = batchResults
        .flat()
        .sort((a, b) => a.globalIndex - b.globalIndex);

      return flattened.map((item) => item.embedding);
    } catch (err) {
      lastError = err;
      console.warn(
        `[OpenRouter Embeddings] Model ${candidate} failed. Trying next fallback...`,
        (err as Error).message || err
      );
      await new Promise((res) => setTimeout(res, 500));
    }
  }

  throw lastError || new Error("All embedding models failed");
}

export { DEFAULT_CHAT_MODEL, DEFAULT_EMBEDDING_MODEL, FALLBACK_CHAT_MODELS, FALLBACK_EMBEDDING_MODELS };
