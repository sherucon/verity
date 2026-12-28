"use client";

import { useMemo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  CitationLookup,
  prepareLegalText,
  resolveCitationSource,
} from "@/lib/citations";
import CitationChip from "./CitationChip";

interface LegalMarkdownProps {
  text: string;
  lookup: CitationLookup;
  onCitationClick?: (chunkIndex: number) => void;
  variant?: "chat" | "brief";
  convertSectionRefs?: boolean;
}

export default function LegalMarkdown({
  text,
  lookup,
  onCitationClick,
  variant = "chat",
  convertSectionRefs = false,
}: LegalMarkdownProps) {
  const formattedText = useMemo(
    () => prepareLegalText(text, lookup, { convertSectionRefs }),
    [text, lookup, convertSectionRefs]
  );

  const headingClass =
    variant === "brief"
      ? "mb-2 mt-7 font-serif text-xl font-medium tracking-tight text-text-main first:mt-0"
      : "mb-2 mt-5 text-lg font-semibold tracking-tight text-text-main first:mt-0";

  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        h1: ({ children }) => <h2 className={headingClass}>{children}</h2>,
        h2: ({ children }) => <h2 className={headingClass}>{children}</h2>,
        h3: ({ children }) => (
          <h3 className="mb-1.5 mt-4 text-base font-semibold text-text-main first:mt-0">
            {children}
          </h3>
        ),
        p: ({ children }) => (
          <p className="mb-3 text-[15px] leading-7 text-text-main last:mb-0">
            {children}
          </p>
        ),
        ul: ({ children }) => (
          <ul className="mb-3 ml-5 list-disc space-y-1.5 text-[15px] leading-7 marker:text-accent">
            {children}
          </ul>
        ),
        ol: ({ children }) => (
          <ol className="mb-3 ml-5 list-decimal space-y-1.5 text-[15px] leading-7 marker:text-accent">
            {children}
          </ol>
        ),
        li: ({ children }) => (
          <li className="pl-0.5 text-text-main">{children}</li>
        ),
        strong: ({ children }) => (
          <strong className="font-semibold text-text-main">{children}</strong>
        ),
        em: ({ children }) => (
          <em className="italic text-text-secondary">{children}</em>
        ),
        code: ({ children }) => (
          <code className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[13px] text-accent-strong">
            {children}
          </code>
        ),
        pre: ({ children }) => (
          <pre className="scroll-area mb-3 overflow-x-auto rounded-xl border border-border bg-surface p-3 text-[13px] leading-relaxed">
            {children}
          </pre>
        ),
        blockquote: ({ children }) => (
          <blockquote className="mb-3 border-l-2 border-border-strong pl-3 text-text-secondary">
            {children}
          </blockquote>
        ),
        hr: () => <hr className="my-6 border-border" />,
        table: ({ children }) => (
          <div className="scroll-area my-4 overflow-x-auto rounded-xl border border-border">
            <table className="w-full border-collapse bg-surface text-left text-sm">
              {children}
            </table>
          </div>
        ),
        thead: ({ children }) => (
          <thead className="border-b border-border bg-surface-elevated text-xs font-semibold text-text-main">
            {children}
          </thead>
        ),
        tbody: ({ children }) => (
          <tbody className="divide-y divide-border">{children}</tbody>
        ),
        tr: ({ children }) => (
          <tr className="hover:bg-hover/50">{children}</tr>
        ),
        th: ({ children }) => (
          <th className="border-r border-border px-3.5 py-2.5 font-semibold last:border-r-0">
            {children}
          </th>
        ),
        td: ({ children }) => (
          <td className="border-r border-border px-3.5 py-2.5 align-top text-text-secondary last:border-r-0">
            {children}
          </td>
        ),
        a: ({ href, children }) => {
          if (href === "#unresolved") {
            return (
              <span className="mx-0.5 inline-flex items-center rounded-md border border-danger/30 bg-danger/10 px-1.5 py-0.5 align-baseline text-[12px] font-medium leading-tight text-danger">
                source unavailable
              </span>
            );
          }
          if (href?.startsWith("#chunk-")) {
            const chunkNum = parseInt(href.replace("#chunk-", ""), 10);
            const chunkIdx = chunkNum - 1;
            const source = resolveCitationSource(lookup, chunkIdx);
            if (!source) {
              return (
                <span className="mx-0.5 inline-flex items-center rounded-md border border-danger/30 bg-danger/10 px-1.5 py-0.5 align-baseline text-[12px] font-medium leading-tight text-danger">
                  source unavailable
                </span>
              );
            }
            return (
              <CitationChip
                source={source}
                chunkIndex={chunkIdx}
                onOpen={onCitationClick}
              />
            );
          }
          return (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent-strong underline decoration-accent/40 underline-offset-2 hover:decoration-accent"
            >
              {children}
            </a>
          );
        },
      }}
    >
      {formattedText}
    </ReactMarkdown>
  );
}
