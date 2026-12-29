"use client";

import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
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
  getAskTask,
  startAsk,
  stopAsk,
  subscribeAskTask,
} from "@/lib/chatTasks";
import {
  buildDocumentSuggestions,
  buildFollowUpSuggestions,
} from "@/lib/suggestions";
import LegalMarkdown from "./LegalMarkdown";
import SourcesDropdown from "./SourcesDropdown";
import SpringReveal from "./SpringReveal";
import VerityAvatar from "./VerityAvatar";
import BrandMark from "./landing/BrandMark";
import {
  ArrowUpIcon,
  CheckIcon,
  CopyIcon,
  StopIcon,
  UploadIcon,
  XIcon,
} from "./icons";

interface ChatInterfaceProps {
  sessionId: string;
  persistSessionMessages: (
    sessionId: string,
    messages: ChatMessageRecord[]
  ) => Promise<void> | void;
  documentId: string;
  documentText: string;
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

const subscribeNoop = () => () => {};
const getHydratedSnapshot = () => true;
const getServerHydratedSnapshot = () => false;

export default function ChatInterface({
  sessionId,
  persistSessionMessages,
  documentId,
  documentText,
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
  const [messages, setMessages] = useState<ChatMessageRecord[]>(() => {
    const task = getAskTask(sessionId);
    if (task) return task.messages;
    return initialMessages.filter(
      (message) => message.id !== "doc-summary" && message.id !== "welcome"
    );
  });
  const [currentQuestion, setCurrentQuestion] = useState("");
  const [isLoading, setIsLoading] = useState<boolean>(
    () => getAskTask(sessionId)?.isLoading ?? false
  );
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(
    () => getAskTask(sessionId)?.streamingMessageId ?? null
  );
  const [liveMessage, setLiveMessage] = useState("");
  const hasMounted = useSyncExternalStore(
    subscribeNoop,
    getHydratedSnapshot,
    getServerHydratedSnapshot
  );
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const isLoaded = Boolean(documentId || documentText);

  // Model status is fetched after hydration; render its initial unknown state
  // on both server and first client pass so attributes never mismatch.
  const displayedModelStatus = hasMounted ? modelStatus : null;
  const displayedPrivacyEnabled = hasMounted && enhancedPrivacyEnabled;
  const privacySwitchBlocked =
    !hasMounted ||
    displayedModelStatus === null ||
    displayedModelStatus.status === "downloading";

  useEffect(() => {
    return subscribeAskTask(sessionId, (task) => {
      setMessages(task.messages);
      setIsLoading(task.isLoading);
      setStreamingMessageId(task.streamingMessageId);
    });
  }, [sessionId]);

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
    const nextHeight = Math.min(Math.max(el.scrollHeight, 40), 160);
    el.style.height = `${nextHeight}px`;
  }, [currentQuestion]);


  useEffect(() => {
    onMessagesChange?.(messages);
  }, [messages, onMessagesChange]);

