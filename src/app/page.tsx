"use client";

import { useState } from "react";
import PDFUpload, { DocumentMetadata } from "@/components/PDFUpload";
import DocumentSummary from "@/components/DocumentSummary";
import ChatInterface from "@/components/ChatInterface";

export default function Home() {
  const [documentId, setDocumentId] = useState<string>("");
  const [documentText, setDocumentText] = useState<string>("");
  const [summary, setSummary] = useState<string>("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [metadata, setMetadata] = useState<DocumentMetadata | null>(null);

  const handleDocumentProcessed = (
    docId: string,
    text: string,
    documentSummary: string,
    meta: DocumentMetadata
  ) => {
    setDocumentId(docId);
    setDocumentText(text);
    setSummary(documentSummary);
    setMetadata(meta);
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* Header */}
      <header className="bg-white shadow-2xs border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold text-lg shadow-xs">
                V
              </div>
              <h1 className="text-2xl font-bold text-gray-900 tracking-tight">
                Verity
              </h1>
              <span className="text-xs bg-blue-100 text-blue-800 font-semibold px-2 py-0.5 rounded-full">
                AI Legal Analyzer
              </span>
            </div>
            <p className="text-gray-500 text-sm mt-0.5">
              Instant PDF legal document summarization and vector-grounded Q&A
            </p>
          </div>

          <div className="flex items-center space-x-2 text-xs text-gray-500">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gray-100 font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              OpenRouter + Local RAG
            </span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Left Column - Upload and Summary */}
          <div className="space-y-6">
            <PDFUpload
              onDocumentProcessed={handleDocumentProcessed}
              isProcessing={isProcessing}
              setIsProcessing={setIsProcessing}
            />

            {summary && (
              <DocumentSummary
                summary={summary}
                isLoading={isProcessing}
                metadata={metadata}
              />
            )}
          </div>

          {/* Right Column - Chat Interface */}
          <div className="lg:sticky lg:top-8 lg:h-fit">
            <ChatInterface
              documentId={documentId}
              documentText={documentText}
              disabled={!documentId && !documentText}
            />
          </div>
        </div>
      </main>
    </div>
  );
}