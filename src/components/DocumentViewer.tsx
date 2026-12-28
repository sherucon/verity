"use client";

import dynamic from "next/dynamic";
import { useState, useMemo, useEffect } from "react";
import { DocumentChunk } from "@/lib/types";
import ErrorBoundary from "./ErrorBoundary";
import { FileTextIcon } from "./icons";

// Dynamically import PDFCanvasViewer with SSR disabled since pdfjs requires browser window/canvas
const PDFCanvasViewer = dynamic(() => import("./PDFCanvasViewer"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full flex-col items-center justify-center space-y-3 bg-sidebar">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      <span className="text-xs text-text-muted">Loading document viewer...</span>
    </div>
  ),
});

interface DocumentViewerProps {
  documentId: string;
  documentText: string;
  chunks: DocumentChunk[];
  totalPages: number;
  fileName: string;
  pdfDataUrl?: string;
  activeChunkIndex: number | null;
  onClearActiveChunk?: () => void;
  onNewDocument?: () => void;
  onBackToChat?: () => void;
}

export default function DocumentViewer({
  documentId,
  documentText,
  chunks,
  totalPages,
  fileName,
  pdfDataUrl,
  activeChunkIndex,
  onClearActiveChunk,
  onNewDocument,
  onBackToChat,
}: DocumentViewerProps) {
  const [viewMode, setViewMode] = useState<"pdf" | "text">("pdf");
  const [viewerKey, setViewerKey] = useState(0);

  useEffect(() => {
    if (viewMode !== "text" || activeChunkIndex === null) return;
    const element = document.getElementById(`chunk-${activeChunkIndex}`);
    if (!element) return;
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollIntoView({
      behavior: reducedMotion ? "auto" : "smooth",
      block: "center",
    });
  }, [viewMode, activeChunkIndex]);

  // Compute active citation payload when user clicks a citation in chat
  const activeCitation = useMemo(() => {
    if (activeChunkIndex === null || activeChunkIndex === undefined) return null;
    const targetChunk = chunks.find((c) => c.chunkIndex === activeChunkIndex) || chunks[activeChunkIndex];
    if (!targetChunk) return null;

    return {
      chunkIndex: targetChunk.chunkIndex,
      pageNumber: targetChunk.pageNumber || 1,
      snippet: targetChunk.text,
    };
  }, [activeChunkIndex, chunks]);

  if (!documentId && !documentText && !pdfDataUrl) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-sidebar p-8 text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-border bg-bg text-text-muted shadow-sm">
          <FileTextIcon size={30} />
        </div>
        <h3 className="mb-1 text-base font-semibold text-text-main">
          Document viewer
        </h3>
        <p className="max-w-xs text-xs leading-relaxed text-text-muted">
          Upload a legal agreement to read its pages alongside precise clause highlights.
        </p>
      </div>
    );
  }

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-sidebar text-text-main">
      {/* If PDF data URL is available, render visual canvas viewer */}
      {pdfDataUrl && viewMode === "pdf" ? (
        <ErrorBoundary
          key={viewerKey}
          fallback={
            <div className="flex h-full flex-col items-center justify-center bg-sidebar p-6 text-center">
              <div className="w-full max-w-md rounded-card border border-danger/30 bg-surface p-6">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-danger/30 bg-danger/10 text-danger">
                  <FileTextIcon size={22} />
                </div>
                <h3 className="text-base font-semibold text-text-main">
                  The document viewer ran into a problem
                </h3>
                <p className="mt-2 text-body leading-relaxed text-text-secondary">
                  Your document, summary, and chat are still available. Try the
                  viewer again or switch to the text view.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setViewerKey((prev) => prev + 1)}
                    className="inline-flex min-h-11 items-center rounded-lg bg-accent px-3 text-meta font-semibold text-accent-foreground transition-colors hover:bg-accent-strong sm:min-h-9 cursor-pointer"
                  >
                    Retry viewer
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("text")}
                    className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface-elevated px-3 text-meta text-text-main transition-colors hover:bg-hover sm:min-h-9 cursor-pointer"
                  >
                    Open text view
                  </button>
                  {onNewDocument && (
                    <button
                      type="button"
                      onClick={onNewDocument}
                      className="inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-meta text-text-secondary transition-colors hover:bg-hover hover:text-text-main sm:min-h-9 cursor-pointer"
                    >
                      New document
                    </button>
                  )}
                </div>
              </div>
            </div>
          }
        >
          <PDFCanvasViewer
            file={pdfDataUrl}
            fileName={fileName}
            totalPages={totalPages}
            activeCitation={activeCitation}
            onClearCitation={onClearActiveChunk}
            onOpenTextView={() => setViewMode("text")}
            onNewDocument={onNewDocument}
            onBackToChat={onBackToChat}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
          />
        </ErrorBoundary>
      ) : (
        <div className="h-full flex flex-col bg-sidebar overflow-hidden">
          {/* Text View Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-sidebar px-3 py-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {onBackToChat && (
                <button
                  type="button"
                  onClick={onBackToChat}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs text-text-secondary transition-colors hover:bg-hover hover:text-text-main lg:hidden cursor-pointer"
                >
                  Back to chat
                </button>
              )}
              <span
                className="min-w-0 truncate text-xs font-medium text-text-secondary"
                title={fileName}
              >
                {fileName}
              </span>
            </div>
            <div
              role="group"
              aria-label="Document view"
              className="inline-flex rounded-lg border border-border bg-bg p-0.5 text-meta"
            >
              <button
                type="button"
                onClick={() => pdfDataUrl && setViewMode("pdf")}
                disabled={!pdfDataUrl}
                aria-pressed={false}
                className="inline-flex min-h-11 items-center rounded-md px-2.5 text-text-secondary transition-colors hover:text-text-main disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-7 cursor-pointer"
              >
                PDF
              </button>
              <button
                type="button"
                onClick={() => setViewMode("text")}
                aria-pressed={true}
                className="inline-flex min-h-11 items-center rounded-md bg-surface px-2.5 text-text-main transition-colors sm:min-h-7 cursor-pointer"
              >
                Text
              </button>
            </div>
          </div>

          <div className="scroll-area flex-1 overflow-y-auto p-6 space-y-4 max-w-3xl mx-auto">
            {chunks.map((chunk) => {
              const isHighlighted = activeChunkIndex === chunk.chunkIndex;
              return (
                <div
                  key={chunk.id || `chunk-${chunk.chunkIndex}`}
                  id={`chunk-${chunk.chunkIndex}`}
                  className={`rounded-xl border p-4 transition-colors ${
                    isHighlighted
                      ? "border-evidence-line bg-surface"
                      : "border-transparent bg-bg/60 hover:border-border/70 hover:bg-bg"
                  }`}
                >
                  <p className="text-sm text-text-main whitespace-pre-wrap leading-relaxed select-text font-sans">
                    {chunk.text}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
