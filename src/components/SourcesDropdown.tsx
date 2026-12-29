"use client";

import { useId, useState } from "react";
import { CitationLookup } from "@/lib/citations";
import { SearchResult } from "@/lib/types";
import { ChevronDownIcon } from "./icons";
import SourceCards from "./SourceCards";
import SpringReveal from "./SpringReveal";

interface SourcesDropdownProps {
  sources: SearchResult[];
  lookup: CitationLookup;
  onOpen?: (chunkIndex: number) => void;
}

export default function SourcesDropdown({
  sources,
  lookup,
  onOpen,
}: SourcesDropdownProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  if (sources.length === 0) return null;

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls={panelId}
        className="spring-hover inline-flex items-center gap-1.5 rounded-full border border-border bg-surface/70 px-2.5 py-1 text-meta font-medium text-text-secondary hover:-translate-y-0.5 hover:bg-surface-elevated hover:text-text-main cursor-pointer"
      >
        Sources ({sources.length})
        <ChevronDownIcon
          size={13}
          className={`transition-transform duration-300 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div id={panelId} className="pt-2">
          <SpringReveal>
            <SourceCards sources={sources} lookup={lookup} onOpen={onOpen} />
          </SpringReveal>
        </div>
      )}
    </div>
  );
}
