import { DocumentChunk, DocumentRecord, EmbeddedChunk, SearchResult } from "./types";

const MAX_DOCUMENTS = 100;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MIN_DENSE_SCORE = 0.25;
const RRF_K = 60;

const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "but", "if", "then", "of", "to", "in", "on",
  "at", "for", "with", "by", "from", "as", "is", "are", "was", "were", "be",
  "been", "being", "do", "does", "did", "what", "which", "who", "whom", "whose",
  "when", "where", "why", "how", "this", "that", "these", "those", "it", "its",
  "their", "there", "here", "can", "could", "should", "would", "will", "may",
  "might", "must", "i", "you", "we", "they", "he", "she", "me", "us", "them",
  "my", "your", "our", "please", "tell", "explain", "about", "into", "over",
  "under", "between", "within", "during", "after", "before", "any", "all",
  "each", "other", "such", "than", "also", "not", "no", "yes", "section",
  "sections", "clause", "clauses", "document", "contract", "agreement", "look",
]);

function tokenizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(/\s+/)
    .filter((token) => {
      if (STOPWORDS.has(token)) return false;
      if (token.length >= 2) return true;
      return /\d/.test(token);
    });
}

function tokenMatches(queryToken: string, chunkToken: string): boolean {
  if (queryToken === chunkToken) return true;
  if (Math.min(queryToken.length, chunkToken.length) < 3) return false;
  return (
    chunkToken.startsWith(queryToken) || queryToken.startsWith(chunkToken)
  );
}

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

function scoreBm25(chunks: EmbeddedChunk[], queryTokens: string[]): number[] {
  const docsTokens = chunks.map((chunk) =>
    tokenizeWords(
      [chunk.sectionTitle || "", chunk.clauseNumber || "", chunk.text].join(" ")
    )
  );
  const totalLen = docsTokens.reduce((sum, tokens) => sum + tokens.length, 0);
  const avgLen = totalLen / Math.max(chunks.length, 1) || 1;
  const N = chunks.length;
  const scores = new Array<number>(chunks.length).fill(0);
  if (queryTokens.length === 0) return scores;

  for (const queryToken of queryTokens) {
    let df = 0;
    for (const tokens of docsTokens) {
      if (tokens.some((token) => tokenMatches(queryToken, token))) df++;
    }
    if (df === 0) continue;

    const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
    for (let i = 0; i < chunks.length; i++) {
      const tokens = docsTokens[i];
      if (tokens.length === 0) continue;
      let tf = 0;
      for (const token of tokens) {
        if (tokenMatches(queryToken, token)) tf++;
      }
      if (tf === 0) continue;
      const k1 = 1.2;
      const b = 0.75;
      scores[i] +=
        idf *
        ((tf * (k1 + 1)) /
          (tf + k1 * (1 - b + (b * tokens.length) / avgLen)));
    }
  }

  return scores;
}

/**
 * Hybrid retrieval over the clause graph: dense embeddings + BM25 lexical
 * matching fused with RRF, defined-term and section-number boosts, plus 1-hop
 * cross-reference expansion for context. Returned results stay atomic so
 * citations highlight only the cited clause.
 */
