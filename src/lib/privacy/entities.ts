import {
  ExtractedEntity,
  PrivacyOptions,
  RedactionCategory,
  SurfaceForm,
} from "./types";

export function normalizeTextForPrivacy(text: string): string {
  return text
    .replace(/[-–]\s*\n\s*(?=[a-z])/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeKey(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function canonicalKey(category: RedactionCategory, canonical: string): string {
  return `${category}:${canonical.toLowerCase().replace(/\s+/g, " ").trim()}`;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formToPattern(form: string): string {
  return form
    .trim()
    .split(/\s+/)
    .map(escapeRegExp)
    .join("\\s+");
}

interface EntityBucket {
  map: Map<string, ExtractedEntity>;
}

function addEntity(
  bucket: EntityBucket,
  category: RedactionCategory,
  canonical: string,
  surfaces: SurfaceForm[]
): ExtractedEntity {
  const key = canonicalKey(category, canonical);
  const existing = bucket.map.get(key);
  if (existing) {
    const seen = new Set(
      existing.surfaces.map((surface) => normalizeKey(surface.text))
    );
    for (const surface of surfaces) {
      const surfaceKey = normalizeKey(surface.text);
      if (!surface.text || seen.has(surfaceKey)) continue;
      seen.add(surfaceKey);
      existing.surfaces.push(surface);
    }
    return existing;
  }
  const entity: ExtractedEntity = {
    key,
    category,
    canonical: canonical.replace(/\s+/g, " ").trim(),
    surfaces: [],
  };
  const seen = new Set<string>();
  for (const surface of surfaces) {
    const surfaceKey = normalizeKey(surface.text);
    if (!surface.text || seen.has(surfaceKey)) continue;
    seen.add(surfaceKey);
    entity.surfaces.push({ ...surface, text: surface.text.trim() });
  }
  bucket.map.set(key, entity);
  return entity;
}

const LEADING_ORG_STOP_WORDS = new Set([
  "The",
  "This",
  "That",
  "These",
  "Those",
  "Each",
  "Any",
  "Such",
  "Its",
  "Their",
  "Our",
  "Your",
  "By",
  "Whereas",
  "Now",
  "Therefore",
  "In",
  "For",
  "On",
  "At",
  "To",
  "Of",
  "And",
  "Or",
  "But",
  "If",
  "As",
  "All",
  "No",
  "Not",
  "Certain",
  "Agreement",
  "Contract",
  "Lease",
  "Services",
  "Software",
  "Commercial",
  "Master",
  "Date",
  "Effective",
  "Executed",
  "Party",
  "Parties",
  "Notice",
  "Contact",
  "Email",
  "Title",
  "Name",
  "Signature",
  "Address",
  "Exhibit",
  "Schedule",
  "Section",
  "Annex",
  "From",
  "Between",
]);

const SHORT_FORM_STOP_WORDS = new Set([
  "The",
  "This",
  "That",
  "These",
  "Those",
  "Each",
  "Any",
  "Such",
  "Company",
  "Group",
  "Partners",
  "Partnership",
  "Ventures",
  "Holdings",
  "Services",
  "Software",
  "Solutions",
  "Systems",
  "International",
  "Global",
  "National",
  "American",
  "United",
  "General",
  "First",
  "New",
  "North",
  "South",
  "East",
  "West",
  "Capital",
  "Property",
  "Properties",
  "Management",
  "Enterprises",
  "Industries",
  "Associates",
  "Association",
  "Foundation",
  "Trust",
  "Bank",
]);

const ORG_TOKEN = String.raw`\p{Lu}[\p{L}\p{N}&'’\-]*`;
const ORG_SUFFIX = String.raw`(?:Inc\.?|Incorporated|LLC|L\.L\.C\.?|LLP|L\.L\.P\.?|LP|L\.P\.?|Corp\.?|Corporation|Ltd\.?|Limited|Company|Co\.?|PLC|Partnership|Association|Associates)`;
const ORG_REGEX = new RegExp(
  String.raw`(?:^|[^\p{L}\p{N}])(${ORG_TOKEN}(?:(?:,\s+|\s+)${ORG_TOKEN}){0,5}?(?:,\s+|\s+)${ORG_SUFFIX})(?![\p{L}\p{N}])`,
  "gu"
);

const ORG_SUFFIX_END =
  /^(.*?)(,\s+|\s+)(Inc\.?|Incorporated|LLC|L\.L\.C\.?|LLP|L\.L\.P\.?|LP|L\.P\.?|Corp\.?|Corporation|Ltd\.?|Limited|Company|Co\.?|PLC|Partnership|Association|Associates)$/i;

const LEADING_ORG_STOP_WORDS_LOWER = new Set(
  Array.from(LEADING_ORG_STOP_WORDS).map((word) => word.toLowerCase())
);
const SHORT_FORM_STOP_WORDS_LOWER = new Set(
  Array.from(SHORT_FORM_STOP_WORDS).map((word) => word.toLowerCase())
);

const PERSON_NAME = String.raw`[A-Z][A-Za-z'’-]+(?:\s+(?!Name\b|Title\b|Date\b|By\b|Signature\b)[A-Z]\.)?(?:\s+(?!Name\b|Title\b|Date\b|By\b|Signature\b)[A-Z][A-Za-z'’-]+){1,2}`;
const PERSON_REGEXES = [
  new RegExp(String.raw`\bName:\s*(${PERSON_NAME})`, "g"),
  new RegExp(String.raw`\b(?:Signed by|Executed by):\s*(${PERSON_NAME})`, "g"),
];

const ADDRESS_WITH_ZIP_REGEX =
  /\b\d{1,6}\s+[A-Za-z0-9.'’&-](?:[A-Za-z0-9.'’&\s-]{2,60}?)(?:,\s*(?:Suite|Ste\.?|Floor|Fl\.?|Unit)\s*[A-Za-z0-9-]+)?,\s*[A-Z][A-Za-z .]+,\s*[A-Z][A-Za-z .]+\s+\d{5}(?:-\d{4})?\b/g;

const ADDRESS_STREET_REGEX =
  /\b\d{1,6}\s+(?:[A-Z][A-Za-z.'’&-]*\s+){0,4}(?:Street|St\.?|Avenue|Ave\.?|Road|Rd\.?|Boulevard|Blvd\.?|Way|Drive|Dr\.?|Lane|Ln\.?|Place|Pl\.?|Court|Ct\.?|Square|Sq\.?|Parkway|Pkwy\.?)\b(?:,\s*(?:Suite|Ste\.?|Floor|Fl\.?|Unit)\s*[A-Za-z0-9-]+)?(?:,\s*[A-Z][A-Za-z .]+,\s*[A-Z][A-Za-z .]+\s+\d{5}(?:-\d{4})?)?/g;

const EMAIL_REGEX =
  /\b[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+\b/g;

const PHONE_REGEX =
  /(?:\+?1[-.\s]?)?(?:\(\d{3}\)[-.\s]?|\d{3}[-.\s])\d{3}[-.\s]\d{4}\b/g;

const SSN_REGEX = /\b\d{3}-\d{2}-\d{4}\b/g;
const EIN_REGEX = /\b\d{2}-\d{7}\b/g;
const ACCOUNT_REGEX =
  /\b(?:Account|Acct\.?|A\/C)\s*(?:No\.?|Number|#)?\s*[:\-]?\s*([A-Z0-9][A-Z0-9-]{4,})\b/gi;
const ROUTING_REGEX =
  /\bRouting\s*(?:No\.?|Number|#)?\s*[:\-]?\s*(\d{9})\b/gi;

const CODENAME_REGEX = /\b(Project|Code\s*Name|Codename)\s+([A-Z][A-Za-z0-9-]{2,})\b/g;

const STRICT_DATE_REGEXES = [
  /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4}\b/g,
  /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g,
];

const STRICT_AMOUNT_REGEX = /\$\s?\d[\d,]*(?:\.\d{2})?\b/g;

function extractOrganizations(bucket: EntityBucket, normalized: string) {
  for (const match of normalized.matchAll(ORG_REGEX)) {
    let raw = match[1].replace(/\s+/g, " ").trim();
    const tokens = raw.split(" ");
    while (
      tokens.length > 1 &&
      LEADING_ORG_STOP_WORDS_LOWER.has(tokens[0].toLowerCase())
    ) {
      tokens.shift();
    }
    raw = tokens.join(" ").trim();
    if (!raw) continue;

    const suffixMatch = raw.match(ORG_SUFFIX_END);
    if (!suffixMatch) continue;
    const base = suffixMatch[1].replace(/[,\s]+$/, "").trim();
    if (!base) continue;
    const baseTokens = base.split(/\s+/);
    if (baseTokens.length === 0) continue;

    const surfaces: SurfaceForm[] = [{ text: raw, kind: "full" }];
    for (let count = 1; count <= baseTokens.length; count++) {
      const prefix = baseTokens.slice(0, count).join(" ");
      if (prefix.length < 3) continue;
      if (count === 1 && SHORT_FORM_STOP_WORDS_LOWER.has(prefix.toLowerCase())) {
        continue;
      }
      if (
        count < baseTokens.length &&
        SHORT_FORM_STOP_WORDS_LOWER.has(prefix.toLowerCase())
      ) {
        continue;
      }
      surfaces.push({
        text: prefix,
        kind: count === baseTokens.length ? "base" : "prefix",
        prefixTokens: count,
      });
    }
    addEntity(bucket, "organization", raw, surfaces);
  }
}

function extractPeople(bucket: EntityBucket, normalized: string) {
  for (const regex of PERSON_REGEXES) {
    regex.lastIndex = 0;
    for (const match of normalized.matchAll(regex)) {
      const name = match[1].replace(/\s+/g, " ").trim();
      if (!name) continue;
      addEntity(bucket, "person", name, [{ text: name, kind: "full" }]);
    }
  }
}

function extractAddresses(bucket: EntityBucket, normalized: string) {
  const found: string[] = [];
  for (const match of normalized.matchAll(ADDRESS_WITH_ZIP_REGEX)) {
    const address = match[0].replace(/\s+/g, " ").trim();
    if (!found.some((item) => item.includes(address))) found.push(address);
  }
  const existing = [...found];
  for (const match of normalized.matchAll(ADDRESS_STREET_REGEX)) {
    const address = match[0].replace(/\s+/g, " ").trim();
    const covered = existing.some(
      (item) => item === address || item.includes(address) || address.includes(item)
    );
    if (!covered && !found.some((item) => item.includes(address))) {
      found.push(address);
      existing.push(address);
    }
  }
  for (const address of found) {
    addEntity(bucket, "address", address, [{ text: address, kind: "value" }]);
  }
}

function extractSimpleMatches(
  bucket: EntityBucket,
  category: RedactionCategory,
  normalized: string,
  regex: RegExp,
  group: number = 0
) {
  regex.lastIndex = 0;
  for (const match of normalized.matchAll(regex)) {
    const value = (match[group] || "").replace(/\s+/g, " ").trim();
    if (!value) continue;
    if (category === "phone" && value.replace(/\D/g, "").length < 10) continue;
    addEntity(bucket, category, value, [{ text: value, kind: "value" }]);
  }
}

function extractCodenames(bucket: EntityBucket, normalized: string) {
  for (const match of normalized.matchAll(CODENAME_REGEX)) {
    const prefix = match[1].replace(/\s+/g, " ");
    const name = match[2];
    const full = `${prefix} ${name}`;
    addEntity(bucket, "codename", full, [{ text: full, kind: "full" }]);
  }
}

function extractAccountIds(bucket: EntityBucket, normalized: string) {
  extractSimpleMatches(bucket, "account", normalized, ACCOUNT_REGEX, 1);
  extractSimpleMatches(bucket, "account", normalized, ROUTING_REGEX, 1);
}

function extractStrictValues(bucket: EntityBucket, normalized: string) {
  for (const regex of STRICT_DATE_REGEXES) {
    regex.lastIndex = 0;
    for (const match of normalized.matchAll(regex)) {
      const value = match[0].trim();
      if (value) addEntity(bucket, "date", value, [{ text: value, kind: "value" }]);
    }
  }
  STRICT_AMOUNT_REGEX.lastIndex = 0;
  for (const match of normalized.matchAll(STRICT_AMOUNT_REGEX)) {
    const value = match[0].trim();
    if (value) addEntity(bucket, "amount", value, [{ text: value, kind: "value" }]);
  }
}

function extractCustomAndAllowlisted(
  bucket: EntityBucket,
  options: PrivacyOptions
) {
  const customTerms = (options.customTerms || []).map((term) => term.trim()).filter(Boolean);
  customTerms.sort((a, b) => a.localeCompare(b));
  for (const term of customTerms) {
    const normalizedTerm = term.replace(/\s+/g, " ").trim();
    if (!normalizedTerm) continue;
    const termKey = normalizeKey(normalizedTerm);
    let alreadyCovered = false;
    for (const entity of bucket.map.values()) {
      if (normalizeKey(entity.canonical) === termKey) {
        alreadyCovered = true;
        break;
      }
      if (entity.surfaces.some((surface) => normalizeKey(surface.text) === termKey)) {
        alreadyCovered = true;
        break;
      }
    }
    if (alreadyCovered) continue;
    addEntity(bucket, "custom", normalizedTerm, [
      { text: normalizedTerm, kind: "value" },
    ]);
  }

  const allowKeys = new Set(
    (options.allowTerms || []).map((term) => normalizeKey(term))
  );
  if (allowKeys.size === 0) return;
  for (const [key, entity] of bucket.map) {
    const canonicalAllowed = allowKeys.has(normalizeKey(entity.canonical));
    const surfaceAllowed = entity.surfaces.some((surface) =>
      allowKeys.has(normalizeKey(surface.text))
    );
    if (canonicalAllowed || surfaceAllowed) {
      bucket.map.delete(key);
    }
  }
}

export function extractEntities(
  documentText: string,
  options: PrivacyOptions
): ExtractedEntity[] {
  const normalized = normalizeTextForPrivacy(documentText);
  const bucket: EntityBucket = { map: new Map() };
  if (!normalized) return [];

  extractOrganizations(bucket, normalized);
  extractPeople(bucket, normalized);
  extractAddresses(bucket, normalized);
  extractSimpleMatches(bucket, "email", normalized, EMAIL_REGEX);
  extractSimpleMatches(bucket, "phone", normalized, PHONE_REGEX);
  extractSimpleMatches(bucket, "government_id", normalized, SSN_REGEX);
  extractSimpleMatches(bucket, "government_id", normalized, EIN_REGEX);
  extractAccountIds(bucket, normalized);
  extractCodenames(bucket, normalized);
  if (options.profile === "strict") {
    extractStrictValues(bucket, normalized);
  }
  extractCustomAndAllowlisted(bucket, options);

  return Array.from(bucket.map.values()).sort((a, b) => {
    return a.category.localeCompare(b.category) || a.canonical.localeCompare(b.canonical);
  });
}

export function createExtractedEntity(
  category: RedactionCategory,
  canonical: string,
  surfaceTexts: string[]
): ExtractedEntity | null {
  const cleanCanonical = canonical.replace(/\s+/g, " ").trim();
  if (!cleanCanonical) return null;
  const bucket: EntityBucket = { map: new Map() };
  const surfaces: SurfaceForm[] = surfaceTexts
    .map((text) => text.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map((text) => ({ text, kind: "full" as const }));
  const entity = addEntity(bucket, category, cleanCanonical, surfaces);
  return entity.surfaces.length > 0 ? entity : null;
}

export function mergeExtractedEntities(
  base: ExtractedEntity[],
  extra: ExtractedEntity[]
): ExtractedEntity[] {
  const bucket: EntityBucket = { map: new Map() };
  const existingSurfaceKeys = new Set<string>();
  const comparisonKey = (text: string) =>
    normalizeKey(text).replace(/[\s.,;:]+$/g, "");
  for (const entity of base) {
    const copy: ExtractedEntity = {
      ...entity,
      surfaces: entity.surfaces.map((surface) => ({ ...surface })),
    };
    bucket.map.set(copy.key, copy);
    for (const surface of copy.surfaces) {
      existingSurfaceKeys.add(comparisonKey(surface.text));
    }
  }
  for (const entity of extra) {
    if (existingSurfaceKeys.has(comparisonKey(entity.canonical))) continue;
    const surfaces = entity.surfaces.filter(
      (surface) => !existingSurfaceKeys.has(comparisonKey(surface.text))
    );
    if (surfaces.length === 0) continue;
    const added = addEntity(bucket, entity.category, entity.canonical, surfaces);
    for (const surface of added.surfaces) {
      existingSurfaceKeys.add(comparisonKey(surface.text));
    }
  }
  return Array.from(bucket.map.values());
}

export { escapeRegExp, formToPattern, normalizeKey };
