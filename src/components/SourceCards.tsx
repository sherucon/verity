"use client";

import {
  CitationLookup,
  formatCitationLabel,
  resolveCitationSource,
  truncateExcerpt,
} from "@/lib/citations";
import { SearchResult } from "@/lib/types";
import { ArrowUpRightIcon } from "./icons";

interface SourceCardsProps {
  sources: SearchResult[];
  lookup: CitationLookup;
  onOpen?: (chunkIndex: number) => void;
}

export default function SourceCards({
  sources,
  lookup,
  onOpen,
}: SourceCardsProps) {
  if (sources.length === 0) return null;
  return (
    <div className="mt-3">
      <p className="mb-1.5 text-meta font-medium uppercase tracking-[0.12em] text-text-muted">
        Sources
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {sources.map((source) => {
          const resolved = resolveCitationSource(lookup, source.chunkIndex);
          const label = formatCitationLabel(resolved ?? source);
          const excerpt = truncateExcerpt(
            resolved?.text || source.text,
            150
          );
          return (
            <div
              key={source.chunkIndex}
              className="flex flex-col justify-between gap-2 rounded-xl border border-border bg-surface/60 p-3"
            >
              <div>
                <p className="text-meta font-medium text-evidence">
                  {label}
                </p>
                <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-text-secondary">
                  {excerpt}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpen?.(source.chunkIndex)}
                aria-label={`Open ${label} in PDF`}
                className="inline-flex min-h-11 items-center gap-1 self-start rounded-md border border-border px-2 py-1 text-meta text-text-main transition-colors hover:bg-hover sm:min-h-8 cursor-pointer"
              >
                Open in PDF
                <ArrowUpRightIcon size={13} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
