"use client";

import { useState, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";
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
  disabled: boolean;
}

export default function ChatInterface({
  documentId,
  documentText,
  disabled,
}: ChatInterfaceProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [currentQuestion, setCurrentQuestion] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [expandedSources, setExpandedSources] = useState<Record<string, boolean>>({});
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  // Reset chat when document changes
  useEffect(() => {
    if (documentId || documentText) {
      setMessages([
        {
          id: "welcome",
          text: "Hi! I've analyzed and indexed your legal document. You can now ask me questions about its obligations, terms, clauses, financial conditions, or risk factors. What would you like to know?",
          isUser: false,
          timestamp: new Date(),
        },
      ]);
      setExpandedSources({});
    } else {
      setMessages([]);
    }
  }, [documentId, documentText]);

  const toggleSources = (messageId: string) => {
    setExpandedSources((prev) => ({
      ...prev,
      [messageId]: !prev[messageId],
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!currentQuestion.trim() || isLoading || disabled) {
      return;
    }

    const question = currentQuestion.trim();

    // Prepare conversational history (excluding the welcome message)
    const history: ChatHistoryMessage[] = messages
      .filter((m) => m.id !== "welcome" && m.text.trim().length > 0)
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
        throw new Error(errorData.error || `Failed to get answer: ${response.statusText}`);
      }

      // 1. Extract sources from header if present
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
      setIsLoading(false); // Stop "searching vectors..." spinner once stream starts

      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        accumulatedText += decoder.decode(value, { stream: true });
        const currentText = accumulatedText;
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === aiMessageId ? { ...msg, text: currentText } : msg
          )
        );
      }
    } catch (error) {
      console.error("Chat error:", error);
      const errorText =
        error instanceof Error ? error.message : "An unexpected error occurred.";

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
    "What are the key obligations for each party?",
    "What are the payment and fee terms?",
    "How can this agreement be terminated?",
    "What indemnification and liability caps apply?",
    "Are there any important notice periods or deadlines?",
  ];

  const handleSuggestedQuestion = (question: string) => {
    if (!disabled && !isLoading) {
      setCurrentQuestion(question);
    }
  };

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 h-[650px] flex flex-col">
      <div className="p-4 border-b border-gray-200 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900 flex items-center">
            <svg
              className="w-5 h-5 text-blue-600 mr-2"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
              />
            </svg>
            Interactive Document Q&A
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            {disabled
              ? "Upload a document to enable vector-grounded Q&A"
              : "Multi-turn conversation with real-time streaming"}
          </p>
        </div>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && !disabled && (
          <div className="text-center text-gray-500 py-8">
            <p>No conversation yet</p>
          </div>
        )}

        {messages.map((message) => (
          <div
            key={message.id}
            className={`flex ${message.isUser ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[85%] rounded-lg px-4 py-3 ${
                message.isUser
                  ? "bg-blue-600 text-white"
                  : "bg-gray-50 text-gray-900 border border-gray-200"
              }`}
            >
              {message.isUser ? (
                <p className="text-sm whitespace-pre-wrap">{message.text}</p>
              ) : (
                <div className="text-sm prose prose-sm max-w-none">
                  {message.text ? (
                    <ReactMarkdown
                      components={{
                        p: ({ children }) => (
                          <p className="text-gray-900 mb-2 last:mb-0 leading-relaxed">
                            {children}
                          </p>
                        ),
                        ul: ({ children }) => (
                          <ul className="list-disc ml-4 mb-2 space-y-1">{children}</ul>
                        ),
                        ol: ({ children }) => (
                          <ol className="list-decimal ml-4 mb-2 space-y-1">{children}</ol>
                        ),
                        li: ({ children }) => (
                          <li className="text-gray-900">{children}</li>
                        ),
                        strong: ({ children }) => (
                          <strong className="font-semibold text-gray-900">
                            {children}
                          </strong>
                        ),
                        em: ({ children }) => (
                          <em className="italic text-gray-800">{children}</em>
                        ),
                        code: ({ children }) => (
                          <code className="bg-gray-200 px-1 py-0.5 rounded text-xs">
                            {children}
                          </code>
                        ),
                      }}
                    >
                      {message.text}
                    </ReactMarkdown>
                  ) : (
                    <span className="inline-block animate-pulse text-gray-400">▍</span>
                  )}
                </div>
              )}

              {/* Source citations for AI answers */}
              {!message.isUser && message.sources && message.sources.length > 0 && (
                <div className="mt-3 pt-2 border-t border-gray-200">
                  <button
                    type="button"
                    onClick={() => toggleSources(message.id)}
                    className="text-xs text-blue-600 hover:text-blue-800 font-medium flex items-center space-x-1"
                  >
                    <span>
                      {expandedSources[message.id] ? "Hide" : "Show"}{" "}
                      {message.sources.length} cited source chunk
                      {message.sources.length === 1 ? "" : "s"}
                    </span>
                    <svg
                      className={`w-3.5 h-3.5 transform transition-transform ${
                        expandedSources[message.id] ? "rotate-180" : ""
                      }`}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M19 9l-7 7-7-7"
                      />
                    </svg>
                  </button>

                  {expandedSources[message.id] && (
                    <div className="mt-2 space-y-2">
                      {message.sources.map((src, sIdx) => (
                        <div
                          key={sIdx}
                          className="bg-white border border-gray-200 rounded p-2 text-xs text-gray-700 shadow-2xs"
                        >
                          <div className="flex justify-between items-center mb-1 text-gray-500 font-mono text-[10px]">
                            <span>Chunk #{src.chunkIndex + 1}</span>
                            <span>Score: {(src.score * 100).toFixed(1)}%</span>
                          </div>
                          <p className="line-clamp-3 whitespace-pre-wrap">{src.text}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <p
                className={`text-[10px] mt-1.5 ${
                  message.isUser ? "text-blue-100" : "text-gray-400"
                }`}
              >
                {message.timestamp.toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex justify-start">
            <div className="bg-gray-50 border border-gray-200 text-gray-900 rounded-lg px-4 py-3 max-w-[80%]">
              <div className="flex items-center space-x-2">
                <div className="animate-spin h-4 w-4 border-2 border-blue-600 border-t-transparent rounded-full"></div>
                <span className="text-sm text-gray-600">
                  Retrieving context & generating answer...
                </span>
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Suggested Questions */}
      {messages.length <= 1 && (documentId || documentText) && !disabled && (
        <div className="px-4 py-2 border-t border-gray-100 bg-gray-50/50">
          <p className="text-xs text-gray-500 mb-2 font-medium">Suggested queries:</p>
          <div className="flex flex-wrap gap-1.5">
            {suggestedQuestions.map((question, index) => (
              <button
                key={index}
                onClick={() => handleSuggestedQuestion(question)}
                className="text-xs bg-white border border-blue-200 text-blue-700 px-2.5 py-1 rounded-full hover:bg-blue-50 transition-colors text-left"
                disabled={isLoading}
              >
                {question}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Input Area */}
      <div className="p-4 border-t border-gray-200">
        <form onSubmit={handleSubmit} className="flex space-x-2">
          <input
            type="text"
            value={currentQuestion}
            onChange={(e) => setCurrentQuestion(e.target.value)}
            placeholder={
              disabled
                ? "Upload a document first..."
                : "Ask a question about the document..."
            }
            className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:bg-gray-100 disabled:text-gray-400"
            disabled={disabled || isLoading}
          />
          <button
            type="submit"
            disabled={disabled || isLoading || !currentQuestion.trim()}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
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
      </div>
    </div>
  );
}