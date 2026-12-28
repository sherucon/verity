export interface HighlightItem {
  itemIndex: number;
  str: string;
}

export type ItemRange = [number, number];
export type HighlightRanges = Record<number, ItemRange[]>;

interface Token {
  word: string;
  start: number;
  end: number;
}

const MIN_MATCH_TOKENS = 4;

function isWordChar(ch: string): boolean {
  return /[\p{L}\p{N}]/u.test(ch);
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeText(text: string): string {
  let out = "";
  for (const ch of text.toLowerCase()) {
    if (isWordChar(ch)) {
      out += ch;
    } else if (out.length > 0 && !out.endsWith(" ")) {
      out += " ";
    }
  }
  return out.trim();
}

function normalizeWithOffsets(items: HighlightItem[]): {
  text: string;
  map: Array<{ itemIndex: number; offset: number } | null>;
} {
  let text = "";
  const map: Array<{ itemIndex: number; offset: number } | null> = [];
  const addSpace = () => {
    if (text.length > 0 && !text.endsWith(" ")) {
      text += " ";
      map.push(null);
    }
  };

  let previousStr = "";
  for (const { itemIndex, str } of items) {
    const joinsHyphen =
      previousStr.length > 0 &&
      /[-–]$/.test(previousStr) &&
      /^[a-z]/.test(str);
    if (joinsHyphen) {
      if (text.endsWith(" ")) {
        text = text.slice(0, -1);
        map.pop();
      }
    } else {
      addSpace();
    }
    previousStr = str;

    for (let offset = 0; offset < str.length; offset++) {
      const lower = str[offset].toLowerCase();
      if (isWordChar(lower)) {
        text += lower;
        map.push({ itemIndex, offset });
      } else {
        addSpace();
      }
    }
  }

  return { text, map };
}

function tokenize(normalized: string): Token[] {
  const tokens: Token[] = [];
  let start = -1;
  for (let i = 0; i <= normalized.length; i++) {
    const isSpace = i === normalized.length || normalized[i] === " ";
    if (!isSpace && start === -1) start = i;
    if (isSpace && start !== -1) {
      tokens.push({ word: normalized.slice(start, i), start, end: i });
      start = -1;
    }
  }
  return tokens;
}

export function mergeRanges(ranges: ItemRange[]): ItemRange[] {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: ItemRange[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) {
      last[1] = Math.max(last[1], range[1]);
    } else {
      merged.push([range[0], range[1]]);
    }
  }
  return merged;
}

// Finds contiguous word runs (>= MIN_MATCH_TOKENS) shared between the cited
// chunk and the rendered PDF page, then maps them back to item string offsets.
export function computeHighlightRanges(
  snippet: string,
  items: HighlightItem[]
): HighlightRanges {
  const snippetTokens = tokenize(normalizeText(snippet));
  if (snippetTokens.length < MIN_MATCH_TOKENS) return {};

  const { text: pageText, map } = normalizeWithOffsets(items);
  const pageTokens = tokenize(pageText);
  if (pageTokens.length < MIN_MATCH_TOKENS) return {};

  const n = pageTokens.length;
  const m = snippetTokens.length;
  let prev = new Uint32Array(m + 1);
  const tokenRanges: ItemRange[] = [];

  for (let i = 1; i <= n; i++) {
    const cur = new Uint32Array(m + 1);
    for (let j = 1; j <= m; j++) {
      if (pageTokens[i - 1].word === snippetTokens[j - 1].word) {
        const len = prev[j - 1] + 1;
        cur[j] = len;
        const continues =
          i < n && j < m && pageTokens[i].word === snippetTokens[j].word;
        if (len >= MIN_MATCH_TOKENS && !continues) {
          tokenRanges.push([i - len, i]);
        }
      }
    }
    prev = cur;
  }

  if (tokenRanges.length === 0) return {};

  const mergedTokenRanges = mergeRanges(tokenRanges);
  const byItem = new Map<number, ItemRange[]>();

  for (const [tokenStart, tokenEnd] of mergedTokenRanges) {
    const charStart = pageTokens[tokenStart].start;
    const charEnd = pageTokens[tokenEnd - 1].end;
    const bounds = new Map<number, ItemRange>();

    for (let idx = charStart; idx < charEnd; idx++) {
      const pos = map[idx];
      if (!pos) continue;
      const existing = bounds.get(pos.itemIndex);
      if (existing) {
        existing[0] = Math.min(existing[0], pos.offset);
        existing[1] = Math.max(existing[1], pos.offset + 1);
      } else {
        bounds.set(pos.itemIndex, [pos.offset, pos.offset + 1]);
      }
    }

    for (const [itemIndex, range] of bounds) {
      const list = byItem.get(itemIndex) ?? [];
      list.push(range);
      byItem.set(itemIndex, list);
    }
  }

  const result: HighlightRanges = {};
  for (const [itemIndex, ranges] of byItem) {
    result[itemIndex] = mergeRanges(ranges);
  }
  return result;
}

export interface SearchFragment {
  itemIndex: number;
  start: number;
  end: number;
}

export interface SearchOccurrence {
  pageNumber: number;
  fragments: SearchFragment[];
}

export interface PageSearchResult {
  ranges: HighlightRanges;
  matches: SearchOccurrence[];
}

// Finds every occurrence of a search query (single- or multi-word) across a
// page's text items and maps it back to per-item highlight ranges.
export function computeSearchRanges(
  query: string,
  items: HighlightItem[],
  pageNumber: number
): PageSearchResult {
  const normalizedQuery = normalizeText(query);
  if (!normalizedQuery) return { ranges: {}, matches: [] };

  const { text: pageText, map } = normalizeWithOffsets(items);
  if (!pageText) return { ranges: {}, matches: [] };

  const matches: SearchOccurrence[] = [];
  const byItem = new Map<number, ItemRange[]>();
  let from = 0;

  while (from < pageText.length) {
    const startIndex = pageText.indexOf(normalizedQuery, from);
    if (startIndex === -1) break;
    const endIndex = startIndex + normalizedQuery.length;
    const bounds = new Map<number, ItemRange>();

    for (let index = startIndex; index < endIndex; index++) {
      const pos = map[index];
      if (!pos) continue;
      const existing = bounds.get(pos.itemIndex);
      if (existing) {
        existing[0] = Math.min(existing[0], pos.offset);
        existing[1] = Math.max(existing[1], pos.offset + 1);
      } else {
        bounds.set(pos.itemIndex, [pos.offset, pos.offset + 1]);
      }
    }

    const fragments: SearchFragment[] = [];
    for (const [itemIndex, range] of bounds) {
      const list = byItem.get(itemIndex) ?? [];
      list.push(range);
      byItem.set(itemIndex, list);
      fragments.push({ itemIndex, start: range[0], end: range[1] });
    }
    matches.push({ pageNumber, fragments });
    from = endIndex;
  }

  const ranges: HighlightRanges = {};
  for (const [itemIndex, list] of byItem) {
    ranges[itemIndex] = mergeRanges(list);
  }
  return { ranges, matches };
}
