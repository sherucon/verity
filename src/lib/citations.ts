import { DocumentChunk, SearchResult } from "./types";

export interface CitationSource {
  chunkIndex: number;
  text: string;
  pageNumber?: number;
  clauseNumber?: string;
  sectionNumber?: string;
  sectionTitle?: string;
}

export type CitationLookup = Map<number, CitationSource>;

export function buildCitationLookup(
  chunks: DocumentChunk[],
  sources?: SearchResult[]
): CitationLookup {
  const lookup: CitationLookup = new Map();
  for (const source of sources || []) {
    lookup.set(source.chunkIndex, {
      chunkIndex: source.chunkIndex,
      text: source.text,
      pageNumber: source.pageNumber,
      clauseNumber: source.clauseNumber,
      sectionNumber: source.sectionNumber,
      sectionTitle: source.sectionTitle,
    });
  }
  for (const chunk of chunks || []) {
    lookup.set(chunk.chunkIndex, {
      chunkIndex: chunk.chunkIndex,
      text: chunk.text,
      pageNumber: chunk.pageNumber,
      clauseNumber: chunk.clauseNumber,
      sectionNumber: chunk.sectionNumber,
      sectionTitle: chunk.sectionTitle,
    });
  }
  return lookup;
}

export function formatCitationLabel(source: CitationSource | null | undefined): string {
  if (!source) return "Source";
  let reference = "Section";
  if (source.clauseNumber && source.clauseNumber.includes(".")) {
    reference = `§${source.clauseNumber}`;
  } else if (source.sectionNumber) {
    reference = `Section ${source.sectionNumber}`;
  } else if (source.clauseNumber) {
    reference = `Section ${source.clauseNumber}`;
  } else if (source.sectionTitle) {
    reference = source.sectionTitle;
  }
  if (source.pageNumber) {
    return `${reference}, p.${source.pageNumber}`;
  }
  return reference;
}

export function truncateExcerpt(text: string, maxLength = 160): string {
  const normalized = (text || "").replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

export function resolveCitationSource(
  lookup: CitationLookup,
  chunkIndex: number
): CitationSource | undefined {
  return lookup.get(chunkIndex);
}

/**
 * Converts model citation markers into markdown links that the legal markdown
 * renderer turns into legal citation chips. When convertSectionRefs is true,
 * summary references like [Section 3.1] are resolved against the clause graph.
 */
export function prepareLegalText(
  text: string,
  lookup: CitationLookup,
  options?: { convertSectionRefs?: boolean }
): string {
  let output = text;

  if (options?.convertSectionRefs) {
    output = output.replace(
      /\[(?:Section|§)\s*(\d+(?:\.\d+)?)\]/gi,
      (_match, sectionRef: string) => {
        let match: CitationSource | undefined;
        for (const source of lookup.values()) {
          if (source.clauseNumber === sectionRef) {
            match = source;
            break;
          }
        }
        if (!match) {
          for (const source of lookup.values()) {
            if (source.sectionNumber === sectionRef) {
              match = source;
              break;
            }
          }
        }
        return match
          ? `[cite:${match.chunkIndex + 1}]`
          : "[source unavailable](#unresolved)";
      }
    );
  }

  output = output
    .replace(/\|\s*\|\s*/g, "|\n| ")
    .replace(/\[cite:\s*(\d+)\]/gi, " [[$1]](#chunk-$1)")
    .replace(/\[Chunk\s*#?(\d+)\]/gi, " [[$1]](#chunk-$1)")
    .replace(/[ \t]+([.,;:!?])/g, "$1");
  return output;
}