export function searchDocument(
  documentId: string,
  queryText: string,
  queryEmbedding: number[] | null,
  topK = 5
): SearchResult[] {
  const doc = getDocument(documentId);
  if (!doc || doc.chunks.length === 0) {
    return [];
  }

  const chunks = doc.chunks;
  const queryTokens = tokenizeWords(queryText);

  const denseScores = new Array<number>(chunks.length).fill(0);
  const hasDense = Boolean(queryEmbedding && queryEmbedding.length > 0);
  if (hasDense && queryEmbedding) {
    chunks.forEach((chunk, idx) => {
      if (chunk.embedding && chunk.embedding.length > 0) {
        denseScores[idx] = cosineSimilarity(queryEmbedding, chunk.embedding);
      }
    });
  }

  const lexicalScores = scoreBm25(chunks, queryTokens);
  const fused = new Array<number>(chunks.length).fill(0);

  const denseOrder = chunks
    .map((_, idx) => idx)
    .filter((idx) => hasDense && denseScores[idx] >= MIN_DENSE_SCORE)
    .sort((a, b) => denseScores[b] - denseScores[a]);
  denseOrder.forEach((idx, rank) => {
    fused[idx] += 1 / (RRF_K + rank + 1);
  });

  const lexicalOrder = chunks
    .map((_, idx) => idx)
    .filter((idx) => lexicalScores[idx] > 0)
    .sort((a, b) => lexicalScores[b] - lexicalScores[a]);
  lexicalOrder.forEach((idx, rank) => {
    fused[idx] += 1 / (RRF_K + rank + 1);
  });

  // Defined-term lookup: questions about a defined term pull its definition node.
  const asksDefinition =
    /\b(?:define|defines|defined|definition|mean|means|meaning)\b/i.test(
      queryText
    );
  chunks.forEach((chunk, idx) => {
    for (const term of chunk.definedTerms || []) {
      const termTokens = tokenizeWords(term);
      if (termTokens.length === 0) continue;
      const matched = termTokens.filter((tt) =>
        queryTokens.some((qt) => tokenMatches(qt, tt))
      ).length;
      if (matched !== termTokens.length) continue;
      const allQueryTokensAreTerm =
        queryTokens.length > 0 &&
        queryTokens.every((qt) =>
          termTokens.some((tt) => tokenMatches(qt, tt))
        );
      if (asksDefinition || allQueryTokensAreTerm) {
        fused[idx] += 0.1;
      }
    }
  });

  // Explicit section/clause references in the query.
  const sectionRefs = new Set<string>();
  for (const match of queryText.matchAll(
    /\b(?:sections?|clauses?|§)\s*(\d+(?:\.\d+)?)/gi
  )) {
    sectionRefs.add(match[1]);
  }
  for (const match of queryText.matchAll(/\b\d+\.\d+\b/g)) {
    sectionRefs.add(match[0]);
  }
  if (sectionRefs.size > 0) {
    chunks.forEach((chunk, idx) => {
      const clause = chunk.clauseNumber;
      const section = chunk.sectionNumber;
      for (const ref of sectionRefs) {
        if (clause === ref) {
          fused[idx] += 0.1;
        } else if (section === ref) {
          fused[idx] += 0.04;
        } else if (clause && ref.includes(".") && clause.startsWith(ref + ".")) {
          fused[idx] += 0.06;
        }
      }
    });
  }

  const ranked = chunks
    .map((_, idx) => idx)
    .filter((idx) => fused[idx] > 0)
    .sort((a, b) => fused[b] - fused[a]);

  if (ranked.length === 0) return [];

  const selected = ranked.slice(0, topK);
  const chosen = new Set(selected);
  const expanded = [...selected];

  // Graph expansion: pull 1-hop cross-referenced clauses into context.
  const MAX_EXPANDED = topK + 2;
  for (const idx of selected) {
    if (expanded.length >= MAX_EXPANDED) break;
    for (const ref of chunks[idx].crossRefs || []) {
      if (expanded.length >= MAX_EXPANDED) break;
      const targetIdx = chunks.findIndex(
        (chunk, ci) =>
          !chosen.has(ci) &&
          (chunk.clauseNumber === ref || chunk.sectionNumber === ref)
      );
      if (targetIdx !== -1) {
        chosen.add(targetIdx);
        expanded.push(targetIdx);
      }
    }
  }

  return expanded.map((idx) => {
    const chunk = chunks[idx];
    return {
      chunkIndex: chunk.chunkIndex,
      text: chunk.text,
      score: hasDense ? Math.max(denseScores[idx], fused[idx]) : fused[idx],
      pageNumber: chunk.pageNumber || 1,
      clauseNumber: chunk.clauseNumber,
      sectionNumber: chunk.sectionNumber,
      sectionTitle: chunk.sectionTitle,
    };
  });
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
