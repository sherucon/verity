import { DocumentChunk } from "./types";

interface ChunkOptions {
  maxChunkSize?: number; // target max characters (~750 tokens)
  chunkOverlap?: number; // overlap in characters (~150 tokens)
  minChunkSize?: number; // minimum characters per chunk
}

const DEFAULT_OPTIONS: Required<ChunkOptions> = {
  maxChunkSize: 2500, // ~600-750 tokens
  chunkOverlap: 400, // ~100 tokens
  minChunkSize: 100,
};

/**
 * Splits document text into overlapping semantic chunks
 */
export function chunkDocumentText(
  text: string,
  options?: ChunkOptions
): DocumentChunk[] {
  const { maxChunkSize, chunkOverlap, minChunkSize } = {
    ...DEFAULT_OPTIONS,
    ...options,
  };

  const cleanText = text.trim();
  if (!cleanText) return [];

  // If text is short, return a single chunk
  if (cleanText.length <= maxChunkSize) {
    return [
      {
        id: "chunk-0",
        chunkIndex: 0,
        text: cleanText,
        charStart: 0,
        charEnd: cleanText.length,
        tokenCountEstimate: Math.ceil(cleanText.length / 4),
      },
    ];
  }

  // Split into paragraphs / sections
  const paragraphs = cleanText.split(/\n\s*\n/);
  const chunks: DocumentChunk[] = [];

  let currentChunkText = "";
  let currentChunkStart = 0;
  let chunkIndex = 0;

  for (let i = 0; i < paragraphs.length; i++) {
    const paragraph = paragraphs[i].trim();
    if (!paragraph) continue;

    // If adding this paragraph exceeds maxChunkSize and currentChunk is not empty
    if (
      currentChunkText.length > 0 &&
      currentChunkText.length + paragraph.length + 2 > maxChunkSize
    ) {
      if (currentChunkText.length >= minChunkSize) {
        chunks.push({
          id: `chunk-${chunkIndex}`,
          chunkIndex: chunkIndex,
          text: currentChunkText.trim(),
          charStart: currentChunkStart,
          charEnd: currentChunkStart + currentChunkText.length,
          tokenCountEstimate: Math.ceil(currentChunkText.length / 4),
        });
        chunkIndex++;

        // Keep overlap from the end of currentChunk
        const overlapText = currentChunkText.slice(-chunkOverlap);
        currentChunkStart = currentChunkStart + currentChunkText.length - overlapText.length;
        currentChunkText = overlapText + "\n\n" + paragraph;
        continue;
      }
    }

    // If a single paragraph is larger than maxChunkSize, split by sentence or sliding window
    if (paragraph.length > maxChunkSize) {
      if (currentChunkText.length > 0) {
        chunks.push({
          id: `chunk-${chunkIndex}`,
          chunkIndex: chunkIndex,
          text: currentChunkText.trim(),
          charStart: currentChunkStart,
          charEnd: currentChunkStart + currentChunkText.length,
          tokenCountEstimate: Math.ceil(currentChunkText.length / 4),
        });
        chunkIndex++;
        currentChunkText = "";
      }

      // Break large paragraph into sentence-based chunks
      const sentences = paragraph.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || [paragraph];
      let subChunkText = "";
      let subChunkStart = currentChunkStart;

      for (const sentence of sentences) {
        if (
          subChunkText.length > 0 &&
          subChunkText.length + sentence.length > maxChunkSize
        ) {
          chunks.push({
            id: `chunk-${chunkIndex}`,
            chunkIndex: chunkIndex,
            text: subChunkText.trim(),
            charStart: subChunkStart,
            charEnd: subChunkStart + subChunkText.length,
            tokenCountEstimate: Math.ceil(subChunkText.length / 4),
          });
          chunkIndex++;

          const overlapText = subChunkText.slice(-chunkOverlap);
          subChunkStart = subChunkStart + subChunkText.length - overlapText.length;
          subChunkText = overlapText + " " + sentence;
        } else {
          subChunkText += (subChunkText ? " " : "") + sentence;
        }
      }

      if (subChunkText.trim().length >= minChunkSize) {
        currentChunkText = subChunkText;
      } else {
        currentChunkText = "";
      }
      continue;
    }

    // Normal paragraph append
    currentChunkText += (currentChunkText ? "\n\n" : "") + paragraph;
  }

  // Final remaining chunk
  if (currentChunkText.trim().length > 0) {
    chunks.push({
      id: `chunk-${chunkIndex}`,
      chunkIndex: chunkIndex,
      text: currentChunkText.trim(),
      charStart: currentChunkStart,
      charEnd: currentChunkStart + currentChunkText.length,
      tokenCountEstimate: Math.ceil(currentChunkText.length / 4),
    });
  }

  return chunks;
}
