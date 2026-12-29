import {
  friendlyErrorFromException,
  friendlyErrorFromResponse,
} from "./errors";
import {
  ChatHistoryMessage,
  ChatMessageRecord,
  PrivacySettings,
  SearchResult,
} from "./types";

export interface AskTaskState {
  messages: ChatMessageRecord[];
  isLoading: boolean;
  streamingMessageId: string | null;
}

export interface StartAskInput {
  sessionId: string;
  question: string;
  baseMessages: ChatMessageRecord[];
  appendUserMessage: boolean;
  replaceMessageId?: string;
  historyOverride?: ChatHistoryMessage[];
  documentId: string;
  documentText: string;
  privacy?: PrivacySettings;
  persistMessages: (
    sessionId: string,
    messages: ChatMessageRecord[]
  ) => Promise<void> | void;
  onDraftRestore?: (question: string) => void;
  onLiveMessage?: (message: string) => void;
}

const taskStates = new Map<string, AskTaskState>();
const taskControllers = new Map<string, AbortController>();
const listeners = new Map<string, Set<(state: AskTaskState) => void>>();
const cancelledControllers = new WeakSet<AbortController>();

export function getAskTask(sessionId: string): AskTaskState | null {
  return taskStates.get(sessionId) ?? null;
}

export function subscribeAskTask(
  sessionId: string,
  listener: (state: AskTaskState) => void
): () => void {
  let set = listeners.get(sessionId);
  if (!set) {
    set = new Set();
    listeners.set(sessionId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) listeners.delete(sessionId);
  };
}

function notify(sessionId: string, state: AskTaskState) {
  const set = listeners.get(sessionId);
  if (!set) return;
  for (const listener of set) {
    try {
      listener(state);
    } catch (error) {
      console.warn("Ask task listener failed:", error);
    }
  }
}

export function stopAsk(sessionId: string) {
  taskControllers.get(sessionId)?.abort();
}

export function cancelAskTask(sessionId: string) {
  const controller = taskControllers.get(sessionId);
  taskControllers.delete(sessionId);
  if (controller) {
    cancelledControllers.add(controller);
    controller.abort();
  }
  taskStates.delete(sessionId);
  const set = listeners.get(sessionId);
  set?.clear();
  listeners.delete(sessionId);
}

export function cancelAllAskTasks() {
  for (const sessionId of Array.from(taskControllers.keys())) {
    cancelAskTask(sessionId);
  }
}

function buildHistory(messages: ChatMessageRecord[]): ChatHistoryMessage[] {
  return messages
    .filter(
      (message) =>
        message.id !== "doc-summary" &&
        message.id !== "welcome" &&
        !message.isError &&
        message.text.trim().length > 0
    )
    .map((message) => ({
      role: message.isUser ? ("user" as const) : ("assistant" as const),
      content: message.text,
    }));
}

