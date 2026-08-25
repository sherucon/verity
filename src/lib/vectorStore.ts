import { DocumentChunk, DocumentRecord, EmbeddedChunk, SearchResult } from "./types";

const MAX_DOCUMENTS = 100;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

// Cosine similarity between two vectors
function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (vecA.length !== vecB.length || vecA.length === 0) return 0;

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  if (denominator === 0) return 0;

  return dotProduct / denominator;
}

interface GlobalVectorStore {
  documents: Map<string, DocumentRecord>;
}

// Preserve store across hot reloads in Node.js runtime
const globalStoreKey = Symbol.for("__VERITY_VECTOR_STORE__");
const globalWithStore = globalThis as unknown as {
  [globalStoreKey]?: GlobalVectorStore;
};

if (!globalWithStore[globalStoreKey]) {
  globalWithStore[globalStoreKey] = {
    documents: new Map<string, DocumentRecord>(),
  };
}

const store = globalWithStore[globalStoreKey]!;

/**
 * Prunes expired or excess documents from memory
 */
function pruneStore(ttlMs = DEFAULT_TTL_MS) {
  const now = Date.now();
  const docs = store.documents;

  // 1. Remove expired
  for (const [id, doc] of docs.entries()) {
    if (now - doc.lastAccessedAt > ttlMs) {
      docs.delete(id);
    }
  }

  // 2. If still over capacity, remove oldest accessed
  if (docs.size > MAX_DOCUMENTS) {
    const sorted = Array.from(docs.entries()).sort(
      (a, b) => a[1].lastAccessedAt - b[1].lastAccessedAt
    );
    const toRemove = sorted.slice(0, docs.size - MAX_DOCUMENTS);
    for (const [id] of toRemove) {
      docs.delete(id);
    }
  }
}

/**
 * Stores a document with its chunk embeddings in the vector store
 */
export function storeDocument(
  documentId: string,
  fullText: string,
  chunks: DocumentChunk[],
  embeddings: number[][],
  totalPages = 1,
  fileName?: string
): DocumentRecord {
  pruneStore();

  const embeddedChunks: EmbeddedChunk[] = chunks.map((chunk, idx) => ({
    ...chunk,
    embedding: embeddings[idx] || [],
  }));

  const record: DocumentRecord = {
    documentId,
    fileName,
    fullText,
    chunks: embeddedChunks,
    totalPages,
    createdAt: Date.now(),
    lastAccessedAt: Date.now(),
  };

  store.documents.set(documentId, record);
  return record;
}

/**
 * Retrieves a document record by ID
 */
export function getDocument(documentId: string): DocumentRecord | undefined {
  const doc = store.documents.get(documentId);
  if (doc) {
    doc.lastAccessedAt = Date.now();
  }
  return doc;
}

/**
 * Searches the document chunks using cosine similarity against query embedding
 */
export function searchDocument(
  documentId: string,
  queryEmbedding: number[],
  topK = 5,
  minScore = 0.2
): SearchResult[] {
  const doc = getDocument(documentId);
  if (!doc || doc.chunks.length === 0) {
    return [];
  }

  const scoredChunks: SearchResult[] = [];

  for (const chunk of doc.chunks) {
    if (!chunk.embedding || chunk.embedding.length === 0) continue;

    const score = cosineSimilarity(queryEmbedding, chunk.embedding);
    if (score >= minScore) {
      scoredChunks.push({
        chunkIndex: chunk.chunkIndex,
        text: chunk.text,
        score,
        pageNumber: chunk.pageNumber || 1,
      });
    }
  }

  // Sort by highest similarity score first
  scoredChunks.sort((a, b) => b.score - a.score);

  return scoredChunks.slice(0, topK);
}

/**
 * Deletes a document from the vector store
 */
export function deleteDocument(documentId: string): boolean {
  return store.documents.delete(documentId);
}

/**
 * Gets the total number of indexed documents
 */
export function getIndexedDocumentCount(): number {
  return store.documents.size;
}
