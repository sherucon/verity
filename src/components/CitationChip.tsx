"use client";

import { useId, useState } from "react";
import {
  CitationSource,
  formatCitationLabel,
  truncateExcerpt,
} from "@/lib/citations";

interface CitationChipProps {
  source: CitationSource;
  chunkIndex: number;
  onOpen?: (chunkIndex: number) => void;
}

export default function CitationChip({
  source,
  chunkIndex,
  onOpen,
}: CitationChipProps) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();
  const label = formatCitationLabel(source);
  const excerpt = truncateExcerpt(source.text, 260);

  return (
    <span className="relative inline-block align-baseline">
      <button
        type="button"
        onClick={(event) => {
          event.preventDefault();
          onOpen?.(chunkIndex);
        }}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setOpen(false);
            event.stopPropagation();
          }
        }}
        aria-label={`Open citation ${label}: ${truncateExcerpt(excerpt, 80)}`}
        aria-describedby={open ? tooltipId : undefined}
        title={`Open cited clause: ${label}`}
        className="citation-chip inline-flex items-center justify-center rounded-md border border-evidence-line bg-evidence/10 px-1.5 py-0.5 align-baseline text-[12px] font-medium leading-tight text-evidence transition-colors hover:bg-evidence/20 max-lg:min-h-11 max-lg:min-w-11 max-lg:px-2 max-lg:leading-none cursor-pointer"
      >
        {label}
      </button>
      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-2 block w-64 max-w-[75vw] -translate-x-1/2 rounded-lg border border-border-strong bg-surface-elevated px-3 py-2 text-left text-xs font-normal leading-relaxed text-text-secondary shadow-card"
        >
          <span className="mb-1 block font-medium text-text-main">
            {label}
          </span>
          {excerpt}
        </span>
      )}
    </span>
  );
}