export function startAsk(input: StartAskInput): AskTaskState {
  const {
    sessionId,
    question,
    baseMessages,
    appendUserMessage,
    replaceMessageId,
    documentId,
    documentText,
    privacy,
    persistMessages,
  } = input;

  taskControllers.get(sessionId)?.abort();
  const controller = new AbortController();
  taskControllers.set(sessionId, controller);

  const history = input.historyOverride ?? buildHistory(baseMessages);
  let messages = baseMessages.filter(
    (message) =>
      message.id !== replaceMessageId &&
      message.id !== "doc-summary" &&
      message.id !== "welcome"
  );
  if (appendUserMessage) {
    const stamp = Date.now();
    messages = [
      ...messages,
      {
        id: `${stamp}`,
        text: question,
        isUser: true,
        timestamp: stamp,
      },
    ];
  }

  let persistTimer: ReturnType<typeof setTimeout> | null = null;
  let lastPersistAt = 0;
  let latestPersistedMessages = messages;

  const persistNow = async (nextMessages: ChatMessageRecord[]) => {
    try {
      await persistMessages(sessionId, nextMessages);
    } catch (error) {
      console.warn("Unable to save background chat update:", error);
    }
  };

  const schedulePersist = (nextMessages: ChatMessageRecord[]) => {
    latestPersistedMessages = nextMessages;
    if (persistTimer !== null) return;
    const elapsed = Date.now() - lastPersistAt;
    const wait = elapsed >= 500 ? 0 : 500 - elapsed;
    persistTimer = setTimeout(() => {
      persistTimer = null;
      lastPersistAt = Date.now();
      void persistNow(latestPersistedMessages);
    }, wait);
  };

  const update = (
    next: AskTaskState,
    persistMode: "immediate" | "throttle" | "none" = "throttle"
  ) => {
    taskStates.set(sessionId, next);
    notify(sessionId, next);
    if (persistMode === "immediate") {
      if (persistTimer !== null) {
        clearTimeout(persistTimer);
        persistTimer = null;
      }
      lastPersistAt = Date.now();
      void persistNow(next.messages);
    } else if (persistMode === "throttle") {
      schedulePersist(next.messages);
    }
  };

  let state: AskTaskState = {
    messages,
    isLoading: true,
    streamingMessageId: null,
  };
  update(state, "immediate");
  input.onLiveMessage?.("Searching the document for an answer.");

  const finish = async (next: AskTaskState) => {
    if (persistTimer !== null) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    if (cancelledControllers.has(controller)) {
      if (taskControllers.get(sessionId) === controller) {
        taskControllers.delete(sessionId);
      }
      return;
    }
    taskStates.set(sessionId, next);
    notify(sessionId, next);
    await persistNow(next.messages);
    if (taskStates.get(sessionId) === next) {
      taskStates.delete(sessionId);
    }
    if (taskControllers.get(sessionId) === controller) {
      taskControllers.delete(sessionId);
    }
  };

  void (async () => {
    let accumulatedText = "";
    let activeAiMessageId: string | null = null;
    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          documentId,
          documentText,
          question,
          history,
          privacy,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(
          friendlyErrorFromResponse(response.status, errorData.error, "ask")
        );
      }

      const sourcesHeader = response.headers.get("x-sources");
      let sources: SearchResult[] | undefined;
      if (sourcesHeader) {
        try {
          sources = JSON.parse(atob(sourcesHeader));
        } catch (error) {
          console.warn("Failed to parse sources header:", error);
        }
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error("The response stream could not be read. Try again.");
      }

      const responseStamp = Date.now();
      const aiMessageId = `${responseStamp + 1}`;
      activeAiMessageId = aiMessageId;
      messages = [
        ...messages,
        {
          id: aiMessageId,
          text: "",
          isUser: false,
          timestamp: responseStamp,
          sources: sources && sources.length > 0 ? sources : undefined,
        },
      ];
      state = { messages, isLoading: true, streamingMessageId: aiMessageId };
      update(state, "immediate");

      const decoder = new TextDecoder();
      let rafId: number | null = null;
      let lastFlush = 0;

      const flushText = () => {
        messages = messages.map((message) =>
          message.id === aiMessageId
            ? { ...message, text: accumulatedText }
            : message
        );
        state = {
          messages,
          isLoading: true,
          streamingMessageId: aiMessageId,
        };
        update(state, "throttle");
        lastFlush = performance.now();
      };
      const scheduleFlush = () => {
        if (performance.now() - lastFlush >= 50) {
          flushText();
          return;
        }
        if (rafId === null) {
          rafId = requestAnimationFrame(() => {
            rafId = null;
            flushText();
          });
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        accumulatedText += decoder.decode(value, { stream: true });
        scheduleFlush();
      }
      accumulatedText += decoder.decode();
      if (rafId !== null) cancelAnimationFrame(rafId);
      messages = messages.map((message) =>
        message.id === aiMessageId
          ? { ...message, text: accumulatedText }
          : message
      );
      input.onLiveMessage?.("Answer complete.");
      await finish({
        messages,
        isLoading: false,
        streamingMessageId: null,
      });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        if (activeAiMessageId && accumulatedText) {
          messages = messages.map((message) =>
            message.id === activeAiMessageId
              ? { ...message, text: accumulatedText }
              : message
          );
        }
        input.onLiveMessage?.("Answer generation stopped.");
        await finish({
          messages,
          isLoading: false,
          streamingMessageId: null,
        });
        return;
      }
      console.warn(
        "Chat generation failed:",
        error instanceof Error ? error.message : String(error)
      );
      const errorStamp = Date.now();
      messages = [
        ...messages,
        {
          id: `${errorStamp + 1}`,
          text: friendlyErrorFromException(error, "ask"),
          isUser: false,
          timestamp: errorStamp,
          isError: true,
        },
      ];
      input.onDraftRestore?.(question);
      input.onLiveMessage?.("The answer could not be completed.");
      await finish({
        messages,
        isLoading: false,
        streamingMessageId: null,
      });
    } finally {
      if (persistTimer !== null) {
        clearTimeout(persistTimer);
        persistTimer = null;
      }
      if (taskControllers.get(sessionId) === controller) {
        taskControllers.delete(sessionId);
      }
    }
  })();

  return state;
}
