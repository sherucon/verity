"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import "react-pdf/dist/Page/AnnotationLayer.css";

// Set up the PDF.js worker
pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

interface PDFCanvasViewerProps {
  file: string; // URL, object URL, or base64
  fileName?: string;
  totalPages?: number;
  activeCitation?: {
    chunkIndex: number;
    pageNumber?: number;
    snippet?: string;
  } | null;
  onClearCitation?: () => void;
}

export default function PDFCanvasViewer({
  file,
  fileName,
  totalPages = 1,
  activeCitation,
  onClearCitation,
}: PDFCanvasViewerProps) {
  const [numPages, setNumPages] = useState<number>(totalPages || 1);
  const [scale, setScale] = useState<number>(1.1);
  const [activeHighlightPage, setActiveHighlightPage] = useState<number | null>(null);
  const [targetSentences, setTargetSentences] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);

  const onDocumentLoadSuccess = ({ numPages }: { numPages: number }) => {
    setNumPages(numPages);
    setError(null);
  };

  const onDocumentLoadError = (err: Error) => {
    console.error("PDF load error:", err);
    setError("Failed to render PDF visual document.");
  };

  // When activeCitation arrives from chat
  useEffect(() => {
    if (activeCitation) {
      const pageToJump = activeCitation.pageNumber || 1;
      setActiveHighlightPage(pageToJump);

      // Extract continuous sentences / phrases from the cited chunk snippet
      const rawSnippet = (activeCitation.snippet || "").trim();
      const phrases = rawSnippet
        .split(/(?<=[.!?])\s+|\n+/)
        .map((s) => s.trim().toLowerCase().replace(/[^\w\s]/g, " ").replace(/\s+/g, " "))
        .filter((s) => s.length >= 10);

      // Also include 6-word n-grams for robust matching across line-break tokens
      const words = rawSnippet.toLowerCase().replace(/[^\w\s]/g, " ").split(/\s+/).filter(Boolean);
      const ngrams: string[] = [];
      for (let i = 0; i < words.length; i += 4) {
        const slice = words.slice(i, i + 6).join(" ");
        if (slice.length >= 12) {
          ngrams.push(slice);
        }
      }

      setTargetSentences([...phrases, ...ngrams]);

      // 1. Scroll page into view first
      setTimeout(() => {
        const pageElement = document.getElementById(`pdf-page-${pageToJump}`);
        if (pageElement) {
          pageElement.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
        }

        // 2. Scroll directly to the highlighted text mark if present
        setTimeout(() => {
          const markElement = document.querySelector(`#pdf-page-${pageToJump} mark`);
          if (markElement) {
            markElement.scrollIntoView({
              behavior: "smooth",
              block: "center",
            });
          }
        }, 300);
      }, 150);

      // Auto-clear active pulse highlight after 7 seconds
      const timer = setTimeout(() => {
        setActiveHighlightPage(null);
        setTargetSentences([]);
        onClearCitation?.();
      }, 7000);

      return () => clearTimeout(timer);
    }
  }, [activeCitation, onClearCitation]);

  // Zoom helpers
  const zoomIn = () => setScale((prev) => Math.min(prev + 0.2, 2.5));
  const zoomOut = () => setScale((prev) => Math.max(prev - 0.2, 0.6));
  const resetZoom = () => setScale(1.1);

  // In-PDF Text Layer custom renderer returning HTML string with precise clause highlighting
  const renderCustomText = useCallback(
    (page: number, textItem: { str: string; itemIndex: number }): string => {
      const str = textItem.str;
      if (!str || !str.trim()) return str;

      const cleanStr = str.trim().toLowerCase().replace(/[^\w\s]/g, " ").replace(/\s+/g, " ");
      if (cleanStr.length < 3) return str;

      // Handle live in-PDF search
      const cleanSearch = searchQuery.trim().toLowerCase();
      if (cleanSearch && cleanSearch.length >= 2) {
        if (cleanStr.includes(cleanSearch)) {
          return `<mark>${str}</mark>`;
        }
      }

      // Handle citation clause highlight on the target page
      if (activeHighlightPage === page && targetSentences.length > 0) {
        // Check if this text token matches any target sentence/phrase from the cited clause
        const isClauseMatch = targetSentences.some((sentence) => {
          return sentence.includes(cleanStr) || (cleanStr.length >= 15 && cleanStr.includes(sentence));
        });

        if (isClauseMatch) {
          return `<mark>${str}</mark>`;
        }
      }

      return str;
    },
    [searchQuery, activeHighlightPage, targetSentences]
  );

  return (
    <div className="h-full flex flex-col bg-[#171717] text-[#ECECEC] overflow-hidden select-none">
      {/* Top Floating Controls Bar */}
      <div className="px-4 py-2.5 border-b border-[#424242] bg-[#171717] flex flex-wrap items-center justify-between gap-3 z-10">
        <div className="flex items-center space-x-2 min-w-0">
          <span className="text-xs font-semibold text-[#ECECEC] truncate max-w-[180px] sm:max-w-xs">
            {fileName || "Document"}
          </span>
          <span className="text-[#8F8F8F] text-[11px] font-mono">
            ({numPages} {numPages === 1 ? "page" : "pages"})
          </span>
        </div>

        {/* Action Controls */}
        <div className="flex items-center space-x-2">
          {/* Active Citation Status Badge */}
          {activeHighlightPage !== null && (
            <div className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-md text-xs bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse font-medium">
              📍 Highlighting Clause on Page {activeHighlightPage}
            </div>
          )}

          {/* Search inside PDF */}
          <div className="relative hidden md:block">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find in PDF..."
              className="w-32 focus:w-44 transition-all pl-6 pr-2 py-1 text-xs rounded-md bg-[#212121] border border-[#424242] text-[#ECECEC] placeholder-[#8F8F8F] focus:outline-none focus:border-[#8F8F8F]"
            />
            <svg
              className="w-3 h-3 text-[#8F8F8F] absolute left-2 top-2"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-1.5 top-1.5 text-[10px] text-[#8F8F8F] hover:text-[#ECECEC]"
              >
                ✕
              </button>
            )}
          </div>

          {/* Zoom In/Out Buttons */}
          <div className="flex items-center bg-[#212121] border border-[#424242] rounded-lg p-0.5 text-xs font-mono">
            <button
              type="button"
              onClick={zoomOut}
              disabled={scale <= 0.6}
              className="px-2 py-1 hover:bg-[#2F2F2F] text-[#B4B4B4] hover:text-white rounded disabled:opacity-30 cursor-pointer"
              title="Zoom out"
            >
              -
            </button>
            <span
              onClick={resetZoom}
              className="px-2 py-1 text-[#ECECEC] cursor-pointer hover:text-white"
              title="Reset Zoom"
            >
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              onClick={zoomIn}
              disabled={scale >= 2.5}
              className="px-2 py-1 hover:bg-[#2F2F2F] text-[#B4B4B4] hover:text-white rounded disabled:opacity-30 cursor-pointer"
              title="Zoom in"
            >
              +
            </button>
          </div>
        </div>
      </div>

      {/* Main Canvas Scroll Area */}
      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto overflow-x-auto p-4 sm:p-6 bg-[#171717] flex flex-col items-center space-y-6"
      >
        {error ? (
          <div className="text-center py-16 text-red-400 text-xs">
            <p>{error}</p>
          </div>
        ) : (
          <Document
            file={file}
            onLoadSuccess={onDocumentLoadSuccess}
            onLoadError={onDocumentLoadError}
            loading={
              <div className="flex flex-col items-center justify-center py-20 space-y-3">
                <div className="animate-spin h-6 w-6 border-2 border-blue-400 border-t-transparent rounded-full"></div>
                <span className="text-xs text-[#8F8F8F]">Rendering visual PDF pages...</span>
              </div>
            }
            className="flex flex-col items-center space-y-6"
          >
            {Array.from(new Array(numPages), (_, index) => {
              const pageNumber = index + 1;

              return (
                <div
                  key={`pdf-page-container-${pageNumber}`}
                  id={`pdf-page-${pageNumber}`}
                  className="relative rounded-xl overflow-hidden shadow-2xl transition-all duration-300 ring-1 ring-[#424242] hover:ring-[#8F8F8F]"
                >
                  {/* Page Number Label */}
                  <div className="absolute top-2 right-2 z-20 bg-[#171717]/80 backdrop-blur-xs text-[10px] text-[#8F8F8F] px-2 py-0.5 rounded border border-[#424242] font-mono pointer-events-none">
                    Page {pageNumber} of {numPages}
                  </div>

                  <Page
                    pageNumber={pageNumber}
                    scale={scale}
                    renderTextLayer={true}
                    renderAnnotationLayer={false}
                    customTextRenderer={(textItem) => renderCustomText(pageNumber, textItem)}
                    className="bg-white"
                  />
                </div>
              );
            })}
          </Document>
        )}
      </div>
    </div>
  );
}
