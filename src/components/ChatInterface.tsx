"use client";

import { useState, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { SearchResult, ChatHistoryMessage } from "@/lib/types";

interface Message {
  id: string;
  text: string;
  isUser: boolean;
  timestamp: Date;
  sources?: SearchResult[];
}

interface ChatInterfaceProps {
  documentId: string;
  documentText: string;
  fileName?: string;
  summary?: string;
  isSummarizing?: boolean;
  disabled: boolean;
  onCitationClick?: (chunkIndex: number) => void;
  onUploadFile?: (file: File) => void;
  isUploading?: boolean;
}

export default function ChatInterface({
  documentId,
  documentText,
  fileName,
  summary = "",
  isSummarizing = false,
  disabled,
  onCitationClick,
  onUploadFile,
  isUploading = false,
}: ChatInterfaceProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [currentQuestion, setCurrentQuestion] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading, summary]);

  // Sync initial summary stream into the first message
  useEffect(() => {
    if (documentId || documentText) {
      const summaryContent = summary
        ? `### Document Summary\n\n${summary}`
        : isSummarizing
          ? `Analyzing **${fileName || "document"}** and generating executive summary...`
          : `I've analyzed and indexed **${fileName || "your document"}**. You can ask any question about clauses, obligations, financial terms, or liabilities. Click citations like **[1]** to jump directly to that section.`;

      setMessages((prev) => {
        const firstMsg = prev.find((m) => m.id === "doc-summary");
        if (firstMsg) {
          return prev.map((m) =>
            m.id === "doc-summary" ? { ...m, text: summaryContent } : m,
          );
        } else {
          return [
            {
              id: "doc-summary",
              text: summaryContent,
              isUser: false,
              timestamp: new Date(),
            },
            ...prev.filter((m) => m.id !== "doc-summary" && m.id !== "welcome"),
          ];
        }
      });
    } else {
      setMessages([]);
    }
  }, [documentId, documentText, fileName, summary, isSummarizing]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0 && onUploadFile) {
      onUploadFile(files[0]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!currentQuestion.trim() || isLoading || disabled) {
      return;
    }

    const question = currentQuestion.trim();

    // Prepare conversational history (excluding summary)
    const history: ChatHistoryMessage[] = messages
      .filter(
        (m) =>
          m.id !== "doc-summary" &&
          m.id !== "welcome" &&
          m.text.trim().length > 0,
      )
      .map((m) => ({
        role: m.isUser ? ("user" as const) : ("assistant" as const),
        content: m.text,
      }));

    const userMessage: Message = {
      id: Date.now().toString(),
      text: question,
      isUser: true,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setCurrentQuestion("");
    setIsLoading(true);

    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          documentId,
          documentText,
          question,
          history,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(
          errorData.error || `Failed to get answer: ${response.statusText}`,
        );
      }

      // 1. Extract sources header if present
      const sourcesHeader = response.headers.get("x-sources");
      let sources: SearchResult[] | undefined;
      if (sourcesHeader) {
        try {
          sources = JSON.parse(atob(sourcesHeader));
        } catch (err) {
          console.warn("Failed to parse sources header:", err);
        }
      }

      // 2. Stream answer tokens
      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error("Response stream is not readable");
      }

      const aiMessageId = (Date.now() + 1).toString();
      let accumulatedText = "";

      setMessages((prev) => [
        ...prev,
        {
          id: aiMessageId,
          text: "",
          isUser: false,
          timestamp: new Date(),
          sources: sources && sources.length > 0 ? sources : undefined,
        },
      ]);
      setIsLoading(false);

      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        accumulatedText += decoder.decode(value, { stream: true });
        const currentText = accumulatedText;
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === aiMessageId ? { ...msg, text: currentText } : msg,
          ),
        );
      }
    } catch (error) {
      console.error("Chat error:", error);
      const errorText =
        error instanceof Error
          ? error.message
          : "An unexpected error occurred.";

      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        text: `Sorry, I encountered an error: ${errorText}`,
        isUser: false,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const suggestedQuestions = [
    "Who are the parties and their primary roles?",
    "What are the core payment and fee terms?",
    "How can this agreement be terminated?",
    "What indemnification and liability caps apply?",
    "Are there any critical deadlines or notice periods?",
  ];

  const formatTextWithCitations = (text: string) => {
    let formatted = text;
    // Fix missing newlines in streamed markdown tables (e.g. "| |" -> "|\n|")
    formatted = formatted.replace(/\|\s*\|\s*/g, "|\n| ");
    // Convert citations: [cite:N] or [Chunk #N] -> [[N]](#chunk-N)
    formatted = formatted
      .replace(/\[cite:\s*(\d+)\]/gi, " [[$1]](#chunk-$1)")
      .replace(/\[Chunk\s*#?(\d+)\]/gi, " [[$1]](#chunk-$1)");
    return formatted;
  };

  const isLoaded = Boolean(documentId || documentText);

  return (
    <div className="h-full flex flex-col bg-[#212121] text-[#ECECEC] overflow-hidden relative">
      {/* Hidden file input for paperclip upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Chat Messages Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
        {/* Full-Screen ChatGPT-Style Welcome Screen (Before Upload) */}
        {!isLoaded ? (
          <div className="h-full min-h-[440px] flex flex-col items-center justify-center text-center max-w-xl mx-auto px-4 py-12">
            <h1 className="text-2xl font-bold text-[#ECECEC] tracking-tight mb-2">
              What legal document are we reviewing today?
            </h1>
            <p className="text-sm text-[#8F8F8F] mb-8 leading-relaxed max-w-md">
              Drag and drop any PDF agreement anywhere on the screen, or click
              below to upload and launch the side-by-side clause inspector.
            </p>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="inline-flex items-center space-x-2.5 px-6 py-3 rounded-xl bg-[#ECECEC] hover:bg-white text-[#171717] text-sm font-semibold transition-all shadow-md active:scale-98 disabled:opacity-50 cursor-pointer"
            >
              {isUploading ? (
                <>
                  <div className="animate-spin h-4 w-4 border-2 border-[#171717] border-t-transparent rounded-full"></div>
                  <span>Processing document...</span>
                </>
              ) : (
                <>
                  <svg
                    className="w-4 h-4 text-[#171717]"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                    />
                  </svg>
                  <span>Select PDF Document</span>
                </>
              )}
            </button>
            <p className="text-[11px] text-[#8F8F8F] mt-2.5">
              or drop your file anywhere on this window
            </p>
          </div>
        ) : (
          messages.map((message) => (
            <div
              key={message.id}
              className={`flex gap-3 ${
                message.isUser ? "justify-end" : "justify-start"
              }`}
            >
              {/* Assistant Avatar */}
              {!message.isUser && (
                <div className="w-7 h-7 rounded-lg bg-[#2F2F2F] border border-[#424242] flex-shrink-0 flex items-center justify-center text-[#ECECEC] text-xs font-bold shadow-xs mt-0.5">
                  V
                </div>
              )}

              <div
                className={`max-w-[88%] sm:max-w-[82%] rounded-2xl px-4 py-3 shadow-xs ${
                  message.isUser
                    ? "bg-[#2F2F2F] text-[#ECECEC] border border-[#424242] rounded-tr-xs"
                    : "bg-[#171717] text-[#ECECEC] border border-[#424242] rounded-tl-xs"
                }`}
              >
                {message.isUser ? (
                  <p className="text-sm whitespace-pre-wrap leading-relaxed">
                    {message.text}
                  </p>
                ) : (
                  <div className="text-sm prose prose-invert prose-sm max-w-none">
                    {message.text ? (
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          h1: ({ children }) => (
                            <h1 className="text-base font-semibold text-white mt-4 mb-2">
                              {children}
                            </h1>
                          ),
                          h2: ({ children }) => (
                            <h2 className="text-sm font-semibold text-white mt-3 mb-1.5">
                              {children}
                            </h2>
                          ),
                          h3: ({ children }) => (
                            <h3 className="text-xs font-semibold text-white mt-2 mb-1">
                              {children}
                            </h3>
                          ),
                          p: ({ children }) => (
                            <p className="text-[#ECECEC] mb-2 last:mb-0 leading-relaxed">
                              {children}
                            </p>
                          ),
                          ul: ({ children }) => (
                            <ul className="list-disc ml-4 mb-2.5 space-y-1 text-[#ECECEC]">
                              {children}
                            </ul>
                          ),
                          ol: ({ children }) => (
                            <ol className="list-decimal ml-4 mb-2.5 space-y-1 text-[#ECECEC]">
                              {children}
                            </ol>
                          ),
                          li: ({ children }) => (
                            <li className="text-[#ECECEC]">{children}</li>
                          ),
                          strong: ({ children }) => (
                            <strong className="font-semibold text-white">
                              {children}
                            </strong>
                          ),
                          em: ({ children }) => (
                            <em className="italic text-[#B4B4B4]">
                              {children}
                            </em>
                          ),
                          code: ({ children }) => (
                            <code className="bg-[#2F2F2F] text-[#ECECEC] px-1 py-0.5 rounded text-xs border border-[#424242]">
                              {children}
                            </code>
                          ),
                          table: ({ children }) => (
                            <div className="overflow-x-auto my-3 rounded-lg border border-[#424242]">
                              <table className="w-full text-xs text-left border-collapse bg-[#212121]">
                                {children}
                              </table>
                            </div>
                          ),
                          thead: ({ children }) => (
                            <thead className="bg-[#2F2F2F] text-[#ECECEC] font-semibold border-b border-[#424242]">
                              {children}
                            </thead>
                          ),
                          tbody: ({ children }) => (
                            <tbody className="divide-y divide-[#424242]">
                              {children}
                            </tbody>
                          ),
                          tr: ({ children }) => (
                            <tr className="hover:bg-[#2F2F2F]/60 transition-colors">
                              {children}
                            </tr>
                          ),
                          th: ({ children }) => (
                            <th className="px-3.5 py-2.5 font-semibold text-white border-r border-[#424242] last:border-r-0">
                              {children}
                            </th>
                          ),
                          td: ({ children }) => (
                            <td className="px-3.5 py-2 text-[#ECECEC] border-r border-[#424242] last:border-r-0 align-top">
                              {children}
                            </td>
                          ),
                          a: ({ href, children }) => {
                            if (href?.startsWith("#chunk-")) {
                              const chunkNum = parseInt(
                                href.replace("#chunk-", ""),
                                10,
                              );
                              const chunkIdx = chunkNum - 1; // 0-based
                              return (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    onCitationClick?.(chunkIdx);
                                  }}
                                  className="inline-flex items-center px-1.5 py-0.2 mx-0.5 rounded text-[11px] font-mono font-bold bg-[#303030] hover:bg-[#343434] text-amber-300 hover:text-amber-200 border border-amber-500/40 transition-all shadow-2xs cursor-pointer hover:scale-105 active:scale-95 align-baseline"
                                  title={`Click to jump to cited section in document`}
                                >
                                  {children || `[${chunkNum}]`}
                                </button>
                              );
                            }
                            return (
                              <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-400 hover:underline"
                              >
                                {children}
                              </a>
                            );
                          },
                        }}
                      >
                        {formatTextWithCitations(message.text)}
                      </ReactMarkdown>
                    ) : (
                      <span className="inline-block animate-pulse text-[#8F8F8F]">
                        ▍
                      </span>
                    )}
                  </div>
                )}

                <p
                  className={`text-[10px] mt-1.5 ${
                    message.isUser ? "text-[#8F8F8F]" : "text-[#8F8F8F]"
                  }`}
                >
                  {message.timestamp.toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
              </div>
            </div>
          ))
        )}

        {isLoading && (
          <div className="flex gap-3 justify-start">
            <div className="w-7 h-7 rounded-lg bg-[#2F2F2F] border border-[#424242] flex-shrink-0 flex items-center justify-center text-[#ECECEC] text-xs font-bold shadow-xs mt-0.5">
              V
            </div>
            <div className="bg-[#171717] border border-[#424242] text-[#ECECEC] rounded-2xl rounded-tl-xs px-4 py-3 max-w-[80%] shadow-xs">
              <div className="flex items-center space-x-2">
                <div className="animate-spin h-3.5 w-3.5 border-2 border-blue-400 border-t-transparent rounded-full"></div>
                <span className="text-xs text-[#B4B4B4]">
                  Searching document & reasoning...
                </span>
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Suggested Questions */}
      {isLoaded && messages.length <= 1 && !disabled && (
        <div className="px-4 py-2 border-t border-[#424242] bg-[#171717]/60">
          <p className="text-[11px] text-[#8F8F8F] mb-1.5 font-medium">
            Suggested queries:
          </p>
          <div className="flex flex-wrap gap-1.5">
            {suggestedQuestions.map((question, index) => (
              <button
                key={index}
                onClick={() => {
                  if (!disabled && !isLoading) {
                    setCurrentQuestion(question);
                  }
                }}
                className="text-xs bg-[#2F2F2F] hover:bg-[#343434] border border-[#424242] hover:border-[#8F8F8F] text-[#B4B4B4] hover:text-[#ECECEC] px-2.5 py-1 rounded-full transition-colors text-left shadow-2xs cursor-pointer"
                disabled={isLoading}
              >
                {question}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Bottom Sticky Input Bar (ChatGPT-style) */}
      <div className="p-4 border-t border-[#424242] bg-[#212121]">
        <form onSubmit={handleSubmit} className="relative flex items-center">
          {/* Paperclip upload button */}

          <input
            type="text"
            value={currentQuestion}
            onChange={(e) => setCurrentQuestion(e.target.value)}
            placeholder={
              !isLoaded
                ? "Drop or upload a PDF document to start chatting..."
                : "Ask about clauses, liabilities, deadlines..."
            }
            className="w-full pl-5 pr-12 py-3 text-sm text-[#ECECEC] placeholder-[#8F8F8F] rounded-xl border border-[#424242] focus:outline-none focus:border-[#8F8F8F] bg-[#2F2F2F] shadow-sm transition-all disabled:bg-[#171717] disabled:text-[#8F8F8F]"
            disabled={!isLoaded || isLoading}
          />

          <button
            type="submit"
            disabled={!isLoaded || isLoading || !currentQuestion.trim()}
            className="absolute right-2 bg-[#ECECEC] text-[#171717] p-2 rounded-lg hover:bg-white focus:outline-none disabled:bg-[#343434] disabled:text-[#8F8F8F] disabled:cursor-not-allowed transition-all shadow-xs cursor-pointer font-bold"
            title="Send message"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
              />
            </svg>
          </button>
        </form>
        <p className="text-[10px] text-[#8F8F8F] text-center mt-2">
          Verity analyzes documents with OpenRouter RAG. Review key findings
          with legal counsel.
        </p>
      </div>
    </div>
  );
}
