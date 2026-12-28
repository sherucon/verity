import {
  buildPrivacyContext,
  createPrivacyContextFromEntities,
  extractEntities,
  mergeExtractedEntities,
  parsePrivacyOptions,
  type PrivacyContext,
  type PrivacyEngine,
} from "./index";
import { detectRehydraEntities } from "./rehydra";

export interface PrivacyBuildResult {
  context: PrivacyContext;
  engineUsed: PrivacyEngine;
  fallbackReason?: string;
}

export async function buildPrivacyContextForRequest(
  documentText: string,
  options?: unknown
): Promise<PrivacyBuildResult> {
  const opts = parsePrivacyOptions(options);
  if (opts.engine !== "rehydra") {
    return {
      context: buildPrivacyContext(documentText, opts),
      engineUsed: "builtin",
    };
  }

  try {
    const rehydraExtracted = await detectRehydraEntities(documentText, opts);
    const builtinExtracted = extractEntities(documentText, opts);
    const merged = mergeExtractedEntities(builtinExtracted, rehydraExtracted);
    return {
      context: createPrivacyContextFromEntities(documentText, opts, merged),
      engineUsed: "rehydra",
    };
  } catch (error) {
    const reason =
      error instanceof Error ? error.message : "Rehydra detection failed.";
    console.warn(
      "[privacy] Enhanced privacy unavailable, using built-in redaction:",
      reason
    );
    return {
      context: buildPrivacyContext(documentText, opts),
      engineUsed: "builtin",
      fallbackReason: reason,
    };
  }
}
