"use client";

import { useState, useRef } from "react";
import ChatInterface from "@/components/ChatInterface";
import DocumentViewer from "@/components/DocumentViewer";
import { DocumentChunk, ExtractTextResponse } from "@/lib/types";

export default function Home() {
  const [documentId, setDocumentId] = useState<string>("");
  const [documentText, setDocumentText] = useState<string>("");
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);
  const [summary, setSummary] = useState<string>("");
  const [totalPages, setTotalPages] = useState<number>(1);
  const [fileName, setFileName] = useState<string>("");
  const [pdfDataUrl, setPdfDataUrl] = useState<string>("");
  const [activeChunkIndex, setActiveChunkIndex] = useState<number | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);

  const dragCounter = useRef(0);

  const convertToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const result = reader.result as string;
        const base64 = result.split(",")[1];
        resolve(base64);
      };
      reader.onerror = (error) => reject(error);
    });
  };

  const handleUploadFile = async (file: File) => {
    if (
      file.type !== "application/pdf" &&
      !file.name.toLowerCase().endsWith(".pdf")
    ) {
      setErrorMessage("Please upload a valid PDF document.");
      return;
    }

    if (file.size > 20 * 1024 * 1024) {
      setErrorMessage("File size must be less than 20MB.");
      return;
    }

    try {
      setIsUploading(true);
      setErrorMessage("");
      setStatusMessage("Extracting text and indexing document vectors...");

      // 1. Create native object URL for preview
      const objectUrl = URL.createObjectURL(file);
      setPdfDataUrl(objectUrl);
      setFileName(file.name);

      // 2. Convert base64
      const fileBase64 = await convertToBase64(file);

      // 3. Extract text & vectors
      const extractResponse = await fetch("/api/extract-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileBase64, fileName: file.name }),
      });

      if (!extractResponse.ok) {
        const err = await extractResponse.json().catch(() => ({}));
        throw new Error(
          err.error ||
            `Extraction failed with status: ${extractResponse.status}`
        );
      }

      const extractData: ExtractTextResponse = await extractResponse.json();

      setDocumentId(extractData.documentId);
      setDocumentText(extractData.text);
      setChunks(extractData.chunks || []);
      setTotalPages(extractData.totalPages || 1);
      setSummary(""); // reset summary

      setStatusMessage("Analyzing document and generating executive summary...");

      // 4. Stream summarize directly into chat
      try {
        const summaryResponse = await fetch("/api/summarize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            documentId: extractData.documentId,
            documentText: extractData.text,
          }),
        });

        if (summaryResponse.ok) {
          const reader = summaryResponse.body?.getReader();
          let accumulatedSummary = "";

          if (reader) {
            const decoder = new TextDecoder();
            setIsUploading(false);
            setStatusMessage("");

            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              accumulatedSummary += decoder.decode(value, { stream: true });
              setSummary(accumulatedSummary);
            }
          } else {
            accumulatedSummary = await summaryResponse.text();
            setSummary(accumulatedSummary);
          }
        } else {
          const err = await summaryResponse.json().catch(() => ({}));
          console.warn("Summary generation warning:", err);
          setSummary(
            "Document successfully indexed. (Automatic summary was skipped due to provider rate limit). You can now ask questions about any clause!"
          );
        }
      } catch (sumErr) {
        console.warn("Summary streaming error:", sumErr);
        setSummary(
          "Document successfully indexed. You can now ask questions about any clause or obligation."
        );
      }

      setStatusMessage("");
    } catch (err) {
      console.error("Document upload error:", err);
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to process document"
      );
      setStatusMessage("");
    } finally {
      setIsUploading(false);
    }
  };

  const handleResetDocument = () => {
    setDocumentId("");
    setDocumentText("");
    setChunks([]);
    setSummary("");
    setFileName("");
    setPdfDataUrl("");
    setActiveChunkIndex(null);
    setErrorMessage("");
    setStatusMessage("");
  };

  const handleCitationClick = (chunkIndex: number) => {
    setActiveChunkIndex(chunkIndex);
  };

  // Global Drag and Drop Handlers
  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current += 1;
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      setIsDraggingFile(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current -= 1;
    if (dragCounter.current <= 0) {
      dragCounter.current = 0;
      setIsDraggingFile(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current = 0;
    setIsDraggingFile(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      handleUploadFile(files[0]);
    }
  };

  const isDocumentLoaded = Boolean(documentId || documentText);

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      className="h-screen w-screen flex flex-col bg-[#212121] text-[#ECECEC] overflow-hidden font-sans relative select-none"
    >
      {/* Global Drag & Drop Overlay */}
      {isDraggingFile && (
        <div className="absolute inset-0 z-50 bg-[#171717]/80 backdrop-blur-xs border-4 border-dashed border-[#424242] m-3 rounded-2xl flex flex-col items-center justify-center pointer-events-none transition-all animate-in fade-in duration-150">
          <div className="bg-[#2F2F2F] p-6 rounded-2xl shadow-2xl border border-[#424242] flex flex-col items-center space-y-2 text-center transform scale-105 transition-transform">
            <div className="w-14 h-14 rounded-2xl bg-[#343434] text-[#ECECEC] flex items-center justify-center border border-[#424242]">
              <svg
                className="w-7 h-7 text-blue-400"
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
            </div>
            <p className="font-bold text-[#ECECEC] text-base">
              Drop your legal PDF anywhere
            </p>
            <p className="text-xs text-[#8F8F8F]">
              Instant local text extraction & split-screen document viewer
            </p>
          </div>
        </div>
      )}

      {/* Top Slim Navigation Bar */}
      <header className="h-14 bg-[#171717] border-b border-[#424242] px-4 sm:px-6 flex items-center justify-between z-10 flex-shrink-0">
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-2">
            <span className="font-bold text-[#ECECEC] tracking-tight text-lg">
              Verity
            </span>
          </div>
        </div>

        {/* Middle Document Info */}
        {fileName && isDocumentLoaded && (
          <div className="hidden md:flex items-center space-x-2 px-3 py-1 bg-[#2F2F2F] border border-[#424242] rounded-lg text-xs animate-in fade-in duration-300">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            <span className="font-medium text-[#ECECEC] truncate max-w-xs">
              {fileName}
            </span>
            <span className="text-[#8F8F8F]">•</span>
            <span className="text-[#B4B4B4] font-mono">
              {totalPages} {totalPages === 1 ? "page" : "pages"}
            </span>
          </div>
        )}

        {/* Right Actions */}
        <div className="flex items-center space-x-3">
          {statusMessage && (
            <span className="hidden sm:inline-flex items-center text-xs text-[#B4B4B4] font-medium animate-pulse">
              <div className="animate-spin h-3.5 w-3.5 border-2 border-blue-400 border-t-transparent rounded-full mr-2"></div>
              {statusMessage}
            </span>
          )}

          {isDocumentLoaded && (
            <button
              type="button"
              onClick={handleResetDocument}
              className="text-xs text-[#B4B4B4] hover:text-[#ECECEC] bg-[#2F2F2F] hover:bg-[#343434] border border-[#424242] px-3 py-1.5 rounded-lg transition-colors font-medium cursor-pointer"
            >
              Reset Document
            </button>
          )}
        </div>
      </header>

      {/* Global Error Banner */}
      {errorMessage && (
        <div className="bg-red-950/80 border-b border-red-800/80 px-4 py-2 flex items-center justify-between text-xs text-red-200">
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage("")}
            className="text-red-400 hover:text-red-200 font-bold ml-4"
          >
            ✕
          </button>
        </div>
      )}

      {/* Main Container with Smooth Split Transition */}
      <main className="flex-1 flex overflow-hidden relative bg-[#212121]">
        {/* LEFT CHAT PANE: Expands to full-width when empty, slides to 50% when document loaded */}
        <div
          className={`h-full flex flex-col bg-[#212121] transition-all duration-500 ease-in-out ${
            isDocumentLoaded ? "w-full lg:w-1/2" : "w-full max-w-4xl mx-auto"
          }`}
        >
          <ChatInterface
            documentId={documentId}
            documentText={documentText}
            fileName={fileName}
            summary={summary}
            isSummarizing={isUploading || statusMessage.includes("summary")}
            disabled={!isDocumentLoaded}
            onCitationClick={handleCitationClick}
            onUploadFile={handleUploadFile}
            isUploading={isUploading}
          />
        </div>

        {/* RIGHT DOCUMENT VIEWER PANE: Slides in smoothly from the right on document upload */}
        <div
          className={`h-full flex flex-col bg-[#171717] border-l border-[#424242] transition-all duration-500 ease-in-out ${
            isDocumentLoaded
              ? "w-full lg:w-1/2 translate-x-0 opacity-100"
              : "w-0 lg:w-0 translate-x-full opacity-0 pointer-events-none hidden lg:flex"
          }`}
        >
          {isDocumentLoaded && (
            <DocumentViewer
              documentId={documentId}
              documentText={documentText}
              chunks={chunks}
              totalPages={totalPages}
              fileName={fileName}
              pdfDataUrl={pdfDataUrl}
              activeChunkIndex={activeChunkIndex}
              onClearActiveChunk={() => setActiveChunkIndex(null)}
            />
          )}
        </div>
      </main>
    </div>
  );
}
