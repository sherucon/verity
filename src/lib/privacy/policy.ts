import { PrivacyEngine, PrivacyOptions, RedactionProfile } from "./types";

export const DEFAULT_PRIVACY_OPTIONS: PrivacyOptions = {
  profile: "standard",
  engine: "builtin",
  customTerms: [],
  allowTerms: [],
};

export function sanitizeTerms(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const term = item.replace(/\s+/g, " ").trim();
    if (!term || term.length > 120) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    terms.push(term);
    if (terms.length >= 100) break;
  }
  return terms;
}

export function parsePrivacyOptions(input: unknown): PrivacyOptions {
  if (!input || typeof input !== "object") {
    return { ...DEFAULT_PRIVACY_OPTIONS };
  }
  const raw = input as Record<string, unknown>;
  const profile: RedactionProfile =
    raw.profile === "strict" ? "strict" : "standard";
  const engine: PrivacyEngine = raw.engine === "rehydra" ? "rehydra" : "builtin";
  return {
    profile,
    engine,
    customTerms: sanitizeTerms(raw.customTerms),
    allowTerms: sanitizeTerms(raw.allowTerms),
  };
}
