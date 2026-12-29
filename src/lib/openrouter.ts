import OpenAI from "openai";
import type { PrivacyContext } from "@/lib/privacy";

const DEFAULT_CHAT_MODEL = "openrouter/free";

// OpenRouter's free router can queue requests for a long time; bound both the
// initial response and streaming stalls so requests fail with a retryable error
// instead of spinning forever.
const configuredTimeout = Number(process.env.VERITY_LLM_TIMEOUT_MS);
export const LLM_TIMEOUT_MS =
  Number.isFinite(configuredTimeout) && configuredTimeout > 0
    ? configuredTimeout
    : 60_000;
const STREAM_IDLE_TIMEOUT_MS = Math.min(LLM_TIMEOUT_MS, 35_000);

export class LlmTimeoutError extends Error {
  constructor(message = "The AI service took too long to respond.") {
    super(message);
    this.name = "LlmTimeoutError";
  }
}

export function getOpenRouterClient(): OpenAI {
  const apiKey = process.env.OR_API_KEY || process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Missing OPENROUTER_API_KEY (or OR_API_KEY) environment variable. Please set it in your .env.local file."
    );
  }

  return new OpenAI({
    baseURL: process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1",
    apiKey: apiKey,
    timeout: LLM_TIMEOUT_MS,
    maxRetries: 0,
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

function assertPrivacyContext(privacyContext: PrivacyContext | undefined): PrivacyContext {
  if (
    !privacyContext ||
    typeof privacyContext.redact !== "function" ||
    typeof privacyContext.rehydrate !== "function" ||
    typeof privacyContext.createStreamRehydrator !== "function"
  ) {
    throw new Error(
      "Privacy gate error: a privacy context is required for every LLM request."
    );
  }
  return privacyContext;
}

function redactMessages(
  messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[],
  privacyContext: PrivacyContext
): OpenAI.Chat.Completions.ChatCompletionMessageParam[] {
  return messages.map((message) => {
    const content = message.content;
    if (typeof content === "string") {
      return {
        ...message,
        content: privacyContext.redact(content),
      } as OpenAI.Chat.Completions.ChatCompletionMessageParam;
    }
    if (content === null || content === undefined) {
      return message;
    }
    throw new Error(
      "Privacy gate error: unsupported non-text message content cannot be safely redacted."
    );
  });
}

/**
 * Generate a non-streaming chat completion through the privacy gate.
 * All outgoing messages are redacted and the response is rehydrated.
 */
export async function generateChatCompletion(
  messagesOrPrompt: string | OpenAI.Chat.Completions.ChatCompletionMessageParam[],
  systemPrompt: string | undefined,
  privacyContext: PrivacyContext,
  modelName: string = DEFAULT_CHAT_MODEL
): Promise<string> {
  const privacy = assertPrivacyContext(privacyContext);
  const client = getOpenRouterClient();
  const messages = redactMessages(
    normalizeMessages(messagesOrPrompt, systemPrompt),
    privacy
  );

  const response = await client.chat.completions.create({
    model: modelName,
    messages: messages,
    temperature: 0.2,
  });

  const content = response.choices[0]?.message?.content;
  if (!content) {
    throw new Error("OpenRouter returned an empty response");
  }
  return privacy.rehydrate(content);
}

/**
 * Generate a real-time streaming chat completion through the privacy gate.
 * Outgoing messages are redacted before egress and streamed chunks are
 * rehydrated across chunk boundaries before reaching the client.
 */
export async function streamChatCompletion(
  messagesOrPrompt: string | OpenAI.Chat.Completions.ChatCompletionMessageParam[],
  systemPrompt: string | undefined,
  privacyContext: PrivacyContext,
  modelName: string = DEFAULT_CHAT_MODEL,
  externalSignal?: AbortSignal
): Promise<ReadableStream<Uint8Array>> {
  const privacy = assertPrivacyContext(privacyContext);
  const client = getOpenRouterClient();
  const messages = redactMessages(
    normalizeMessages(messagesOrPrompt, systemPrompt),
    privacy
  );

  const controller = new AbortController();
  let timedOut = false;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  const armTimeout = (timeoutMs: number) => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
  };
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      throw new Error("Request cancelled.");
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }
  const cleanup = () => {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    externalSignal?.removeEventListener("abort", onExternalAbort);
  };

  armTimeout(LLM_TIMEOUT_MS);

  let stream: AsyncIterable<OpenAI.Chat.Completions.ChatCompletionChunk>;
  try {
    stream = await client.chat.completions.create(
      {
        model: modelName,
        messages: messages,
        temperature: 0.2,
        stream: true,
      },
      { signal: controller.signal }
    );
  } catch (error) {
    cleanup();
    if (timedOut) {
      throw new LlmTimeoutError();
    }
    throw error;
  }

  // The provider responded with headers; now guard against a stalled body.
  armTimeout(STREAM_IDLE_TIMEOUT_MS);

  const encoder = new TextEncoder();
  const rehydrator = privacy.createStreamRehydrator();

  return new ReadableStream({
    async start(streamController) {
      try {
        for await (const chunk of stream) {
          armTimeout(STREAM_IDLE_TIMEOUT_MS);
          const streamError = (
            chunk as { error?: { message?: string } }
          ).error;
          if (streamError) {
            throw new Error(
              streamError.message || "The AI service returned an error."
            );
          }
          const content = chunk.choices?.[0]?.delta?.content ?? "";
          if (content) {
            const safe = rehydrator.push(content);
            if (safe) streamController.enqueue(encoder.encode(safe));
          }
        }
        const tail = rehydrator.flush();
        if (tail) streamController.enqueue(encoder.encode(tail));
        streamController.close();
      } catch (streamErr) {
        streamController.error(
          timedOut
            ? new LlmTimeoutError("The AI response stalled before finishing.")
            : streamErr
        );
      } finally {
        cleanup();
      }
    },
    cancel() {
      controller.abort();
      cleanup();
    },
  });
}

export { DEFAULT_CHAT_MODEL };
