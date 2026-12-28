export interface DocumentChunk {
  id: string;
  chunkIndex: number;
  text: string;
  charStart: number;
  charEnd: number;
  tokenCountEstimate: number;
  pageNumber: number;
  clauseNumber?: string;
  sectionNumber?: string;
  sectionTitle?: string;
  crossRefs?: string[];
  definedTerms?: string[];
  metadata?: Record<string, unknown>;
}

export interface EmbeddedChunk extends DocumentChunk {
  embedding: number[];
}

export interface DocumentRecord {
  documentId: string;
  fileName?: string;
  fullText: string;
  chunks: EmbeddedChunk[];
  totalPages: number;
  createdAt: number;
  lastAccessedAt: number;
}

export interface SearchResult {
  chunkIndex: number;
  text: string;
  score: number;
  pageNumber?: number;
  clauseNumber?: string;
  sectionNumber?: string;
  sectionTitle?: string;
}

export interface ChatHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

export interface PrivacySettings {
  profile: "standard" | "strict";
  engine?: "builtin" | "rehydra";
  customTerms: string[];
  allowTerms: string[];
}

export interface PrivacyModelStatus {
  downloaded: boolean;
  status: "idle" | "downloading" | "ready" | "error";
  percent: number | null;
  bytesDownloaded: number;
  totalBytes: number | null;
  file: string | null;
  error: string | null;
  modelSize: string;
}

export interface ChatMessageRecord {
  id: string;
  text: string;
  isUser: boolean;
  timestamp: number;
  sources?: SearchResult[];
  isError?: boolean;
}

export interface LocalSessionSummary {
  id: string;
  title: string;
  fileName: string;
  createdAt: number;
  updatedAt: number;
  lastMessageAt: number;
  totalPages: number;
  messageCount: number;
  summaryPreview: string;
}

export interface LocalSession {
  id: string;
  schemaVersion: number;
  chunkerVersion: string;
  title: string;
  fileName: string;
  createdAt: number;
  updatedAt: number;
  pdfBytes: ArrayBuffer;
  documentText: string;
  chunks: DocumentChunk[];
  totalPages: number;
  summary: string;
  messages: ChatMessageRecord[];
  activeChunkIndex: number | null;
  privacy: PrivacySettings;
}

export interface ExtractTextResponse {
  documentId: string;
  text: string;
  totalPages: number;
  chunkCount: number;
  chunks?: DocumentChunk[];
  error?: string;
}

export interface SummarizeResponse {
  summary: string;
  error?: string;
}

export interface AskResponse {
  answer: string;
  sources?: SearchResult[];
  error?: string;
}
