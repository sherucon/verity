export type RedactionProfile = "standard" | "strict";
export type PrivacyEngine = "builtin" | "rehydra";

export interface PrivacyOptions {
  profile: RedactionProfile;
  engine?: PrivacyEngine;
  customTerms?: string[];
  allowTerms?: string[];
}

export type RedactionCategory =
  | "organization"
  | "person"
  | "location"
  | "address"
  | "email"
  | "phone"
  | "government_id"
  | "account"
  | "codename"
  | "date"
  | "amount"
  | "custom";

export interface SurfaceForm {
  text: string;
  kind: "full" | "base" | "prefix" | "value";
  prefixTokens?: number;
}

export interface ExtractedEntity {
  key: string;
  category: RedactionCategory;
  canonical: string;
  surfaces: SurfaceForm[];
}

export interface EntityMapping {
  original: string;
  alias: string;
}

export interface PrivacyEntity {
  canonical: string;
  category: RedactionCategory;
  alias: string;
  mappings: EntityMapping[];
}

export interface StreamRehydrator {
  push(chunk: string): string;
  flush(): string;
}

export interface PrivacyContext {
  options: PrivacyOptions;
  entities: PrivacyEntity[];
  redact(text: string): string;
  rehydrate(text: string): string;
  createStreamRehydrator(): StreamRehydrator;
}
