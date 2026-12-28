import { DocumentChunk } from "./types";

export const CHUNKER_VERSION = "clause-graph-v2";

interface ChunkOptions {
  maxChunkSize?: number; // target max characters (~175 tokens, fits MiniLM's 256-token limit)
  minChunkSize?: number; // minimum characters before a split boundary is preferred
  chunkOverlap?: number; // retained for API compatibility; clause chunks do not overlap
}

const DEFAULT_OPTIONS: Required<ChunkOptions> = {
  maxChunkSize: 700,
  chunkOverlap: 0,
  minChunkSize: 60,
};

const CLAUSE_START = /^(\d+)\.(\d+)\s+/;
const SECTION_START = /^(\d+)\.\s+(.+)$/;
const CAPS_HEADING = /^[A-Z][A-Z0-9 &/'-]{2,39}$/;
const WHEREAS_LINE = /^(WHEREAS|NOW, THEREFORE)\b/;
const SIGNATURE_LINE = /^IN WITNESS WHEREOF\b/;
const EXHIBIT_HEADING = /^(Exhibit|EXHIBIT|Schedule|SCHEDULE|Annex|ANNEX)\s+[A-Z0-9]/;
const PAGE_FOOTER = /^(Page\s+\d+(\s+of\s+\d+)?|\d+)$/;
const PAGE_HEADER_HINT = /^.{0,120}[—–].{0,100}$/;

interface SectionContext {
  sectionNumber?: string;
  sectionTitle?: string;
  clauseNumber?: string;
}

interface Block {
  lines: string[];
  nodeType: "clause" | "section" | "preamble" | "exhibit" | "signature";
  headingOnly: boolean;
  clauseNumber?: string;
  sectionNumber?: string;
  sectionTitle?: string;
}

interface TextSlice {
  text: string;
  start: number;
}

function joinLines(lines: string[]): string {
  let text = "";
  for (const line of lines) {
    if (!text) {
      text = line;
      continue;
    }
    // Re-join words hyphenated across line breaks during PDF extraction.
    if (/[-–]$/.test(text) && /^[a-z]/.test(line)) {
      text = text.slice(0, -1) + line;
    } else {
      text = text + " " + line;
    }
  }
  return text.replace(/\s+/g, " ").trim();
}

function extractCrossRefs(text: string): string[] {
  const refs = new Set<string>();
  const regex =
    /\b(?:Sections?|Clauses?|§)\s+((?:\d+(?:\.\d+)?)(?:\s*(?:,|and|or|through)\s*\d+(?:\.\d+)?)*)/gi;
  for (const match of text.matchAll(regex)) {
    for (const ref of match[1].match(/\d+(?:\.\d+)?/g) || []) {
      refs.add(ref);
    }
  }
  return Array.from(refs);
}

function extractDefinedTerms(text: string): string[] {
  const terms = new Set<string>();
  const regex =
    /[“"]([^”"]{2,80})[”"]\s+(?:means|shall mean|shall be deemed|has the meaning)/gi;
  for (const match of text.matchAll(regex)) {
    const term = match[1].replace(/\s+/g, " ").trim();
    if (term) terms.add(term);
  }
  return Array.from(terms);
}

function splitLongText(text: string, maxLen: number): TextSlice[] {
  if (text.length <= maxLen) return [{ text, start: 0 }];

  const parts: TextSlice[] = [];
  let last = 0;
  for (const match of text.matchAll(/([.!?;])\s+/g)) {
    const punctuationEnd = (match.index ?? 0) + match[1].length;
    const part = text.slice(last, punctuationEnd).trim();
    if (part) parts.push({ text: part, start: last });
    last = (match.index ?? 0) + match[0].length;
  }
  if (last < text.length) {
    const tail = text.slice(last).trim();
    if (tail) parts.push({ text: tail, start: last });
  }
  if (parts.length === 0) parts.push({ text, start: 0 });

  const slices: TextSlice[] = [];
  let current = "";
  let currentStart = 0;

  const flush = () => {
    if (current.trim()) {
      slices.push({ text: current.trim(), start: currentStart });
    }
    current = "";
  };

  const pushPiece = (piece: string, start: number) => {
    if (!current) {
      current = piece;
      currentStart = start;
    } else if (current.length + 1 + piece.length <= maxLen) {
      current += " " + piece;
    } else {
      flush();
      current = piece;
      currentStart = start;
    }
  };

  for (const part of parts) {
    if (part.text.length <= maxLen) {
      pushPiece(part.text, part.start);
      continue;
    }

    flush();
    // Very long single sentence/list: split on whitespace boundaries.
    let offset = 0;
    while (offset < part.text.length) {
      let end = Math.min(offset + maxLen, part.text.length);
      if (end < part.text.length) {
        const lastSpace = part.text.lastIndexOf(" ", end);
        if (lastSpace > offset + maxLen * 0.5) end = lastSpace;
      }
      const piece = part.text.slice(offset, end).trim();
      if (piece) slices.push({ text: piece, start: part.start + offset });
      offset = end;
    }
  }
  flush();

  return slices;
}

function parsePageBlocks(
  pageText: string,
  initialContext: SectionContext
): { blocks: Block[]; endContext: SectionContext } {
  let rawLines = pageText
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  if (rawLines.length > 1 && PAGE_HEADER_HINT.test(rawLines[0])) {
    rawLines = rawLines.slice(1);
  }
  rawLines = rawLines.filter((line) => !PAGE_FOOTER.test(line));

  const blocks: Block[] = [];
  let current: Block | null = null;
  let currentSection: SectionContext = { ...initialContext };
  let lastContext: SectionContext = { ...initialContext };

  const finalize = () => {
    if (!current) return;
    if (current.headingOnly && current.lines.length <= 1) {
      // Standalone section heading without body: keep it only as context.
      current = null;
      return;
    }
    blocks.push(current);
    current = null;
  };

  const remember = (block: Block) => {
    lastContext = {
      sectionNumber: block.sectionNumber ?? lastContext.sectionNumber,
      sectionTitle: block.sectionTitle ?? lastContext.sectionTitle,
      clauseNumber: block.clauseNumber ?? lastContext.clauseNumber,
    };
  };

  for (const line of rawLines) {
    if (CLAUSE_START.test(line)) {
      finalize();
      const match = line.match(CLAUSE_START)!;
      const sectionNumber = match[1];
      const clauseNumber = `${match[1]}.${match[2]}`;
      const sectionTitle =
        currentSection.sectionNumber === sectionNumber
          ? currentSection.sectionTitle
          : undefined;
      currentSection = { sectionNumber, sectionTitle, clauseNumber };
      const block: Block = {
        lines: [line],
        nodeType: "clause",
        headingOnly: false,
        clauseNumber,
        sectionNumber,
        sectionTitle,
      };
      current = block;
      remember(block);
      continue;
    }

    if (SECTION_START.test(line)) {
      finalize();
      const match = line.match(SECTION_START)!;
      const sectionNumber = match[1];
      const sectionTitle = match[2].trim();
      currentSection = { sectionNumber, sectionTitle, clauseNumber: sectionNumber };
      const block: Block = {
        lines: [line],
        nodeType: "section",
        headingOnly: true,
        clauseNumber: sectionNumber,
        sectionNumber,
        sectionTitle,
      };
      current = block;
      remember(block);
      continue;
    }

    if (
      WHEREAS_LINE.test(line) ||
      SIGNATURE_LINE.test(line) ||
      EXHIBIT_HEADING.test(line) ||
      CAPS_HEADING.test(line)
    ) {
      finalize();
      const isWhereas = WHEREAS_LINE.test(line);
      const isSignature = SIGNATURE_LINE.test(line);
      const isExhibit = EXHIBIT_HEADING.test(line);
      const isCapsHeading =
        CAPS_HEADING.test(line) && !isWhereas && !isSignature && !isExhibit;
      const block: Block = {
        lines: [line],
        nodeType: isSignature
          ? "signature"
          : isWhereas
            ? "preamble"
            : isExhibit
              ? "exhibit"
              : "preamble",
        headingOnly: isCapsHeading,
        sectionTitle: isExhibit ? line : undefined,
      };
      current = block;
      continue;
    }

    if (!current) {
      const inherited =
        currentSection.clauseNumber || currentSection.sectionNumber
          ? currentSection
          : lastContext;
      current = {
        lines: [],
        nodeType: "clause",
        headingOnly: false,
        clauseNumber: inherited.clauseNumber,
        sectionNumber: inherited.sectionNumber,
        sectionTitle: inherited.sectionTitle,
      };
    }
    current.lines.push(line);
    current.headingOnly = false;
  }

  finalize();
  return { blocks, endContext: lastContext };
}

/**
 * Splits document pages into atomic clause nodes with section metadata.
 * Never merges text across numbered section boundaries; oversized clauses are
 * split at sentence/list boundaries to fit the local embedding token limit.
 */
export function chunkDocumentPages(
  pages: Array<{ text: string; num: number }>,
  options?: ChunkOptions
): DocumentChunk[] {
  const { maxChunkSize } = { ...DEFAULT_OPTIONS, ...options };
  const chunks: DocumentChunk[] = [];
  let chunkIndex = 0;
  let context: SectionContext = {};
  let pageOffset = 0;

  for (const page of pages) {
    const pageText = (page.text || "").trim();
    if (!pageText) continue;

    const { blocks, endContext } = parsePageBlocks(pageText, context);
    context = endContext;

    for (const block of blocks) {
      const text = joinLines(block.lines);
      if (!text) continue;

      const slices = splitLongText(text, maxChunkSize);
      const crossRefs = extractCrossRefs(text);
      const definedTerms = extractDefinedTerms(text);

      slices.forEach((slice, partIndex) => {
        chunks.push({
          id: `chunk-${chunkIndex}`,
          chunkIndex,
          text: slice.text,
          charStart: pageOffset + slice.start,
          charEnd: pageOffset + slice.start + slice.text.length,
          tokenCountEstimate: Math.ceil(slice.text.length / 4),
          pageNumber: page.num,
          clauseNumber: block.clauseNumber,
          sectionNumber: block.sectionNumber,
          sectionTitle: block.sectionTitle,
          crossRefs: partIndex === 0 ? crossRefs : [],
          definedTerms: partIndex === 0 ? definedTerms : [],
          metadata: {
            nodeType: block.nodeType,
            part: partIndex + 1,
            totalParts: slices.length,
          },
        });
        chunkIndex++;
      });
    }
    pageOffset += pageText.length + 2;
  }

  return chunks;
}

/**
 * Splits document text into atomic clause nodes (single-page fallback).
 */
export function chunkDocumentText(
  text: string,
  options?: ChunkOptions,
  pageNumber: number = 1
): DocumentChunk[] {
  return chunkDocumentPages([{ text, num: pageNumber }], options);
}