  useEffect(() => {
    if (!shouldAutoScrollRef.current) return;
    if (messages.length === 0 && !isLoading) return;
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

    shouldAutoScrollRef.current = true;
    setShowJumpToLatest(false);
    setCurrentQuestion("");
    setLiveMessage("Searching the document for an answer.");

    const started = startAsk({
      sessionId,
      question,
      baseMessages: messages,
      appendUserMessage,
      replaceMessageId: options?.replaceMessageId,
      historyOverride: history,
      documentId,
      documentText,
      privacy,
      persistMessages: persistSessionMessages,
      onDraftRestore: (failedQuestion) => {
        setCurrentQuestion((prev) => (prev.trim() ? prev : failedQuestion));
      },
      onLiveMessage: (message) => setLiveMessage(message),
    });
    setMessages(started.messages);
    setIsLoading(started.isLoading);
    setStreamingMessageId(started.streamingMessageId);
  };

  const stopGeneration = () => {
    stopAsk(sessionId);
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
    <div className="relative flex h-full min-h-0 flex-1 flex-col bg-bg text-text-main">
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
        <div className="scroll-area flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-6 pb-12 pt-36 lg:pt-16">
          <div className="message-enter w-full max-w-2xl text-center">
            <div className="mb-5 flex items-center justify-center gap-2.5">
              <BrandMark size={25} className="text-accent" />
              <span className="font-serif text-[28px] font-medium leading-none tracking-tight text-text-main">
                Verity
              </span>
            </div>
            <h1 className="font-serif text-3xl font-medium tracking-tight text-text-main sm:text-[32px]">
              What would you like to review today?
            </h1>
            <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-text-secondary">
              Upload a PDF and ask questions about it in your own words. We
              will help you find the right sections and show where each answer
              came from. Your file stays in this browser.
            </p>

            <div className="mx-auto mt-8 max-w-xl px-4 py-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="spring-hover inline-flex min-h-11 items-center gap-2 rounded-xl bg-text-main px-5 py-2.5 text-sm font-semibold text-bg shadow-sm hover:-translate-y-0.5 hover:bg-text-main/90 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              >
                {isUploading ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-bg border-t-transparent" />
                    Processing document...
                  </>
                ) : (
                  <>
                    <UploadIcon size={17} />
                    Upload PDF
                  </>
                )}
              </button>
              <p className="mx-auto mt-3 max-w-sm text-xs leading-relaxed text-text-muted">
                Drag and drop anywhere · PDF up to 20 MB · works best when
                text can be selected (scanned pages need OCR first)
              </p>
            </div>

            {uploadErrorPanel && (
              <div className="mx-auto max-w-xl">{uploadErrorPanel}</div>
            )}

            <div className="mx-auto mt-4 max-w-xl p-4 text-left">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-text-main">
                    Enhanced privacy protection
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-text-muted">
                    Adds extra AI protection on your device to hide names,
                    companies, and addresses before text is sent for analysis.
                    One-time {displayedModelStatus?.modelSize || "~265 MB"}{" "}
                    download.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={displayedPrivacyEnabled}
                  aria-label="Enhanced privacy protection"
                  aria-disabled={privacySwitchBlocked}
                  disabled={hasMounted && privacySwitchBlocked}
                  onClick={() => void onToggleEnhancedPrivacy?.()}
                  className={`flex h-6 w-11 shrink-0 items-center rounded-full border px-1 transition-colors ${
                    privacySwitchBlocked
                      ? "cursor-not-allowed opacity-60"
                      : "cursor-pointer"
                  } ${
                    displayedPrivacyEnabled
                      ? "border-accent bg-accent"
                      : "border-border-strong bg-bg"
                  }`}
                >
                  <span
                    style={{
                      transform: displayedPrivacyEnabled
                        ? "translateX(20px)"
                        : "translateX(0px)",
                    }}
                    className={`spring-knob block h-4 w-4 rounded-full shadow-sm ${
                      displayedPrivacyEnabled
                        ? "bg-paper"
                        : "bg-text-muted"
                    }`}
                  />
                </button>
              </div>

              {displayedModelStatus === null && (
                <p className="mt-2 text-meta text-text-muted">
                  Checking enhanced model availability...
                </p>
              )}

              {displayedModelStatus?.status === "downloading" && (
                <div className="mt-3">
                  <div className="h-1.5 overflow-hidden rounded-full bg-bg">
                    <div
                      className="h-full rounded-full bg-accent transition-all duration-300"
                      style={{
                        width: `${displayedModelStatus.percent ?? 0}%`,
                      }}
                    />
                  </div>
                  <p className="mt-1.5 text-meta text-text-muted">
                    Downloading enhanced model...{" "}
                    {displayedModelStatus.percent ?? 0}% (
                    {displayedModelStatus.modelSize}). Keep this page open
                    while it downloads.
                  </p>
                </div>
              )}

              {displayedModelStatus?.status === "error" && (
                <p className="mt-2 text-meta leading-relaxed text-danger">
                  {displayedModelStatus.error ||
                    "Enhanced model download failed. Click the switch to try again."}
                </p>
              )}

              {displayedPrivacyEnabled &&
                displayedModelStatus?.status === "ready" && (
                  <p className="mt-2 text-meta text-text-muted">
                    Extra privacy protection is on. New questions use on-device
                    AI to hide more details before text is sent for analysis.
                  </p>
                )}
            </div>

            <p className="mt-5 text-center text-body text-text-muted">
              Your file stays in this browser. Only text with private details
              hidden is sent for AI analysis.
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
              <div className="mx-auto flex w-full max-w-3xl flex-col gap-7 px-4 pb-56 pt-36 sm:px-6 lg:pt-20">
                {messages.length === 0 && !isLoading && (
                  <SpringReveal className="flex items-center gap-3 text-[15px] leading-7">
                    <VerityAvatar thinking={false} />
                    <p className="text-body leading-relaxed text-text-secondary">
                      Your document is ready. Ask a question about it below
                      {documentSuggestions.length > 0
                        ? ", or pick one of these to get started:"
                        : "."}
                    </p>
                  </SpringReveal>
                )}

                {messages.length === 0 &&
                  !isLoading &&
                  documentSuggestions.length > 0 && (
                    <SpringReveal className="sm:pl-11">
                      <div className="flex flex-wrap gap-2">
                        {documentSuggestions.map((question) => (
                          <button
                            key={question}
                            type="button"
                            onClick={() => void runQuestion(question)}
                            disabled={isLoading || disabled}
                            aria-label={`Ask: ${question}`}
                            className="spring-hover inline-flex items-center rounded-full border border-border bg-surface/80 px-2.5 py-1 text-left text-meta text-text-secondary hover:-translate-y-0.5 hover:bg-surface-elevated hover:text-text-main disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                          >
                            {question}
                          </button>
                        ))}
                      </div>
                    </SpringReveal>
                  )}

                {messages.map((message) => (
                  <SpringReveal key={message.id}>
                    {message.isUser ? (
                      <div className="flex justify-end">
                        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-surface px-4 py-2.5 text-[15px] leading-7 text-text-main">
                          {message.text}
                        </div>
                      </div>
                    ) : (
                      <div
                        className={`flex gap-3 text-[15px] leading-7 ${
                          !message.text ? "items-center" : "items-start"
                        }`}
                      >
                        <VerityAvatar
                          thinking={
                            !message.text &&
                            message.id === streamingMessageId &&
                            !message.isError
                          }
                          className={!message.text ? "" : "mt-0.5"}
                        />
                        <div
                          className={`min-w-0 flex-1 ${
                            !message.text ? "" : "pt-0.5"
                          }`}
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
                          ) : message.id === streamingMessageId ? (
                            <div
                              role="status"
                              aria-live="polite"
                              className="flex items-center gap-2 text-sm text-text-muted"
                            >
                              <span className="flex gap-1.5">
                                {[0, 1, 2].map((dot) => (
                                  <span
                                    key={dot}
                                    style={{
                                      animationDelay: `${dot * 140}ms`,
                                    }}
                                    className="typing-dot h-1.5 w-1.5 rounded-full bg-text-muted"
                                  />
                                ))}
                              </span>
                              Searching document...
                            </div>
                          ) : (
                            <p className="text-body text-text-muted">
                              No answer was generated. Try asking again.
                            </p>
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
                              <SourcesDropdown
                                sources={message.sources}
                                lookup={chunkLookup}
                                onOpen={onCitationClick}
                              />
                            )}
                          {message.id === lastAssistantMessageId &&
                            !isLoading &&
                            !message.isError &&
                            followUpSuggestions.length > 0 && (
                              <SpringReveal className="mt-3 flex flex-wrap gap-2">
                                {followUpSuggestions.map((question) => (
                                  <button
                                    key={question}
                                    type="button"
                                    onClick={() => void runQuestion(question)}
                                    disabled={isLoading || disabled}
                                    aria-label={`Ask follow-up: ${question}`}
                                    className="spring-hover inline-flex items-center rounded-full border border-border bg-surface/80 px-2.5 py-1 text-left text-meta text-text-secondary hover:-translate-y-0.5 hover:bg-surface-elevated hover:text-text-main disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                                  >
                                    {question}
                                  </button>
                                ))}
                              </SpringReveal>
                            )}
                        </div>
                      </div>
                    )}
                  </SpringReveal>
                ))}

                {isLoading && !streamingMessageId && (
                  <SpringReveal className="flex items-center gap-3 text-[15px] leading-7">
                    <VerityAvatar thinking />
                    <div
                      role="status"
                      aria-live="polite"
                      className="flex items-center gap-2 text-sm text-text-muted"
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
                  </SpringReveal>
                )}
              </div>
            </div>
          </div>

          {showJumpToLatest && (
            <div className="pointer-events-none absolute inset-x-0 bottom-40 z-10 flex justify-center">
              <button
                type="button"
                onClick={jumpToLatest}
                className="badge-enter pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-elevated px-3 py-1.5 text-xs font-medium text-text-main shadow-card transition-colors hover:bg-hover cursor-pointer"
              >
                Jump to latest
              </button>
            </div>
          )}

          <div className="floating-fade-bottom pointer-events-none absolute inset-x-0 bottom-0 z-20 pt-10">
            <div className="pointer-events-auto mx-auto w-full max-w-3xl px-3 pb-3 sm:px-6 sm:pb-4">
              {uploadErrorPanel && (
                <div className="mb-3">{uploadErrorPanel}</div>
              )}
              <form
                onSubmit={handleSubmit}
                className="flex w-full flex-col gap-1.5"
              >
                <div className="flex w-full items-center gap-2 rounded-[28px] border border-border bg-surface px-2 py-1.5 shadow-card">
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
                              ? "Answering... keep typing."
                              : "Ask anything"
                    }
                    className="composer-input scroll-area max-h-40 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-3 py-2 text-[15px] leading-6 text-text-main placeholder-text-muted disabled:opacity-50"
                    disabled={!isLoaded || disabled}
                  />
                  {isLoading ? (
                    <button
                      type="button"
                      onClick={stopGeneration}
                      title="Stop generating"
                      aria-label="Stop generating"
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-danger/40 bg-surface-elevated text-danger shadow-card transition-colors hover:bg-danger/10 sm:h-10 sm:w-10 cursor-pointer"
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
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-card transition-colors hover:bg-accent-strong disabled:cursor-not-allowed disabled:bg-surface disabled:text-text-muted disabled:shadow-none sm:h-10 sm:w-10 cursor-pointer"
                    >
                      <ArrowUpIcon size={18} />
                    </button>
                  )}
                </div>
                <p className="text-center text-body leading-relaxed text-text-muted">
                  AI-generated analysis. Not legal advice. Review with a licensed
                  attorney.
                </p>
              </form>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
