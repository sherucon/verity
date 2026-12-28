import type { Anonymizer } from "rehydra";
import {
  createExtractedEntity,
  type ExtractedEntity,
  type PrivacyOptions,
  type RedactionCategory,
} from "./index";

export type RehydraModelState =
  | "idle"
  | "downloading"
  | "ready"
  | "error";

export interface RehydraModelStatus {
  downloaded: boolean;
  status: RehydraModelState;
  percent: number | null;
  bytesDownloaded: number;
  totalBytes: number | null;
  file: string | null;
  error: string | null;
  modelSize: string;
}

interface RehydraGlobalState {
  downloading: boolean;
  percent: number | null;
  bytesDownloaded: number;
  totalBytes: number | null;
  file: string | null;
  error: string | null;
  downloadPromise: Promise<void> | null;
  anonymizer: Promise<Anonymizer> | null;
  detectionCache: Map<string, ExtractedEntity[]>;
}

const globalKey = Symbol.for("__VERITY_REHYDRA_STATE__");
const globalWithState = globalThis as unknown as {
  [globalKey]?: RehydraGlobalState;
};

function getState(): RehydraGlobalState {
  if (!globalWithState[globalKey]) {
    globalWithState[globalKey] = {
      downloading: false,
      percent: null,
      bytesDownloaded: 0,
      totalBytes: null,
      file: null,
      error: null,
      downloadPromise: null,
      anonymizer: null,
      detectionCache: new Map(),
    };
  }
  return globalWithState[globalKey]!;
}

const MODEL_SIZE_LABEL = "~265 MB";
const MODEL_MODE = "quantized" as const;

async function getRehydraModule(): Promise<typeof import("rehydra")> {
  return import("rehydra");
}

export async function getRehydraModelStatus(): Promise<RehydraModelStatus> {
  const state = getState();
  let downloaded = false;
  try {
    const mod = await getRehydraModule();
    downloaded = await mod.isModelDownloaded(MODEL_MODE);
  } catch (error) {
    return {
      downloaded: false,
      status: "error",
      percent: null,
      bytesDownloaded: state.bytesDownloaded,
      totalBytes: state.totalBytes,
      file: state.file,
      error:
        error instanceof Error
          ? error.message
          : "Unable to inspect Rehydra model cache.",
      modelSize: MODEL_SIZE_LABEL,
    };
  }

  if (downloaded) {
    return {
      downloaded: true,
      status: "ready",
      percent: 100,
      bytesDownloaded: state.bytesDownloaded,
      totalBytes: state.totalBytes,
      file: state.file,
      error: null,
      modelSize: MODEL_SIZE_LABEL,
    };
  }

  return {
    downloaded: false,
    status: state.downloading
      ? "downloading"
      : state.error
        ? "error"
        : "idle",
    percent: state.percent,
    bytesDownloaded: state.bytesDownloaded,
    totalBytes: state.totalBytes,
    file: state.file,
    error: state.error,
    modelSize: MODEL_SIZE_LABEL,
  };
}

export async function startRehydraModelDownload(): Promise<RehydraModelStatus> {
  const state = getState();
  const mod = await getRehydraModule();
  const alreadyDownloaded = await mod.isModelDownloaded(MODEL_MODE);
  if (alreadyDownloaded) return getRehydraModelStatus();

  if (!state.downloadPromise) {
    state.downloading = true;
    state.error = null;
    state.percent = 0;
    state.bytesDownloaded = 0;
    state.totalBytes = null;
    state.file = "model.onnx";

    state.downloadPromise = mod
      .downloadModel(
        MODEL_MODE,
        (progress) => {
          state.file = progress.file;
          if (progress.percent !== null) {
            state.percent = Math.max(state.percent ?? 0, progress.percent);
          }
          if (progress.totalBytes !== null) {
            state.totalBytes = progress.totalBytes;
          }
          state.bytesDownloaded = progress.bytesDownloaded;
        },
        () => {
          // Status messages are intentionally not persisted.
        }
      )
      .then(() => {
        state.downloading = false;
        state.percent = 100;
        state.error = null;
      })
      .catch((error) => {
        state.downloading = false;
        state.error =
          error instanceof Error
            ? error.message
            : "Failed to download Rehydra model.";
      })
      .finally(() => {
        state.downloadPromise = null;
      });
  }

  return getRehydraModelStatus();
}

async function resetAnonymizer(state: RehydraGlobalState) {
  if (state.anonymizer) {
    try {
      const anonymizer = await state.anonymizer;
      await anonymizer.dispose();
    } catch {
      // ignore disposal errors
    }
    state.anonymizer = null;
  }
  state.detectionCache.clear();
}

export async function removeRehydraModel(): Promise<RehydraModelStatus> {
  const state = getState();
  const mod = await getRehydraModule();
  await resetAnonymizer(state);
  await mod.clearModelCache(MODEL_MODE);
  state.percent = null;
  state.bytesDownloaded = 0;
  state.totalBytes = null;
  state.file = null;
  state.error = null;
  return getRehydraModelStatus();
}

