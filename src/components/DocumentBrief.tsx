"use client";

import { useMemo, useState } from "react";
import { DocumentChunk } from "@/lib/types";
import { buildCitationLookup } from "@/lib/citations";
import { copyTextToClipboard } from "@/lib/clipboard";
import LegalMarkdown from "./LegalMarkdown";
import { CheckIcon, CopyIcon, MessageSquareIcon } from "./icons";

interface DocumentBriefProps {
  summary: string;
  isSummarizing: boolean;
  summaryError?: string | null;
  fileName?: string;
  onAsk?: () => void;
  onRetrySummary?: () => void;
  onStopSummary?: () => void;
  onCitationClick?: (chunkIndex: number) => void;
  chunks?: DocumentChunk[];
}

export default function DocumentBrief({
  summary,
  isSummarizing,
  summaryError = null,
  fileName,
  onAsk,
  onRetrySummary,
  onStopSummary,
  onCitationClick,
  chunks = [],
}: DocumentBriefProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [copied, setCopied] = useState(false);
  const chunkLookup = useMemo(() => buildCitationLookup(chunks), [chunks]);

  const handleCopy = async () => {
    if (!summary.trim()) return;
    const ok = await copyTextToClipboard(summary.trim());
    if (!ok) {
      setCopied(false);
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const showStreamingEmpty = isSummarizing && !summary.trim();
  const showEmpty =
    !isSummarizing && !summaryError && !summary.trim();

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <p className="text-meta font-medium uppercase tracking-[0.14em] text-accent">
            Brief
          </p>
          <h2 className="truncate font-serif text-xl font-medium tracking-tight text-text-main">
            Document brief
          </h2>
          {fileName && (
            <p className="truncate text-meta text-text-muted" title={fileName}>
              {fileName}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {summary.trim() && (
            <button
              type="button"
              onClick={() => void handleCopy()}
              aria-label="Copy summary"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-meta text-text-secondary transition-colors hover:bg-hover hover:text-text-main cursor-pointer"
            >
              {copied ? (
                <>
                  <CheckIcon size={15} className="text-accent" />
                  Copied
                </>
              ) : (
                <>
                  <CopyIcon size={15} />
                  Copy
                </>
              )}
            </button>
          )}
          {summary.trim() && (
            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-expanded={!collapsed}
              className="inline-flex min-h-9 items-center rounded-lg border border-border bg-surface px-3 text-meta text-text-secondary transition-colors hover:bg-hover hover:text-text-main cursor-pointer"
            >
              {collapsed ? "Expand brief" : "Collapse brief"}
            </button>
          )}
          {onAsk && (
            <button
              type="button"
              onClick={onAsk}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-meta font-semibold text-accent-foreground transition-colors hover:bg-accent-strong cursor-pointer"
            >
              <MessageSquareIcon size={15} />
              Ask about this document
            </button>
          )}
        </div>
      </div>

      {!collapsed && (
        <div className="scroll-area min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          <div className="mx-auto w-full max-w-[65ch]">
            {showStreamingEmpty && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-3 rounded-card border border-border bg-surface px-4 py-5 text-body text-text-secondary"
              >
                <span
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-accent border-t-transparent"
                />
                <div className="min-w-0 flex-1">
                  Generating a structured brief for{" "}
                  <span className="font-medium text-text-main">
                    {fileName || "this document"}
                  </span>
                  ...
                </div>
                {onStopSummary && (
                  <button
                    type="button"
                    onClick={onStopSummary}
                    className="inline-flex min-h-9 shrink-0 items-center rounded-lg border border-border bg-surface-elevated px-3 text-meta text-text-main transition-colors hover:bg-hover cursor-pointer"
                  >
                    Stop
                  </button>
                )}
              </div>
            )}

            {summaryError && (
              <div
                role="alert"
                className="rounded-card border border-danger/30 bg-danger/10 px-4 py-4 text-body text-danger"
              >
                <p className="font-medium">The summary could not be generated.</p>
                <p className="mt-1 text-text-secondary">{summaryError}</p>
                {onRetrySummary && (
                  <button
                    type="button"
                    onClick={onRetrySummary}
                    className="mt-3 inline-flex min-h-9 items-center rounded-lg border border-border bg-surface px-3 text-meta font-medium text-text-main transition-colors hover:bg-hover cursor-pointer"
                  >
                    Retry summary
                  </button>
                )}
              </div>
            )}

            {showEmpty && (
              <div className="rounded-card border border-dashed border-border bg-surface/40 px-5 py-8 text-center">
                <p className="text-body text-text-secondary">
                  No summary is available yet for this document.
                </p>
                {onRetrySummary && (
                  <button
                    type="button"
                    onClick={onRetrySummary}
                    className="mt-3 inline-flex min-h-9 items-center rounded-lg bg-accent px-3 text-meta font-semibold text-accent-foreground transition-colors hover:bg-accent-strong cursor-pointer"
                  >
                    Generate summary
                  </button>
                )}
              </div>
            )}

            {summary.trim() && (
              <>
                <div className="brief-prose">
                  <LegalMarkdown
                    text={summary}
                    lookup={chunkLookup}
                    onCitationClick={onCitationClick}
                    variant="brief"
                    convertSectionRefs
                  />
                </div>
                {isSummarizing && (
                  <p
                    role="status"
                    aria-live="polite"
                    className="mt-4 flex items-center gap-2 text-meta text-text-muted"
                  >
                    <span
                      aria-hidden="true"
                      className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-accent border-t-transparent"
                    />
                    Writing the brief...
                    {onStopSummary && (
                      <button
                        type="button"
                        onClick={onStopSummary}
                        className="ml-1 underline decoration-border-strong underline-offset-2 hover:text-text-main cursor-pointer"
                      >
                        Stop
                      </button>
                    )}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {collapsed && summary.trim() && (
        <div className="flex-1 px-4 py-4 sm:px-6">
          <p className="mx-auto max-w-[65ch] text-body text-text-muted">
            Brief collapsed. Use Expand brief to read the summary again.
          </p>
        </div>
      )}
    </div>
  );
}
