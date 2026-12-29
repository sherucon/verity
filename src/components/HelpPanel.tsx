"use client";

import { useEffect, useRef } from "react";
import { animated, useReducedMotion, useSpring } from "@react-spring/web";
import { XIcon } from "./icons";

interface HelpPanelProps {
  onClose: () => void;
}

export default function HelpPanel({ onClose }: HelpPanelProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const reducedMotion = useReducedMotion();
  const overlaySpring = useSpring({
    from: { opacity: 0 },
    to: { opacity: 1 },
    config: { tension: 260, friction: 26 },
    immediate: Boolean(reducedMotion),
  });
  const panelSpring = useSpring({
    from: { opacity: 0, transform: "translateY(18px) scale(0.95)" },
    to: { opacity: 1, transform: "translateY(0px) scale(1)" },
    config: { tension: 300, friction: 22, mass: 0.9 },
    immediate: Boolean(reducedMotion),
  });

  useEffect(() => {
    previouslyFocusedRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    closeButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((element) => element.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      previouslyFocusedRef.current?.focus();
    };
  }, [onClose]);

  return (
    <animated.div
      style={overlaySpring}
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <animated.div
        ref={dialogRef}
        style={panelSpring}
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-title"
        className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl border border-border bg-surface-elevated text-text-main shadow-modal"
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h2
              id="help-title"
              className="font-serif text-xl font-medium tracking-tight"
            >
              How Verity works
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close help"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border text-text-secondary transition-colors hover:bg-hover hover:text-text-main lg:h-8 lg:w-8 cursor-pointer"
          >
            <XIcon size={15} />
          </button>
        </div>

        <div className="scroll-area flex-1 space-y-5 overflow-y-auto px-5 py-5 text-body leading-relaxed text-text-secondary">
          <section>
            <h3 className="mb-1 text-sm font-semibold text-text-main">
              Reviewing a document
            </h3>
            <p>
              Upload a text-selectable PDF up to 20 MB to get a structured
              brief, ask grounded questions, and open cited clauses. Scanned or
              image-only PDFs need OCR first so their text can be read.
            </p>
          </section>

          <section>
            <h3 className="mb-1 text-sm font-semibold text-text-main">
              Citations and sources
            </h3>
            <p>
              Answers cite sections and pages, such as{" "}
              <span className="font-medium text-accent-strong">
                §2.1, p.1
              </span>
              . Hover or focus a citation to preview its excerpt, click it or
              use Open in PDF to jump to the exact clause. The highlight marks
              the clause briefly, then clears automatically after a few
              seconds. If a cited source cannot be matched, it is marked source
              unavailable.
            </p>
          </section>

          <section>
            <h3 className="mb-1 text-sm font-semibold text-text-main">
              PDF search and keyboard shortcuts
            </h3>
            <dl className="mt-2 grid gap-x-4 gap-y-1.5 sm:grid-cols-[auto_1fr]">
              <dt>
                <kbd className="help-kbd">Enter</kbd>
              </dt>
              <dd>Send a question. Use Shift+Enter for a new line.</dd>
              <dt>
                <kbd className="help-kbd">Ctrl/Cmd + Enter</kbd>
              </dt>
              <dd>Send the current draft from anywhere in the chat.</dd>
              <dt>
                <kbd className="help-kbd">/</kbd>
              </dt>
              <dd>Focus Find in PDF.</dd>
              <dt>
                <kbd className="help-kbd">Enter / Shift+Enter</kbd>
              </dt>
              <dd>Jump to the next or previous search match in the PDF.</dd>
              <dt>
                <kbd className="help-kbd">Esc</kbd>
              </dt>
              <dd>Clear the PDF search.</dd>
              <dt>
                <kbd className="help-kbd">Tab</kbd>
              </dt>
              <dd>Move focus through every control; focus rings stay visible.</dd>
            </dl>
          </section>

          <section>
            <h3 className="mb-1 text-sm font-semibold text-text-main">
              Privacy and retention
            </h3>
            <p>
              PDFs, extracted text, summaries, and chat sessions are processed
              and stored locally in this browser. Only redacted text is sent to
              the AI service for summaries and answers; original names are
              restored locally when the response streams back. Built-in
              redaction is always on. Enhanced privacy protection is optional
              and adds on-device AI entity detection after a one-time ~265 MB
              model download.
            </p>
            <p className="mt-1.5">
              Use Clear local data in the sidebar to remove all sessions from
              this browser. The server does not keep document copies after its
              working memory is cleared or expires.
            </p>
          </section>

          <section>
            <h3 className="mb-1 text-sm font-semibold text-text-main">
              Not legal advice
            </h3>
            <p>
              AI-generated analysis can make mistakes. Review important terms
              with a licensed attorney before acting on them.
            </p>
          </section>
        </div>
      </animated.div>
    </animated.div>
  );
}
