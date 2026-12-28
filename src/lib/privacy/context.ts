import {
  EntityMapping,
  ExtractedEntity,
  PrivacyContext,
  PrivacyEntity,
  PrivacyOptions,
  StreamRehydrator,
} from "./types";
import { extractEntities, normalizeKey, formToPattern } from "./entities";
import { buildAliases } from "./aliases";
import { parsePrivacyOptions } from "./policy";

function buildMatcher(forms: string[]): RegExp | null {
  const unique = Array.from(
    new Map(
      forms.map((form) => [normalizeKey(form), form.replace(/\s+/g, " ").trim()])
    ).values()
  )
    .filter((form) => form.length > 0)
    .sort((a, b) => b.length - a.length);
  if (unique.length === 0) return null;
  const pattern = unique.map(formToPattern).join("|");
  return new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`,
    "giu"
  );
}

function buildForwardMap(entities: PrivacyEntity[]): Map<string, string> {
  const pairs: EntityMapping[] = entities.flatMap((entity) => entity.mappings);
  const sorted = pairs
    .slice()
    .sort((a, b) => b.original.length - a.original.length);
  const map = new Map<string, string>();
  for (const pair of sorted) {
    const key = normalizeKey(pair.original);
    if (!map.has(key)) map.set(key, pair.alias);
  }
  return map;
}

function buildReverseMap(entities: PrivacyEntity[]): Map<string, string> {
  const pairs: EntityMapping[] = entities.flatMap((entity) => entity.mappings);
  const sorted = pairs.slice().sort((a, b) => b.alias.length - a.alias.length);
  const map = new Map<string, string>();
  for (const pair of sorted) {
    const key = normalizeKey(pair.alias);
    if (!map.has(key)) map.set(key, pair.original);
  }
  return map;
}

function buildStreamRehydrator(reverseMap: Map<string, string>): StreamRehydrator {
  const entries = Array.from(reverseMap.entries())
    .map(([aliasLower, original]) => ({ aliasLower, original }))
    .sort((a, b) => b.aliasLower.length - a.aliasLower.length);

  if (entries.length === 0) {
    return {
      push: (chunk: string) => chunk,
      flush: () => "",
    };
  }

  let buffer = "";

  const drain = (final: boolean): string => {
    let out = "";
    while (buffer.length > 0) {
      const lower = buffer.toLowerCase();
      let match: { aliasLower: string; original: string } | null = null;
      let hold = false;

      for (const entry of entries) {
        if (lower.startsWith(entry.aliasLower)) {
          if (!match || entry.aliasLower.length > match.aliasLower.length) {
            match = entry;
          }
        } else if (!final && entry.aliasLower.startsWith(lower)) {
          hold = true;
        }
      }

      if (!final && hold) break;

      if (match) {
        out += match.original;
        buffer = buffer.slice(match.aliasLower.length);
        continue;
      }

      out += buffer[0];
      buffer = buffer.slice(1);
    }
    return out;
  };

  return {
    push(chunk: string): string {
      buffer += chunk;
      return drain(false);
    },
    flush(): string {
      return drain(true);
    },
  };
}

export function createPrivacyContextFromEntities(
  documentText: string,
  options: PrivacyOptions,
  extracted: ExtractedEntity[]
): PrivacyContext {
  const opts = parsePrivacyOptions(options);
  const entities = buildAliases(documentText, extracted);
  const forwardMap = buildForwardMap(entities);
  const reverseMap = buildReverseMap(entities);

  const forwardPattern = buildMatcher(Array.from(forwardMap.keys()));
  const reversePattern = buildMatcher(Array.from(reverseMap.keys()));

  const redact = (text: string): string => {
    if (!text || !forwardPattern) return text;
    return text.replace(forwardPattern, (match) => {
      return forwardMap.get(normalizeKey(match)) ?? match;
    });
  };

  const rehydrate = (text: string): string => {
    if (!text || !reversePattern) return text;
    return text.replace(reversePattern, (match) => {
      return reverseMap.get(normalizeKey(match)) ?? match;
    });
  };

  return {
    options: opts,
    entities,
    redact,
    rehydrate,
    createStreamRehydrator: () => buildStreamRehydrator(reverseMap),
  };
}

export function buildPrivacyContext(
  documentText: string,
  options?: Partial<PrivacyOptions> | null
): PrivacyContext {
  const opts = parsePrivacyOptions(options);
  return createPrivacyContextFromEntities(
    documentText,
    opts,
    extractEntities(documentText, opts)
  );
}

export function countMappings(entities: PrivacyEntity[]): number {
  return entities.reduce((sum, entity) => sum + entity.mappings.length, 0);
}
