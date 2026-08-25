"use client";

import { useState, useRef } from "react";
import { ExtractTextResponse } from "@/lib/types";

export interface DocumentMetadata {
  fileName: string;
  totalPages: number;
  chunkCount: number;
}

interface PDFUploadProps {
  onDocumentProcessed: (
    documentId: string,
    text: string,
    summary: string,
    meta: DocumentMetadata
  ) => void;
  isProcessing: boolean;
  setIsProcessing: (processing: boolean) => void;
}

export default function PDFUpload({
  onDocumentProcessed,
  isProcessing,
  setIsProcessing,
}: PDFUploadProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string>("");
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [uploadedMeta, setUploadedMeta] = useState<DocumentMetadata | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  const processDocument = async (file: File) => {
    try {
      setIsProcessing(true);
      setError("");
      setUploadedMeta(null);
      setStatusMessage("Extracting text and indexing document vectors in parallel...");

      // 1. Convert to base64
      const fileBase64 = await convertToBase64(file);

      // 2. Extract text and build vector index
      const ocrResponse = await fetch("/api/extract-text", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ fileBase64, fileName: file.name }),
      });

      if (!ocrResponse.ok) {
        const errorData = await ocrResponse.json().catch(() => ({}));
        throw new Error(errorData.error || `Extraction failed with status: ${ocrResponse.status}`);
      }

      const extractData: ExtractTextResponse = await ocrResponse.json();

      if (!extractData.text || extractData.text.trim().length === 0) {
        throw new Error("No readable text could be extracted from the document.");
      }

      const meta: DocumentMetadata = {
        fileName: file.name,
        totalPages: extractData.totalPages || 1,
        chunkCount: extractData.chunkCount || 1,
      };

      setUploadedMeta(meta);
      setStatusMessage("Streaming AI legal summary...");

      // 3. Summarize document with streaming response
      const summaryResponse = await fetch("/api/summarize", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          documentId: extractData.documentId,
          documentText: extractData.text,
        }),
      });

      if (!summaryResponse.ok) {
        const errorData = await summaryResponse.json().catch(() => ({}));
        throw new Error(errorData.error || `Summarization failed: ${summaryResponse.statusText}`);
      }

      const reader = summaryResponse.body?.getReader();
      let accumulatedSummary = "";

      if (reader) {
        const decoder = new TextDecoder();
        // Immediately reveal chat & summary container
        onDocumentProcessed(extractData.documentId, extractData.text, "", meta);
        setIsProcessing(false);

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          accumulatedSummary += decoder.decode(value, { stream: true });
          onDocumentProcessed(
            extractData.documentId,
            extractData.text,
            accumulatedSummary,
            meta
          );
        }
      } else {
        accumulatedSummary = await summaryResponse.text();
        onDocumentProcessed(
          extractData.documentId,
          extractData.text,
          accumulatedSummary,
          meta
        );
      }

      setStatusMessage("");
    } catch (err) {
      console.error("Document processing error:", err);
      const errorMessage =
        err instanceof Error ? err.message : "Failed to process document";
      setError(errorMessage);
      setStatusMessage("");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFile = (file: File) => {
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("Please upload a valid PDF document.");
      return;
    }

    if (file.size > 20 * 1024 * 1024) {
      setError("File size must be less than 20MB.");
      return;
    }

    processDocument(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);

    const files = e.dataTransfer.files;
    if (files.length > 0) {
      handleFile(files[0]);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      handleFile(files[0]);
    }
  };

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-gray-900">Upload Legal Document</h2>
        <span className="text-xs bg-indigo-50 text-indigo-700 font-medium px-2 py-1 rounded">
          Parallel RAG + Real-time Streaming
        </span>
      </div>

      <div
        className={`border-2 border-dashed rounded-lg p-8 text-center transition-colors ${
          isDragging
            ? "border-blue-400 bg-blue-50"
            : "border-gray-300 hover:border-gray-400"
        } ${isProcessing ? "opacity-50 pointer-events-none" : ""}`}
        onDrop={handleDrop}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setIsDragging(false);
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          onChange={handleFileInput}
          className="hidden"
          disabled={isProcessing}
        />

        <div className="space-y-3">
          <div className="mx-auto w-12 h-12 bg-gray-100 rounded-lg flex items-center justify-center">
            <svg
              className="w-6 h-6 text-gray-400"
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

          {isProcessing ? (
            <div className="space-y-2">
              <div className="flex items-center justify-center space-x-2">
                <div className="animate-spin h-4 w-4 border-2 border-blue-600 border-t-transparent rounded-full"></div>
                <span className="text-sm font-medium text-gray-700">
                  {statusMessage || "Processing document..."}
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-gray-600">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-blue-600 hover:text-blue-500 font-medium"
                >
                  Click to upload
                </button>{" "}
                or drag and drop
              </p>
              <p className="text-xs text-gray-500">PDF files up to 20MB</p>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-md">
          <p className="text-sm text-red-600">{error}</p>
        </div>
      )}

      {uploadedMeta && !error && (
        <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-md flex items-center justify-between">
          <div className="flex items-center space-x-2 text-sm text-emerald-800 font-medium">
            <svg className="w-4 h-4 text-emerald-600" fill="currentColor" viewBox="0 0 20 20">
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                clipRule="evenodd"
              />
            </svg>
            <span className="truncate max-w-[200px] sm:max-w-xs">{uploadedMeta.fileName}</span>
          </div>
          <div className="flex space-x-2 text-xs text-emerald-700">
            <span className="bg-emerald-100 px-2 py-0.5 rounded font-mono">
              {uploadedMeta.totalPages} {uploadedMeta.totalPages === 1 ? "page" : "pages"}
            </span>
            <span className="bg-emerald-100 px-2 py-0.5 rounded font-mono">
              {uploadedMeta.chunkCount} vector {uploadedMeta.chunkCount === 1 ? "chunk" : "chunks"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}