async function getAnonymizer(): Promise<Anonymizer> {
  const state = getState();
  if (!state.anonymizer) {
    state.anonymizer = (async () => {
      const mod = await getRehydraModule();
      const downloaded = await mod.isModelDownloaded(MODEL_MODE);
      if (!downloaded) {
        throw new Error(
          "Enhanced privacy model is not downloaded. Enable it from the home screen first."
        );
      }
      const anonymizer = mod.createAnonymizer({
        mode: "anonymize",
        ner: {
          mode: MODEL_MODE,
          autoDownload: false,
        },
        semantic: { enabled: false },
        secrets: { enabled: false },
      });
      await anonymizer.initialize();
      return anonymizer;
    })().catch((error) => {
      state.anonymizer = null;
      throw error;
    });
  }
  return state.anonymizer;
}

const GENERIC_LEGAL_ROLES = new Set([
  "landlord",
  "tenant",
  "lessor",
  "lessee",
  "borrower",
  "lender",
  "seller",
  "buyer",
  "licensor",
  "licensee",
  "company",
  "employer",
  "employee",
  "contractor",
  "subcontractor",
  "client",
  "vendor",
  "supplier",
  "provider",
  "customer",
  "party",
  "parties",
  "disclosing party",
  "receiving party",
  "guarantor",
  "assignee",
  "assignor",
  "mortgagor",
  "mortgagee",
  "owner",
  "operator",
  "manager",
  "agent",
  "principal",
]);

function mapRehydraType(
  type: string,
  strict: boolean
): RedactionCategory | null {
  switch (type) {
    case "PERSON":
      return "person";
    case "ORG":
      return "organization";
    case "LOCATION":
      return "location";
    case "ADDRESS":
      return "address";
    case "EMAIL":
      return "email";
    case "PHONE":
      return "phone";
    case "ACCOUNT_NUMBER":
    case "IBAN":
    case "BIC_SWIFT":
    case "CREDIT_CARD":
      return "account";
    case "TAX_ID":
    case "NATIONAL_ID":
    case "DATE_OF_BIRTH":
      return "government_id";
    case "DATE":
      return strict ? "date" : null;
    default:
      return null;
  }
}

function buildRehydraPolicy(
  mod: typeof import("rehydra"),
  strict: boolean
): Partial<import("rehydra").AnonymizationPolicy> {
  const { PIIType } = mod;
  const nerTypes = [
    PIIType.PERSON,
    PIIType.ORG,
    PIIType.LOCATION,
    PIIType.ADDRESS,
  ];
  const regexTypes = [
    PIIType.EMAIL,
    PIIType.PHONE,
    PIIType.IBAN,
    PIIType.CREDIT_CARD,
    PIIType.ACCOUNT_NUMBER,
    PIIType.TAX_ID,
    PIIType.NATIONAL_ID,
  ];
  if (strict) regexTypes.push(PIIType.DATE);
  const enabledTypes = new Set([...nerTypes, ...regexTypes]);
  return mod.mergePolicy({
    enabledTypes,
    regexEnabledTypes: new Set(regexTypes),
    nerEnabledTypes: new Set(nerTypes),
    reuseIdsForRepeatedPII: true,
    enableLeakScan: false,
  });
}

function hashText(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${(hash >>> 0).toString(16)}:${text.length}`;
}

export async function detectRehydraEntities(
  documentText: string,
  options: PrivacyOptions
): Promise<ExtractedEntity[]> {
  const state = getState();
  const strict = options.profile === "strict";
  const cacheKey = `v3:${hashText(documentText)}:${strict ? "strict" : "standard"}`;
  const cached = state.detectionCache.get(cacheKey);
  if (cached) return cached;

  const mod = await getRehydraModule();
  const anonymizer = await getAnonymizer();
  const normalizedText = documentText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const result = await anonymizer.anonymize(
    normalizedText,
    "en",
    buildRehydraPolicy(mod, strict)
  );

  const grouped = new Map<
    string,
    {
      category: RedactionCategory;
      canonical: string;
      surfaces: Set<string>;
    }
  >();

  for (const entity of result.entities) {
    const category = mapRehydraType(entity.type, strict);
    if (!category) continue;
    const surface = normalizedText
      .slice(entity.start, entity.end)
      .replace(/\s+/g, " ")
      .trim();
    if (surface.length < 3) continue;
    if (
      (category === "organization" ||
        category === "person" ||
        category === "location") &&
      /^[a-z]+$/.test(surface)
    ) {
      continue;
    }
    if (
      (category === "organization" || category === "person") &&
      GENERIC_LEGAL_ROLES.has(surface.toLowerCase())
    ) {
      continue;
    }
    if (category === "organization") {
      const suffixes = surface.match(
        /\b(?:inc|llc|llp|lp|corp|corporation|ltd|limited|company|co|plc|partnership)\b\.?/gi
      );
      if (suffixes && suffixes.length > 1) continue;
    }
    const key = `${category}:${surface.toLowerCase()}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.surfaces.add(surface);
    } else {
      grouped.set(key, {
        category,
        canonical: surface,
        surfaces: new Set([surface]),
      });
    }
  }

  const extracted: ExtractedEntity[] = [];
  for (const item of grouped.values()) {
    const entity = createExtractedEntity(
      item.category,
      item.canonical,
      Array.from(item.surfaces)
    );
    if (entity) extracted.push(entity);
  }

  if (state.detectionCache.size >= 8) {
    const firstKey = state.detectionCache.keys().next().value;
    if (firstKey !== undefined) state.detectionCache.delete(firstKey);
  }
  state.detectionCache.set(cacheKey, extracted);
  return extracted;
}
