"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  ChatHistoryMessage,
  ChatMessageRecord,
  DocumentChunk,
  PrivacyModelStatus,
  PrivacySettings,
  SearchResult,
} from "@/lib/types";
import { buildCitationLookup, CitationLookup } from "@/lib/citations";
import { copyTextToClipboard } from "@/lib/clipboard";
import {
  friendlyErrorFromException,
  friendlyErrorFromResponse,
} from "@/lib/errors";
import {
  buildDocumentSuggestions,
  buildFollowUpSuggestions,
} from "@/lib/suggestions";
import LegalMarkdown from "./LegalMarkdown";
import SourceCards from "./SourceCards";
import {
  ArrowUpIcon,
  CheckIcon,
  CopyIcon,
  LockIcon,
  MessageSquareIcon,
  PaperclipIcon,
  ShieldIcon,
  StopIcon,
  UploadIcon,
  XIcon,
} from "./icons";

interface ChatInterfaceProps {
  documentId: string;
  documentText: string;
  fileName?: string;
  summary?: string;
  disabled: boolean;
  onCitationClick?: (chunkIndex: number) => void;
  onUploadFile?: (file: File) => void;
  isUploading?: boolean;
  initialMessages?: ChatMessageRecord[];
  onMessagesChange?: (messages: ChatMessageRecord[]) => void;
  privacy?: PrivacySettings;
  isReadOnly?: boolean;
  readOnlyReason?: string;
  isRestoring?: boolean;
  enhancedPrivacyEnabled?: boolean;
  modelStatus?: PrivacyModelStatus | null;
  onToggleEnhancedPrivacy?: () => void | Promise<void>;
  chunks?: DocumentChunk[];
  uploadError?: string;
  onDismissUploadError?: () => void;
  onAnsweringChange?: (busy: boolean) => void;
}

// Used only inside user-triggered async handlers.
function createEventTimestamp(): number {
  return Date.now();
}

interface MessageContentProps {
  text: string;
  sources?: SearchResult[];
  chunkLookup: CitationLookup;
  onCitationClick?: (chunkIndex: number) => void;
}

const MessageContent = memo(function MessageContent({
  text,
  sources,
  chunkLookup,
  onCitationClick,
}: MessageContentProps) {
  const lookup = useMemo(() => {
    if (!sources || sources.length === 0) return chunkLookup;
    const merged: CitationLookup = new Map(chunkLookup);
    for (const source of sources) {
      if (!merged.has(source.chunkIndex)) {
        merged.set(source.chunkIndex, {
          chunkIndex: source.chunkIndex,
          text: source.text,
          pageNumber: source.pageNumber,
          clauseNumber: source.clauseNumber,
          sectionNumber: source.sectionNumber,
          sectionTitle: source.sectionTitle,
        });
      }
    }
    return merged;
  }, [chunkLookup, sources]);

  return (
    <LegalMarkdown
      text={text}
      lookup={lookup}
      onCitationClick={onCitationClick}
    />
  );
});

