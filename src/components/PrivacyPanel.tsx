"use client";

import { useEffect, useMemo, useState } from "react";
import { animated, useReducedMotion, useSpring } from "@react-spring/web";
import { PrivacyModelStatus, PrivacySettings } from "@/lib/types";
import { ArrowRightIcon, XIcon } from "./icons";
import {
  buildPrivacyContext,
  countMappings,
  sanitizeTerms,
  type PrivacyEntity,
} from "@/lib/privacy";

interface PrivacyPanelProps {
  documentText: string;
  fileName?: string;
  privacy: PrivacySettings;
  onChange: (privacy: PrivacySettings) => void;
  modelStatus?: PrivacyModelStatus | null;
  onToggleEnhancedPrivacy?: () => void | Promise<void>;
  onClose: () => void;
}

interface ServerPreview {
  entities: PrivacyEntity[];
  mappingCount: number;
  preview: string;
  engineUsed: string;
  fallbackReason?: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  organization: "Organization",
  person: "Person",
  location: "Location",
  address: "Address",
  email: "Email",
  phone: "Phone",
  government_id: "Government ID",
  account: "Account",
  codename: "Codename",
  date: "Date",
  amount: "Amount",
  custom: "Custom term",
};

export default function PrivacyPanel({
  documentText,
  fileName,
  privacy,
  onChange,
  modelStatus = null,
  onToggleEnhancedPrivacy,
  onClose,
}: PrivacyPanelProps) {
  const [customTerm, setCustomTerm] = useState("");
  const [serverPreview, setServerPreview] = useState<ServerPreview | null>(
    null
  );
  const [serverError, setServerError] = useState("");
  const [serverLoading, setServerLoading] = useState(false);
  const usesRehydra = privacy.engine === "rehydra";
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

  const computed = useMemo(() => {
    try {
      const context = buildPrivacyContext(documentText, privacy);
      const mappingCount = countMappings(context.entities);
      const previewSource = documentText.slice(0, 1400);
      const preview = context.redact(previewSource);
      return { context, mappingCount, preview, error: "" };
    } catch (error) {
      return {
        context: null,
        mappingCount: 0,
        preview: "",
        error:
          error instanceof Error
            ? error.message
            : "Unable to build privacy preview.",
      };
    }
  }, [documentText, privacy]);

  useEffect(() => {
    if (!usesRehydra) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setServerLoading(true);
      setServerError("");
      try {
        const response = await fetch("/api/privacy/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ documentText, privacy }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(
            data.error || "Unable to build enhanced privacy preview."
          );
        }
        if (!cancelled) {
          setServerPreview({
            entities: data.entities || [],
            mappingCount: data.mappingCount || 0,
            preview: data.preview || "",
            engineUsed: data.engineUsed || "builtin",
            fallbackReason: data.fallbackReason,
          });
        }
      } catch (error) {
        if (!cancelled) {
          setServerError(
            error instanceof Error
              ? error.message
              : "Unable to build enhanced privacy preview."
          );
        }
      } finally {
        if (!cancelled) setServerLoading(false);
      }
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [documentText, privacy, usesRehydra]);

  const activeEntities = usesRehydra
    ? serverPreview?.entities || []
    : computed.context?.entities || [];
  const activeMappingCount = usesRehydra
    ? serverPreview?.mappingCount || 0
    : computed.mappingCount;
  const activePreview = usesRehydra
    ? serverPreview?.preview || ""
    : computed.preview;
  const activeError = usesRehydra ? serverError : computed.error;
  const previewLoading =
    usesRehydra && (serverLoading || (!serverPreview && !serverError));

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const addCustomTerm = () => {
    const cleaned = sanitizeTerms([customTerm]);
    if (cleaned.length === 0) return;
    const term = cleaned[0];
    if (
      privacy.customTerms.some(
        (existing) => existing.toLowerCase() === term.toLowerCase()
      )
    ) {
      setCustomTerm("");
      return;
    }
    onChange({
      ...privacy,
      customTerms: [...privacy.customTerms, term],
    });
    setCustomTerm("");
  };

  const removeCustomTerm = (term: string) => {
    onChange({
      ...privacy,
      customTerms: privacy.customTerms.filter((item) => item !== term),
    });
  };

  const removeAllowTerm = (term: string) => {
    onChange({
      ...privacy,
      allowTerms: privacy.allowTerms.filter((item) => item !== term),
    });
  };

  const keepOriginal = (term: string) => {
    if (
      privacy.allowTerms.some(
        (existing) => existing.toLowerCase() === term.toLowerCase()
      )
    ) {
      return;
    }
    onChange({
      ...privacy,
      allowTerms: [...privacy.allowTerms, term],
    });
  };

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
        style={panelSpring}
        role="dialog"
        aria-modal="true"
        aria-label="Privacy preview"
        className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl border border-border bg-surface-elevated text-text-main shadow-modal"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-semibold">Privacy preview</h2>
            <p className="mt-1 text-xs text-text-muted">
              {fileName ? `${fileName} - ` : ""}
              Only redacted text is sent to the AI service. Original values are
              restored locally when the response streams back.{" "}
              {usesRehydra
                ? "Enhanced on-device redaction active."
                : "Built-in deterministic redaction active."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close privacy preview"
            className="rounded-lg border border-border px-2 py-1 text-xs text-text-secondary hover:text-text-main cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="scroll-area flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {activeError && (
            <div className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
              {activeError}
            </div>
          )}

          {usesRehydra &&
            serverPreview?.engineUsed === "builtin" &&
            serverPreview.fallbackReason && (
              <div className="rounded-lg border border-evidence-line bg-evidence/10 px-3 py-2 text-xs text-evidence">
                Enhanced engine was unavailable for this preview; built-in
                redaction was used instead.
              </div>
            )}

          <div className="rounded-xl border border-border bg-surface/50 p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-text-main">
                  Enhanced strict redaction
                </p>
                <p className="mt-1 text-xs leading-relaxed text-text-muted">
                  Uses the on-device AI redaction model instead of heuristics.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={usesRehydra}
                aria-label="Enhanced strict redaction"
                disabled={
                  modelStatus === null || modelStatus.status === "downloading"
                }
                onClick={() => void onToggleEnhancedPrivacy?.()}
                className={`flex h-6 w-11 shrink-0 items-center rounded-full border px-1 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                  usesRehydra
                    ? "border-accent bg-accent"
                    : "border-border-strong bg-bg"
                }`}
              >
                <span
                  style={{
                    transform: usesRehydra
                      ? "translateX(20px)"
                      : "translateX(0px)",
                  }}
                  className={`spring-knob block h-4 w-4 rounded-full shadow-sm ${
                    usesRehydra ? "bg-paper" : "bg-text-muted"
                  }`}
                />
              </button>
            </div>

            {modelStatus === null && (
              <p className="mt-2 text-meta text-text-muted">
                Checking enhanced model availability...
              </p>
            )}

            {modelStatus?.status === "downloading" && (
              <div className="mt-3">
                <div className="h-1.5 overflow-hidden rounded-full bg-bg">
                  <div
                    className="h-full rounded-full bg-accent transition-all duration-300"
                    style={{ width: `${modelStatus.percent ?? 0}%` }}
                  />
                </div>
                <p className="mt-1.5 text-meta text-text-muted">
                  Downloading enhanced model... {modelStatus.percent ?? 0}%
                  {" "}({modelStatus.modelSize}). This is a one-time download.
                </p>
              </div>
            )}

            {modelStatus?.status === "error" && (
              <p className="mt-2 text-meta leading-relaxed text-danger">
                {modelStatus.error ||
                  "Enhanced model download failed. Click the switch to try again."}
              </p>
            )}

            {usesRehydra && modelStatus?.status === "ready" && (
              <p className="mt-2 text-meta text-text-muted">
                Enhanced strict redaction is active.
              </p>
            )}

            <p className="mt-3 text-meta text-text-muted">
              {previewLoading
                ? "Computing enhanced preview..."
                : `${activeEntities.length} entities - ${activeMappingCount} mappings hidden`}
            </p>
          </div>

          <p className="text-body leading-relaxed text-text-secondary">
            Built-in redaction hides organizations, people, addresses, emails,
            phones, government IDs, accounts, codenames, and your custom terms.
            Enhanced strict redaction adds the on-device AI redaction model for
            stricter detection and requires a one-time{" "}
            {modelStatus?.modelSize || "~265 MB"} model download.
          </p>

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
              Detected entities and aliases
            </h3>
            {activeEntities.length > 0 ? (
              <div className="scroll-area max-h-56 space-y-1.5 overflow-y-auto rounded-lg border border-border bg-bg p-2">
                {activeEntities.map((entity) => (
                  <div
                    key={`${entity.category}:${entity.canonical}`}
                    className="flex items-start justify-between gap-3 rounded-md px-2 py-1.5 text-xs hover:bg-surface"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded border border-border bg-sidebar px-1.5 py-0.5 text-meta text-text-secondary">
                          {CATEGORY_LABELS[entity.category] || entity.category}
                        </span>
                        <span className="break-words text-text-main">{entity.canonical}</span>
                        <ArrowRightIcon
                          size={12}
                          className="shrink-0 text-text-muted"
                        />
                        <span className="break-words text-accent-strong">{entity.alias}</span>
                      </div>
                      {entity.mappings.length > 1 && (
                        <p className="mt-1 break-words text-meta text-text-muted">
                          Also maps: {entity.mappings.slice(1).map((mapping) => `${mapping.original} -> ${mapping.alias}`).join(", ")}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => keepOriginal(entity.canonical)}
                      className="flex-shrink-0 rounded border border-border px-2 py-0.5 text-meta text-text-secondary hover:text-text-main cursor-pointer"
                    >
                      Keep original
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-border px-3 py-4 text-xs text-text-muted">
                {previewLoading
                  ? "Running on-device AI entity detection..."
                  : "No sensitive entities detected by the current rules. Add custom terms below if needed."}
              </p>
            )}
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
              Custom sensitive terms
            </h3>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                addCustomTerm();
              }}
              className="flex gap-2"
            >
              <input
                value={customTerm}
                onChange={(event) => setCustomTerm(event.target.value)}
                placeholder="Add a term or name to always hide..."
                aria-label="Custom sensitive term"
                className="min-w-0 flex-1 rounded-md border border-border bg-surface px-3 py-2 text-xs text-text-main placeholder-text-muted focus:border-accent"
              />
              <button
                type="submit"
                className="rounded-md bg-accent px-3 py-2 text-xs font-semibold text-accent-foreground cursor-pointer"
              >
                Add term
              </button>
            </form>
            {(privacy.customTerms.length > 0 || privacy.allowTerms.length > 0) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {privacy.customTerms.map((term) => (
                  <button
                    key={`custom-${term}`}
                    type="button"
                    onClick={() => removeCustomTerm(term)}
                    title="Remove custom term"
                    className="inline-flex items-center gap-1 rounded-full border border-evidence-line bg-evidence/10 px-2.5 py-1 text-meta text-evidence cursor-pointer"
                  >
                    Hide: {term}
                    <XIcon size={12} />
                  </button>
                ))}
                {privacy.allowTerms.map((term) => (
                  <button
                    key={`allow-${term}`}
                    type="button"
                    onClick={() => removeAllowTerm(term)}
                    title="Stop allowing original text"
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 text-meta text-text-secondary cursor-pointer"
                  >
                    Keep visible: {term}
                    <XIcon size={12} />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
              Redacted preview
            </h3>
            <pre className="scroll-area max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-bg p-3 text-meta leading-relaxed text-text-secondary">
              {previewLoading
                ? "Running enhanced redaction preview..."
                : activePreview ||
                  "Upload or restore a document to preview redaction."}
            </pre>
            <p className="mt-1.5 text-body text-text-muted">
              This is a local preview of the first part of the document after redaction. Summary requests send redacted document text; questions send redacted retrieved excerpts, your redacted question, and redacted chat history.
            </p>
          </div>
        </div>
      </animated.div>
    </animated.div>
  );
}
