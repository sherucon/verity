"use client";

import dynamic from "next/dynamic";
import { useState, useMemo } from "react";
import { DocumentChunk } from "@/lib/types";

// Dynamically import PDFCanvasViewer with SSR disabled since pdfjs requires browser window/canvas
const PDFCanvasViewer = dynamic(() => import("./PDFCanvasViewer"), {
  ssr: false,
  loading: () => (
    <div className="h-full flex flex-col items-center justify-center bg-[#171717] space-y-3">
      <div className="animate-spin h-6 w-6 border-2 border-blue-400 border-t-transparent rounded-full"></div>
      <span className="text-xs text-[#8F8F8F]">Initializing visual PDF canvas...</span>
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
}: DocumentViewerProps) {
  const [viewMode, setViewMode] = useState<"pdf" | "text">("pdf");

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
      <div className="h-full flex flex-col items-center justify-center p-8 bg-[#171717] text-center select-none border-l border-[#424242]">
        <div className="w-16 h-16 rounded-2xl bg-[#212121] border border-[#424242] flex items-center justify-center mb-4 shadow-sm">
          <svg
            className="w-8 h-8 text-[#8F8F8F]"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
            />
          </svg>
        </div>
        <h3 className="text-base font-semibold text-[#ECECEC] mb-1">
          Visual PDF Document Inspector
        </h3>
        <p className="text-xs text-[#8F8F8F] max-w-xs leading-relaxed">
          Upload a legal agreement on the left. The full visual PDF will render here side-by-side with real-time in-PDF citation highlights.
        </p>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-[#171717] text-[#ECECEC] border-l border-[#424242] overflow-hidden relative">
      {/* If PDF data URL is available, render visual canvas viewer */}
      {pdfDataUrl && viewMode === "pdf" ? (
        <PDFCanvasViewer
          file={pdfDataUrl}
          fileName={fileName}
          totalPages={totalPages}
          activeCitation={activeCitation}
          onClearCitation={onClearActiveChunk}
        />
      ) : (
        <div className="h-full flex flex-col bg-[#171717] overflow-hidden">
          {/* Fallback Text View Header */}
          <div className="px-4 py-3 border-b border-[#424242] flex items-center justify-between bg-[#171717]">
            <span className="text-xs font-semibold text-[#ECECEC]">{fileName} (Text View)</span>
            {pdfDataUrl && (
              <button
                type="button"
                onClick={() => setViewMode("pdf")}
                className="text-xs px-2.5 py-1 bg-[#2F2F2F] hover:bg-[#343434] text-[#ECECEC] rounded-md border border-[#424242] cursor-pointer"
              >
                Switch to Visual PDF
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-4 max-w-3xl mx-auto">
            {chunks.map((chunk) => {
              const isHighlighted = activeChunkIndex === chunk.chunkIndex;
              return (
                <div
                  key={chunk.id || `chunk-${chunk.chunkIndex}`}
                  id={`chunk-${chunk.chunkIndex}`}
                  className={`rounded-xl p-4 transition-all duration-500 ${
                    isHighlighted
                      ? "bg-[#2F2F2F] border-l-4 border-amber-400 ring-2 ring-amber-400/40 shadow-xl"
                      : "bg-[#212121]/60 hover:bg-[#212121] border border-transparent hover:border-[#424242]/70"
                  }`}
                >
                  <p className="text-sm text-[#ECECEC] whitespace-pre-wrap leading-relaxed select-text font-sans">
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
