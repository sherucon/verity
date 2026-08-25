export interface DocumentChunk {
  id: string;
  chunkIndex: number;
  text: string;
  charStart: number;
  charEnd: number;
  tokenCountEstimate: number;
  pageNumber: number;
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
}

export interface ChatHistoryMessage {
  role: "user" | "assistant";
  content: string;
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