export default function ChatInterface({
  documentId,
  documentText,
  fileName,
  summary = "",
  disabled,
  onCitationClick,
  onUploadFile,
  isUploading = false,
  initialMessages = [],
  onMessagesChange,
  privacy,
  isReadOnly = false,
  readOnlyReason,
  isRestoring = false,
  enhancedPrivacyEnabled = false,
  modelStatus = null,
  onToggleEnhancedPrivacy,
  chunks,
  uploadError = "",
  onDismissUploadError,
  onAnsweringChange,
}: ChatInterfaceProps) {
  const [messages, setMessages] = useState<ChatMessageRecord[]>(() =>
    initialMessages.filter(
      (message) => message.id !== "doc-summary" && message.id !== "welcome"
    )
  );
  const [currentQuestion, setCurrentQuestion] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(
    null
  );
  const [liveMessage, setLiveMessage] = useState("");
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const askAbortRef = useRef<AbortController | null>(null);
  const isLoaded = Boolean(documentId || documentText);

  useEffect(() => {
    return () => {
      askAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    onAnsweringChange?.(isLoading);
  }, [isLoading, onAnsweringChange]);

  useEffect(() => {
    return () => {
      onAnsweringChange?.(false);
    };
  }, [onAnsweringChange]);

  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(Math.max(el.scrollHeight, 36), 160);
    el.style.height = `${nextHeight}px`;
  }, [currentQuestion]);


  useEffect(() => {
    onMessagesChange?.(messages);
  }, [messages, onMessagesChange]);

  useEffect(() => {
    if (!shouldAutoScrollRef.current) return;
    const container = scrollContainerRef.current;
    if (!container) return;
    container.scrollTop = container.scrollHeight;
  }, [messages, isLoading]);

  const handleChatScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const container = event.currentTarget;
    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    const nearBottom = distanceFromBottom <= 64;
    shouldAutoScrollRef.current = nearBottom;
    setShowJumpToLatest(!nearBottom);
  };

  const jumpToLatest = () => {
    shouldAutoScrollRef.current = true;
    setShowJumpToLatest(false);
    const container = scrollContainerRef.current;
    if (!container) return;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    container.scrollTo({
      top: container.scrollHeight,
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0 && onUploadFile) {
      onUploadFile(files[0]);
    }
    e.target.value = "";
  };

  const runQuestion = async (
    rawQuestion: string,
    options?: {
      historyOverride?: ChatHistoryMessage[];
      appendUserMessage?: boolean;
      replaceMessageId?: string;
    }
  ) => {
    const question = rawQuestion.trim();
    if (!question || isLoading || disabled) return;
    const appendUserMessage = options?.appendUserMessage !== false;

    const history: ChatHistoryMessage[] =
      options?.historyOverride ??
      messages
        .filter(
          (m) =>
            m.id !== "doc-summary" &&
            m.id !== "welcome" &&
            !m.isError &&
            m.text.trim().length > 0
        )
        .map((m) => ({
          role: m.isUser ? ("user" as const) : ("assistant" as const),
          content: m.text,
        }));

    const eventStamp = createEventTimestamp();
    const userMessage: ChatMessageRecord = {
      id: `${eventStamp}`,
      text: question,
      isUser: true,
      timestamp: eventStamp,
    };

    shouldAutoScrollRef.current = true;
    setShowJumpToLatest(false);
    setMessages((prev) => {
      const withoutReplaced = options?.replaceMessageId
        ? prev.filter((message) => message.id !== options.replaceMessageId)
        : prev;
      return appendUserMessage ? [...withoutReplaced, userMessage] : withoutReplaced;
    });
    setCurrentQuestion("");
    setIsLoading(true);
    setLiveMessage("Searching the document for an answer.");

    const controller = new AbortController();
    askAbortRef.current = controller;
    let accumulatedText = "";
    let activeAiMessageId: string | null = null;
    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          documentId,
          documentText,
          question,
          history,
          privacy,
          summary,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(
          friendlyErrorFromResponse(response.status, errorData.error, "ask"),
        );
      }

      const sourcesHeader = response.headers.get("x-sources");
      let sources: SearchResult[] | undefined;
      if (sourcesHeader) {
        try {
          sources = JSON.parse(atob(sourcesHeader));
        } catch (err) {
          console.warn("Failed to parse sources header:", err);
        }
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error("The response stream could not be read. Try again.");
      }

      const responseStamp = createEventTimestamp();
      const aiMessageId = `${responseStamp + 1}`;
      activeAiMessageId = aiMessageId;
      setStreamingMessageId(aiMessageId);

      setMessages((prev) => [
        ...prev,
        {
          id: aiMessageId,
          text: "",
          isUser: false,
          timestamp: responseStamp,
          sources: sources && sources.length > 0 ? sources : undefined,
        },
      ]);

      const decoder = new TextDecoder();
      let rafId: number | null = null;
      let lastFlush = 0;
      const flushText = () => {
        const currentText = accumulatedText;
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === aiMessageId && msg.text !== currentText
              ? { ...msg, text: currentText }
              : msg,
          ),
        );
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
      flushText();
      setLiveMessage("Answer complete.");
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        if (activeAiMessageId) {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === activeAiMessageId && msg.text !== accumulatedText
                ? { ...msg, text: accumulatedText }
                : msg,
            ),
          );
        }
        setLiveMessage("Answer generation stopped.");
        return;
      }
      console.error("Chat error:", error);
      const errorText = friendlyErrorFromException(error, "ask");
      const errorStamp = createEventTimestamp();
      const errorMessage: ChatMessageRecord = {
        id: `${errorStamp + 1}`,
        text: errorText,
        isUser: false,
        timestamp: errorStamp,
        isError: true,
      };
      setMessages((prev) => [...prev, errorMessage]);
      setCurrentQuestion((prev) => (prev.trim() ? prev : question));
      setLiveMessage("The answer could not be completed.");
    } finally {
      if (askAbortRef.current === controller) {
        askAbortRef.current = null;
      }
      setStreamingMessageId(null);
      setIsLoading(false);
    }
  };

  const stopGeneration = () => {
    askAbortRef.current?.abort();
    askAbortRef.current = null;
    setStreamingMessageId(null);
    setIsLoading(false);
  };

  const buildHistoryBeforeIndex = (index: number): ChatHistoryMessage[] =>
    messages
      .slice(0, index)
      .filter(
        (m) =>
          m.id !== "doc-summary" &&
          m.id !== "welcome" &&
          !m.isError &&
          m.text.trim().length > 0
      )
      .map((m) => ({
        role: m.isUser ? ("user" as const) : ("assistant" as const),
        content: m.text,
      }));

  const retryOrRegenerate = (messageId: string) => {
    if (isLoading || disabled) return;
    const targetIndex = messages.findIndex((m) => m.id === messageId);
    if (targetIndex < 0) return;
    let userIndex = targetIndex - 1;
    while (userIndex >= 0 && !messages[userIndex].isUser) userIndex -= 1;
    if (userIndex < 0) return;
    const question = messages[userIndex].text;
    const history = buildHistoryBeforeIndex(userIndex);
    void runQuestion(question, {
      appendUserMessage: false,
      replaceMessageId: messageId,
      historyOverride: history,
    });
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key !== "Enter" || (!event.metaKey && !event.ctrlKey)) return;
      if (!isLoaded || disabled || isLoading) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (!currentQuestion.trim()) return;
      event.preventDefault();
      void runQuestion(currentQuestion);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runQuestion(currentQuestion);
  };

  const copyTextForMessage = (message: ChatMessageRecord) => {
    const withoutSummaryHeading =
      message.id === "doc-summary"
        ? message.text.replace(/^### Document Summary\s*\n+/, "")
        : message.text;
    return withoutSummaryHeading
      .replace(/\s*\[(?:cite|Chunk\s*#?)\s*\d+\]/gi, "")
      .replace(/\s+([.,;:!?])/g, "$1")
      .trim();
  };

  const handleCopyMessage = async (message: ChatMessageRecord) => {
    const text = copyTextForMessage(message);
    if (!text) return;
    const ok = await copyTextToClipboard(text);
    if (!ok) {
      setCopiedMessageId(null);
      return;
    }
    setCopiedMessageId(message.id);
    setLiveMessage("Copied answer to clipboard.");
    window.setTimeout(() => {
      setCopiedMessageId((current) =>
        current === message.id ? null : current
      );
    }, 1800);
  };

  const chunkLookup = useMemo(
    () => buildCitationLookup(chunks || []),
    [chunks]
  );
  const documentSuggestions = useMemo(
    () => buildDocumentSuggestions(chunks || [], 4),
    [chunks]
  );
  const followUpSuggestions = useMemo(
    () =>
      buildFollowUpSuggestions(
        chunks || [],
        messages.filter((message) => message.isUser).map((message) => message.text),
        3
      ),
    [chunks, messages]
  );

  const uploadErrorPanel = uploadError ? (
    <div
      role="alert"
      className="mt-4 flex flex-col gap-3 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-left text-body text-danger sm:flex-row sm:items-center sm:justify-between"
    >
      <span className="leading-relaxed">{uploadError}</span>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex min-h-11 items-center rounded-lg border border-danger/40 bg-surface px-3 text-meta font-medium text-danger transition-colors hover:bg-danger/10 sm:min-h-9 cursor-pointer"
        >
          Choose another PDF
        </button>
        {onDismissUploadError && (
          <button
            type="button"
            onClick={onDismissUploadError}
            aria-label="Dismiss upload error"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-danger hover:bg-danger/10 lg:h-8 lg:w-8 cursor-pointer"
          >
            <XIcon size={15} />
          </button>
        )}
      </div>
    </div>
  ) : null;

  const lastAssistantMessageId = [...messages]
    .reverse()
    .find(
      (message) =>
        !message.isUser &&
        !message.isError &&
        message.text.trim().length > 0
    )?.id;

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-bg text-text-main">
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {liveMessage}
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={handleFileChange}
        className="hidden"
      />

      {!isLoaded ? (
        <div className="scroll-area flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-12">
          <div className="message-enter w-full max-w-2xl text-center">
            <h1 className="font-serif text-3xl font-medium tracking-tight text-text-main sm:text-[32px]">
              What legal document are we reviewing today?
            </h1>
            <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-text-secondary">
              Upload a PDF for a structured brief, grounded answers, and
              clickable citations - processed and stored locally in your
              browser.
            </p>

            <div className="mx-auto mt-8 max-w-xl rounded-2xl border border-dashed border-border bg-surface/50 px-5 py-7 sm:px-6 sm:py-8">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-text-main px-5 py-2.5 text-sm font-semibold text-bg shadow-sm transition-colors hover:bg-text-main/90 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              >
                {isUploading ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-bg border-t-transparent" />
                    Processing document...
                  </>
                ) : (
                  <>
                    <UploadIcon size={17} />
                    Choose PDF
                  </>
                )}
              </button>
              <p className="mx-auto mt-3 max-w-sm text-xs leading-relaxed text-text-muted">
                Drag and drop anywhere · PDF up to 20 MB · text-selectable
                (scans need OCR first)
              </p>
            </div>

            {uploadErrorPanel && (
              <div className="mx-auto max-w-xl">{uploadErrorPanel}</div>
            )}

            <div className="mx-auto mt-4 max-w-xl rounded-2xl border border-border bg-surface/40 p-4 text-left">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <ShieldIcon
                    size={18}
                    className="mt-0.5 shrink-0 text-accent"
                  />
                  <div>
                    <p className="text-sm font-medium text-text-main">
                      Enhanced privacy protection
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-text-muted">
                      Adds on-device AI redaction for names, organizations, and
                      addresses. One-time {modelStatus?.modelSize || "~265 MB"}{" "}
                      model download.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enhancedPrivacyEnabled}
                  aria-label="Enhanced privacy protection"
                  disabled={
                    modelStatus === null ||
                    modelStatus.status === "downloading"
                  }
                  onClick={() => void onToggleEnhancedPrivacy?.()}
                  className={`flex h-6 w-11 shrink-0 items-center rounded-full border px-1 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                    enhancedPrivacyEnabled
                      ? "border-accent bg-accent"
                      : "border-border-strong bg-bg"
                  }`}
                >
                  <span
                    style={{
                      transform: enhancedPrivacyEnabled
                        ? "translateX(20px)"
                        : "translateX(0px)",
                    }}
                    className={`spring-knob block h-4 w-4 rounded-full shadow-sm ${
                      enhancedPrivacyEnabled ? "bg-paper" : "bg-text-muted"
                    }`}
                  />
                </button>
              </div>

              {modelStatus === null && (
                <p className="mt-2 text-meta text-text-muted">
                  Checking enhanced model availability...
                </p>
              )}

              {modelStatus?.status === "downloading" && (
                <div className="mt-3">
                  <div className="h-1.5 overflow-hidden rounded-full bg-bg">
                    <div
                      className="h-full rounded-full bg-accent transition-all duration-300"
                      style={{ width: `${modelStatus.percent ?? 0}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-meta text-text-muted">
                    Downloading enhanced model... {modelStatus.percent ?? 0}%
                    {" "}({modelStatus.modelSize}). Keep this page open while it
                    downloads.
                  </p>
                </div>
              )}

              {modelStatus?.status === "error" && (
                <p className="mt-2 text-meta leading-relaxed text-danger">
                  {modelStatus.error ||
                    "Enhanced model download failed. Click the switch to try again."}
                </p>
              )}

              {enhancedPrivacyEnabled && modelStatus?.status === "ready" && (
                <p className="mt-2 text-meta text-text-muted">
                  Enhanced redaction is active. New AI requests use on-device
                  AI detection alongside the built-in legal rules.
                </p>
              )}
            </div>

            <p className="mt-5 flex items-center justify-center gap-1.5 text-body text-text-muted">
              <LockIcon size={15} />
              Stored locally in this browser. Only redacted text is sent for AI
              analysis.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="relative min-h-0 flex-1">
            <div
              ref={scrollContainerRef}
              onScroll={handleChatScroll}
              aria-busy={isLoading}
              className="scroll-area h-full overflow-y-auto"
            >
              <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 sm:px-6">
              {messages.length === 0 && !isLoading && (
                <div className="rounded-card border border-border bg-surface/50 px-5 py-7 text-center">
                  <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-accent">
                    <MessageSquareIcon size={20} />
                  </div>
                  <h2 className="text-lg font-semibold tracking-tight text-text-main">
                    Ask about this document
                  </h2>
                  <p className="mx-auto mt-1.5 max-w-md text-body leading-relaxed text-text-secondary">
                    Ask about clauses, obligations, financial terms, or
                    liabilities in{" "}
                    <span className="font-medium text-text-main">
                      {fileName || "this document"}
                    </span>
                    . Answers cite specific sections you can open in the PDF.
                  </p>
                  {documentSuggestions.length > 0 && (
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      {documentSuggestions.map((question) => (
                        <button
                          key={question}
                          type="button"
                          onClick={() => void runQuestion(question)}
                          disabled={isLoading || disabled}
                          aria-label={`Ask: ${question}`}
                          className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-3.5 py-1.5 text-left text-body text-text-secondary transition-colors hover:bg-hover hover:text-text-main disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                        >
                          {question}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {messages.map((message) => (
                <div key={message.id} className="message-enter">
                  {message.isUser ? (
                    <div className="flex justify-end">
                      <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl border border-border bg-surface px-4 py-2.5 text-[15px] leading-7 text-text-main">
                        {message.text}
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-3">
                      <div
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border bg-surface text-xs font-semibold ${
                          message.isError
                            ? "border-danger/40 text-danger"
                            : "border-border text-accent"
                        }`}
                      >
                        {message.isError ? "!" : "V"}
                      </div>
                      <div
                        className="min-w-0 flex-1 pt-0.5"
                        role={message.isError ? "alert" : undefined}
                      >
                        {message.isError ? (
                          <div className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3">
                            <p className="text-body font-medium text-danger">
                              Couldn&apos;t generate an answer
                            </p>
                            <p className="mt-1 text-body leading-relaxed text-text-secondary">
                              {message.text}
                            </p>
                            <div className="mt-3 flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => retryOrRegenerate(message.id)}
                                disabled={isLoading || disabled}
                                className="inline-flex min-h-11 items-center rounded-lg border border-danger/40 bg-surface px-3 text-meta font-medium text-danger transition-colors hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9 cursor-pointer"
                              >
                                Retry
                              </button>
                            </div>
                          </div>
                        ) : message.text ? (
                          <div className="min-w-0 text-[15px] leading-7 text-text-main">
                            <MessageContent
                              text={message.text}
                              sources={message.sources}
                              chunkLookup={chunkLookup}
                              onCitationClick={onCitationClick}
                            />
                          </div>
                        ) : (
                          <span className="stream-cursor inline-block h-4 w-2 animate-pulse rounded-sm bg-text-muted align-middle" />
                        )}
                        {message.text && !message.isError && (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleCopyMessage(message)}
                              aria-label="Copy answer"
                              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-transparent px-3 py-1 text-meta text-text-muted transition-colors hover:border-border hover:bg-surface hover:text-text-main sm:min-h-8 sm:px-2 cursor-pointer"
                            >
                              {copiedMessageId === message.id ? (
                                <>
                                  <CheckIcon size={14} className="text-accent" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <CopyIcon size={14} />
                                  Copy
                                </>
                              )}
                            </button>
                            {message.id === lastAssistantMessageId && (
                              <button
                                type="button"
                                onClick={() => retryOrRegenerate(message.id)}
                                disabled={isLoading || disabled}
                                className="inline-flex min-h-11 items-center rounded-lg border border-transparent px-3 py-1 text-meta text-text-muted transition-colors hover:border-border hover:bg-surface hover:text-text-main disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8 sm:px-2 cursor-pointer"
                              >
                                Regenerate
                              </button>
                            )}
                          </div>
                        )}
                        {message.text &&
                          !message.isError &&
                          message.sources &&
                          message.sources.length > 0 && (
                            <SourceCards
                              sources={message.sources}
                              lookup={chunkLookup}
                              onOpen={onCitationClick}
                            />
                          )}
                        {message.id === lastAssistantMessageId &&
                          !isLoading &&
                          !message.isError &&
                          followUpSuggestions.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-2">
                              {followUpSuggestions.map((question) => (
                                <button
                                  key={question}
                                  type="button"
                                  onClick={() => void runQuestion(question)}
                                  disabled={isLoading || disabled}
                                  aria-label={`Ask follow-up: ${question}`}
                                  className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface/70 px-3.5 py-1.5 text-left text-body text-text-secondary transition-colors hover:bg-hover hover:text-text-main disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                                >
                                  {question}
                                </button>
                              ))}
                            </div>
                          )}
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {isLoading && !streamingMessageId && (
                <div className="message-enter flex gap-3">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-xs font-semibold text-accent">
                    V
                  </div>
                  <div
                    role="status"
                    aria-live="polite"
                    className="flex items-center gap-2 pt-1 text-sm text-text-muted"
                  >
                    <span className="flex gap-1.5">
                      {[0, 1, 2].map((dot) => (
                        <span
                          key={dot}
                          style={{ animationDelay: `${dot * 140}ms` }}
                          className="typing-dot h-1.5 w-1.5 rounded-full bg-text-muted"
                        />
                      ))}
                    </span>
                    Searching document...
                  </div>
                </div>
              )}

            </div>
            </div>

            {showJumpToLatest && (
              <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
                <button
                  type="button"
                  onClick={jumpToLatest}
                  className="badge-enter pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-elevated px-3 py-1.5 text-xs font-medium text-text-main shadow-card transition-colors hover:bg-hover cursor-pointer"
                >
                  Jump to latest
                </button>
              </div>
            )}
          </div>

          <div className="shrink-0 border-t border-border bg-bg px-3 pb-3 pt-3 sm:px-6 sm:pb-4">
            {uploadErrorPanel && (
              <div className="mx-auto mb-3 w-full max-w-3xl">
                {uploadErrorPanel}
              </div>
            )}
            <form
              onSubmit={handleSubmit}
              className="mx-auto flex w-full max-w-3xl flex-col gap-2"
            >
              <div className="flex items-end gap-2 rounded-2xl border border-border bg-surface px-2 py-2 shadow-sm transition-colors focus-within:border-accent">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                  title="New document"
                  aria-label="New document"
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-text-muted transition-colors hover:bg-hover hover:text-text-main disabled:cursor-not-allowed disabled:opacity-40 lg:h-9 lg:w-9 cursor-pointer"
                >
                  <PaperclipIcon size={18} />
                </button>
                <textarea
                  ref={composerRef}
                  value={currentQuestion}
                  onChange={(e) => setCurrentQuestion(e.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    if (event.shiftKey) return;
                    if (event.nativeEvent.isComposing) return;
                    event.preventDefault();
                    void runQuestion(currentQuestion);
                  }}
                  rows={1}
                  aria-label="Ask a question about this document"
                  placeholder={
                    !isLoaded
                      ? "Drop or upload a PDF document to start chatting..."
                      : isReadOnly
                        ? readOnlyReason || "Restored in read-only mode..."
                        : isRestoring
                          ? "Reopening saved document..."
                          : isLoading
                            ? "Answering... you can keep typing your next question."
                            : "Ask about clauses, liabilities, deadlines..."
                  }
                  className="scroll-area max-h-40 min-h-9 min-w-0 flex-1 resize-none bg-transparent px-1 py-2 text-[15px] leading-6 text-text-main placeholder-text-muted disabled:opacity-50"
                  disabled={!isLoaded || disabled}
                />
                {isLoading ? (
                  <button
                    type="button"
                    onClick={stopGeneration}
                    title="Stop generating"
                    aria-label="Stop generating"
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-danger/40 bg-danger/10 text-danger transition-colors hover:bg-danger/20 lg:h-9 lg:w-9 cursor-pointer"
                  >
                    <StopIcon size={16} />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={
                      !isLoaded || disabled || !currentQuestion.trim()
                    }
                    title="Send message"
                    aria-label="Send message"
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground transition-colors hover:bg-accent-strong disabled:cursor-not-allowed disabled:bg-surface-elevated disabled:text-text-muted lg:h-9 lg:w-9 cursor-pointer"
                  >
                    <ArrowUpIcon size={18} />
                  </button>
                )}
              </div>
              <p className="text-center text-body leading-relaxed text-text-muted">
                AI-generated analysis. Not legal advice. Review with a licensed
                attorney.
              </p>
              <p className="text-center text-meta leading-relaxed text-text-muted">
                Processed and stored locally in this browser. Only redacted text
                is sent for AI analysis.
              </p>
            </form>
          </div>
        </>
      )}
    </div>
  );
}
