import {
  EntityMapping,
  ExtractedEntity,
  PrivacyEntity,
  RedactionCategory,
} from "./types";
import {
  escapeRegExp,
  normalizeTextForPrivacy,
} from "./entities";

const ORG_BASE_POOL = [
  "ABC",
  "Cobalt",
  "Meridian",
  "Northwind",
  "Solstice",
  "Vertex",
  "Beacon",
  "Cascade",
  "Summit",
  "Quarry",
  "Redwood",
  "Sterling",
  "Lumen",
  "Willow",
  "Atlas",
  "Apex",
  "Harbor",
  "Orchard",
  "Sable",
  "Citadel",
  "Cobalt Systems",
  "Blue Harbor",
  "Cedar Grove",
  "Ironwood",
  "Meridian Peak",
  "Northwind Labs",
  "Silverline Works",
  "Clearwater Group",
  "Redwood Holdings",
  "Beacon Partners",
  "Apex Dynamics",
  "Atlas Ventures",
  "Vanguard Tech",
  "Pinnacle Data",
  "Brightpath Solutions",
  "Cedar Ridge Capital",
  "Blue Harbor Systems",
  "Meridian Peak Holdings",
  "Northwind Ventures Group",
  "Silverline Technologies",
  "Clearwater Capital Partners",
  "Redwood Global Holdings",
  "Beacon Ridge Enterprises",
  "Cascade Peak Systems",
  "Summit Harbor Partners",
  "Northwind Global Technologies",
  "Cedar Ridge Capital Partners",
  "Blue Harbor Life Sciences",
  "Meridian Peak Holdings Group",
  "Silverline Technologies Group",
  "Clearwater Capital Partners Fund",
  "Northwind Global Technologies Group",
  "Cedar Ridge Capital Partners Group",
  "Blue Harbor Life Sciences Holdings",
  "Meridian Peak Holdings Group Trust",
  "Silverline Technologies Group International",
];

const PERSON_POOL = [
  "Jordan Ellis",
  "Morgan Reed",
  "Taylor Brooks",
  "Casey Morgan",
  "Riley Chen",
  "Avery Patel",
  "Quinn Murphy",
  "Drew Nakamura",
  "Rowan Foster",
  "Sage Bennett",
  "Emery Collins",
  "Finley Grant",
  "Harper Lewis",
  "Kendall Price",
  "Marlow Hayes",
  "Noor Rahman",
  "Arden Cole",
  "Blake Sutton",
  "Devon Park",
  "Elliot Shaw",
  "Frankie Morales",
  "Greer Hamilton",
  "Hollis Turner",
  "Indigo Reyes",
  "Jamie Okafor",
  "Kai Lindqvist",
  "Logan Fischer",
  "Micah Alvarez",
  "Nico Barnard",
  "Oakley Simmons",
];

const MIDDLE_INITIALS = ["A.", "B.", "C.", "D.", "E.", "F.", "J.", "K.", "L.", "M.", "R.", "S."];

const ADDRESS_POOL = [
  "4100 Cedar Avenue, Springfield, Illinois 62704",
  "2200 Birchwood Lane, Portland, Oregon 97205",
  "780 Market Street, Suite 900, Denver, Colorado 80202",
  "155 Riverbend Drive, Austin, Texas 78701",
  "940 Pinecrest Boulevard, Raleigh, North Carolina 27601",
  "6300 Meadowbrook Way, Columbus, Ohio 43215",
  "1850 Lakeshore Drive, Milwaukee, Wisconsin 53202",
  "3125 Orchard Park Road, Nashville, Tennessee 37203",
  "5060 Maple Crest Court, Boise, Idaho 83702",
  "2710 Sunridge Avenue, Tucson, Arizona 85701",
];

const LOCATION_POOL = [
  "Springfield, Illinois",
  "Portland, Oregon",
  "Denver, Colorado",
  "Austin, Texas",
  "Raleigh, North Carolina",
  "Columbus, Ohio",
  "Milwaukee, Wisconsin",
  "Nashville, Tennessee",
  "Boise, Idaho",
  "Tucson, Arizona",
];

const EMAIL_POOL = [
  "contact@northwind-example.com",
  "legal@cobalt-example.com",
  "notices@blueharbor-example.com",
  "counsel@meridian-example.com",
  "admin@cedarridge-example.com",
  "privacy@silverline-example.com",
  "procurement@atlas-example.com",
  "info@clearwater-example.com",
];

const CODENAME_POOL = [
  "Borealis",
  "Keystone",
  "Lantern",
  "Nimbus",
  "Quartz",
  "Saffron",
  "Tundra",
  "Vesper",
  "Zephyr",
  "Halcyon",
  "Cinder",
  "Marlin",
  "Onyx",
  "Peregrine",
];

const ORG_SUFFIX_END =
  /^(.*?)(,\s+|\s+)(Inc\.?|Incorporated|LLC|L\.L\.C\.?|LLP|L\.L\.P\.?|LP|L\.P\.?|Corp\.?|Corporation|Ltd\.?|Limited|Company|Co\.?|PLC|Partnership|Association|Associates)$/i;

const DIGIT_MAP: Record<string, string> = {
  "0": "7",
  "1": "3",
  "2": "5",
  "3": "8",
  "4": "1",
  "5": "9",
  "6": "2",
  "7": "4",
  "8": "6",
  "9": "0",
};

function replaceDigits(value: string): string {
  return value.replace(/\d/g, (digit) => DIGIT_MAP[digit] ?? digit);
}

function shiftAlphaNumeric(value: string): string {
  return replaceDigits(value).replace(/[A-Za-z]/g, (char) => {
    const base = char >= "a" ? 97 : 65;
    const code = char.charCodeAt(0) - base;
    return String.fromCharCode(base + ((code + 3) % 26));
  });
}

const DATE_POOL_NAMED = [
  "March 15, 2031",
  "August 22, 2029",
  "November 7, 2030",
  "April 3, 2028",
  "September 18, 2032",
  "June 11, 2033",
  "February 25, 2027",
  "October 30, 2034",
];

const DATE_POOL_NUMERIC = [
  "03/15/2031",
  "08/22/2029",
  "11/07/2030",
  "04/03/2028",
  "09/18/2032",
  "06/11/2033",
  "02/25/2027",
  "10/30/2034",
];

function transformAmount(value: string): string {
  return replaceDigits(value);
}

function phraseAppearsInText(lowerText: string, phrase: string): boolean {
  const normalized = phrase.toLowerCase().replace(/\s+/g, " ").trim();
  if (!normalized) return false;
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])${escapeRegExp(normalized).replace(/\s+/g, "\\s+")}(?![\\p{L}\\p{N}])`,
    "u"
  );
  return pattern.test(lowerText);
}

function uniqueAliasIsSafe(
  aliases: string[],
  lowerText: string,
  usedAliases: Set<string>,
  originalSurfaces: Set<string>
): boolean {
  const local = new Set<string>();
  for (const alias of aliases) {
    const key = alias.toLowerCase();
    if (local.has(key)) return false;
    local.add(key);
    if (usedAliases.has(key)) return false;
    if (originalSurfaces.has(key)) return false;
    if (phraseAppearsInText(lowerText, alias)) return false;
  }
  return true;
}

class AliasAllocator {
  private usedAliases = new Set<string>();
  private lowerText: string;
  private originalSurfaces: Set<string>;
  private fallbackCounter = 0;

  constructor(documentText: string, entities: ExtractedEntity[]) {
    this.lowerText = normalizeTextForPrivacy(documentText).toLowerCase();
    this.originalSurfaces = new Set(
      entities.flatMap((entity) =>
        entity.surfaces.map((surface) =>
          surface.text.toLowerCase().replace(/\s+/g, " ").trim()
        )
      )
    );
  }

  isAvailable(aliases: string[]): boolean {
    return uniqueAliasIsSafe(
      aliases,
      this.lowerText,
      this.usedAliases,
      this.originalSurfaces
    );
  }

  reserve(aliases: string[]) {
    for (const alias of aliases) {
      this.usedAliases.add(alias.toLowerCase());
    }
  }

  nextFallbackBase(requiredTokens: number): string[] {
    this.fallbackCounter++;
    const bases = [
      "Zenith Nova Crestline",
      "Bluepeak Maplewood Silvercrest",
      "Crestline Harbor Ironwood",
      "Maplewood Summit Cedar",
    ];
    const words = bases[this.fallbackCounter % bases.length].split(" ");
    const result = words.slice(0, Math.max(requiredTokens, 1));
    const fillers = ["Group", "Holdings", "Ventures", "Partners"];
    let i = 0;
    while (result.length < requiredTokens) {
      result.push(fillers[i % fillers.length]);
      i++;
    }
    return result;
  }
}

function alignAliasBase(
  poolEntry: string,
  requiredTokens: number
): string[] {
  const tokens = poolEntry.split(/\s+/);
  const result = tokens.slice();
  while (result.length < requiredTokens) {
    result.push("Partners");
  }
  return result;
}

function aliasForOrganization(
  entity: ExtractedEntity,
  allocator: AliasAllocator,
  usedCount: { count: number }
): PrivacyEntity | null {
  const suffixMatch = entity.canonical.match(ORG_SUFFIX_END);
  const hasSuffix = Boolean(suffixMatch);
  const originalBase = hasSuffix
    ? suffixMatch![1].replace(/[,\s]+$/, "").trim()
    : entity.canonical.replace(/[,\s]+$/, "").trim();
  const separator = hasSuffix ? suffixMatch![2] : "";
  const suffix = hasSuffix ? suffixMatch![3] : "";
  const originalBaseTokens = Math.max(1, originalBase.split(/\s+/).length);
  const needsComma = separator.includes(",");
  const withEnoughTokens = ORG_BASE_POOL.filter(
    (entry) => entry.split(/\s+/).length >= originalBaseTokens
  );
  const exactLength = withEnoughTokens.filter(
    (entry) => entry.split(/\s+/).length === originalBaseTokens
  );
  const pool = exactLength.length > 0 ? exactLength : withEnoughTokens;

  for (let attempt = 0; attempt < pool.length + 6; attempt++) {
    const candidate =
      attempt < pool.length
        ? pool[(attempt + usedCount.count) % pool.length]
        : allocator.nextFallbackBase(originalBaseTokens).join(" ");
    const baseTokens = alignAliasBase(candidate, originalBaseTokens);
    const aliasBase = baseTokens.join(" ");
    const aliasFull = hasSuffix
      ? `${aliasBase}${needsComma ? ", " : " "}${suffix}`
      : aliasBase;

    const variantMap = new Map<string, string>();
    for (const surface of entity.surfaces) {
      let aliasVariant: string;
      if (surface.kind === "full") {
        aliasVariant = aliasFull;
      } else {
        const count = Math.max(
          1,
          Math.min(surface.prefixTokens || originalBaseTokens, baseTokens.length)
        );
        aliasVariant = baseTokens.slice(0, count).join(" ");
      }
      variantMap.set(surface.text, aliasVariant);
    }
    const allVariants = Array.from(variantMap.values());
    if (!allocator.isAvailable(allVariants)) continue;

    allocator.reserve(allVariants);
    usedCount.count++;
    const mappings: EntityMapping[] = entity.surfaces.map((surface) => ({
      original: surface.text,
      alias: variantMap.get(surface.text)!,
    }));
    return {
      canonical: entity.canonical,
      category: "organization",
      alias: aliasFull,
      mappings,
    };
  }
  return null;
}

function aliasForPerson(entity: ExtractedEntity, allocator: AliasAllocator, usedCount: { count: number }): PrivacyEntity | null {
  const originalTokens = entity.canonical.split(/\s+/);
  const hasMiddleInitial =
    originalTokens.length >= 3 && /^[A-Z]\.$/.test(originalTokens[1]);

  for (let attempt = 0; attempt < PERSON_POOL.length; attempt++) {
    const poolName = PERSON_POOL[(attempt + usedCount.count) % PERSON_POOL.length];
    const [firstName, lastName] = poolName.split(" ");
    const alias = hasMiddleInitial
      ? `${firstName} ${MIDDLE_INITIALS[(attempt + usedCount.count) % MIDDLE_INITIALS.length]} ${lastName}`
      : `${firstName} ${lastName}`;
    if (!allocator.isAvailable([alias])) continue;
    allocator.reserve([alias]);
    usedCount.count++;
    return {
      canonical: entity.canonical,
      category: "person",
      alias,
      mappings: [{ original: entity.canonical, alias }],
    };
  }
  return null;
}

function aliasForLocation(entity: ExtractedEntity, allocator: AliasAllocator, usedCount: { count: number }): PrivacyEntity | null {
  for (let attempt = 0; attempt < LOCATION_POOL.length; attempt++) {
    const alias = LOCATION_POOL[(attempt + usedCount.count) % LOCATION_POOL.length];
    if (!allocator.isAvailable([alias])) continue;
    allocator.reserve([alias]);
    usedCount.count++;
    return {
      canonical: entity.canonical,
      category: "location",
      alias,
      mappings: entity.surfaces.map((surface) => ({
        original: surface.text,
        alias,
      })),
    };
  }
  return null;
}

function aliasForAddress(entity: ExtractedEntity, allocator: AliasAllocator, usedCount: { count: number }): PrivacyEntity | null {
  for (let attempt = 0; attempt < ADDRESS_POOL.length; attempt++) {
    const alias = ADDRESS_POOL[(attempt + usedCount.count) % ADDRESS_POOL.length];
    if (!allocator.isAvailable([alias])) continue;
    allocator.reserve([alias]);
    usedCount.count++;
    return {
      canonical: entity.canonical,
      category: "address",
      alias,
      mappings: [{ original: entity.canonical, alias }],
    };
  }
  return null;
}

function aliasForEmail(entity: ExtractedEntity, allocator: AliasAllocator, usedCount: { count: number }): PrivacyEntity | null {
  for (let attempt = 0; attempt < EMAIL_POOL.length; attempt++) {
    const alias = EMAIL_POOL[(attempt + usedCount.count) % EMAIL_POOL.length];
    if (!allocator.isAvailable([alias])) continue;
    allocator.reserve([alias]);
    usedCount.count++;
    return {
      canonical: entity.canonical,
      category: "email",
      alias,
      mappings: entity.surfaces.map((surface) => ({ original: surface.text, alias })),
    };
  }
  return null;
}

function aliasForPhone(entity: ExtractedEntity, allocator: AliasAllocator, usedCount: { count: number }): PrivacyEntity | null {
  for (let attempt = 0; attempt < 20; attempt++) {
    const suffix = String(1000 + ((attempt + usedCount.count) % 8999));
    const alias = `(555) 010-${suffix}`;
    if (!allocator.isAvailable([alias])) continue;
    allocator.reserve([alias]);
    usedCount.count++;
    return {
      canonical: entity.canonical,
      category: "phone",
      alias,
      mappings: [{ original: entity.canonical, alias }],
    };
  }
  return null;
}

function aliasForTransformed(
  entity: ExtractedEntity,
  allocator: AliasAllocator,
  category: "government_id" | "account" | "amount"
): PrivacyEntity | null {
  const original = entity.canonical;
  let alias = category === "amount" ? transformAmount(original) : shiftAlphaNumeric(original);
  if (alias.toLowerCase() === original.toLowerCase() || !allocator.isAvailable([alias])) {
    alias = `${alias}-Alt`;
  }
  if (!allocator.isAvailable([alias])) return null;
  allocator.reserve([alias]);
  return {
    canonical: entity.canonical,
    category,
    alias,
    mappings: [{ original, alias }],
  };
}

function aliasForDate(
  entity: ExtractedEntity,
  allocator: AliasAllocator,
  usedCount: { count: number }
): PrivacyEntity | null {
  const original = entity.canonical;
  const isNumeric = /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(original);
  const pool = isNumeric ? DATE_POOL_NUMERIC : DATE_POOL_NAMED;
  for (let attempt = 0; attempt < pool.length; attempt++) {
    const alias = pool[(attempt + usedCount.count) % pool.length];
    if (!allocator.isAvailable([alias])) continue;
    allocator.reserve([alias]);
    usedCount.count++;
    return {
      canonical: original,
      category: "date",
      alias,
      mappings: [{ original, alias }],
    };
  }
  const fallback = replaceDigits(original);
  if (!allocator.isAvailable([fallback])) return null;
  allocator.reserve([fallback]);
  return {
    canonical: original,
    category: "date",
    alias: fallback,
    mappings: [{ original, alias: fallback }],
  };
}

function aliasForCodename(entity: ExtractedEntity, allocator: AliasAllocator, usedCount: { count: number }): PrivacyEntity | null {
  const match = entity.canonical.match(/^(Project|Code\s*Name|Codename)\s+(.+)$/i);
  const prefix = match ? match[1] : "Project";
  for (let attempt = 0; attempt < CODENAME_POOL.length; attempt++) {
    const alias = `${prefix} ${CODENAME_POOL[(attempt + usedCount.count) % CODENAME_POOL.length]}`;
    if (!allocator.isAvailable([alias])) continue;
    allocator.reserve([alias]);
    usedCount.count++;
    return {
      canonical: entity.canonical,
      category: "codename",
      alias,
      mappings: [{ original: entity.canonical, alias }],
    };
  }
  return null;
}

function aliasForCustom(entity: ExtractedEntity, allocator: AliasAllocator, usedCount: { count: number }): PrivacyEntity | null {
  for (let attempt = 0; attempt < 100; attempt++) {
    const alias = `Confidential Term ${usedCount.count + attempt + 1}`;
    if (!allocator.isAvailable([alias])) continue;
    allocator.reserve([alias]);
    usedCount.count++;
    return {
      canonical: entity.canonical,
      category: "custom",
      alias,
      mappings: entity.surfaces.map((surface) => ({
        original: surface.text,
        alias,
      })),
    };
  }
  return null;
}

export function buildAliases(
  documentText: string,
  entities: ExtractedEntity[]
): PrivacyEntity[] {
  const allocator = new AliasAllocator(documentText, entities);
  const usedCount = { count: 0 };
  const result: PrivacyEntity[] = [];

  const ordered = [...entities].sort((a, b) => {
    const categoryOrder: RedactionCategory[] = [
      "organization",
      "person",
      "location",
      "address",
      "email",
      "phone",
      "government_id",
      "account",
      "codename",
      "date",
      "amount",
      "custom",
    ];
    const aOrder = categoryOrder.indexOf(a.category);
    const bOrder = categoryOrder.indexOf(b.category);
    if (aOrder !== bOrder) return aOrder - bOrder;
    return a.canonical.localeCompare(b.canonical);
  });

  for (const entity of ordered) {
    let aliased: PrivacyEntity | null = null;
    switch (entity.category) {
      case "organization":
        aliased = aliasForOrganization(entity, allocator, usedCount);
        break;
      case "person":
        aliased = aliasForPerson(entity, allocator, usedCount);
        break;
      case "location":
        aliased = aliasForLocation(entity, allocator, usedCount);
        break;
      case "address":
        aliased = aliasForAddress(entity, allocator, usedCount);
        break;
      case "email":
        aliased = aliasForEmail(entity, allocator, usedCount);
        break;
      case "phone":
        aliased = aliasForPhone(entity, allocator, usedCount);
        break;
      case "government_id":
      case "account":
      case "amount":
        aliased = aliasForTransformed(entity, allocator, entity.category);
        break;
      case "date":
        aliased = aliasForDate(entity, allocator, usedCount);
        break;
      case "codename":
        aliased = aliasForCodename(entity, allocator, usedCount);
        break;
      case "custom":
        aliased = aliasForCustom(entity, allocator, usedCount);
        break;
    }
    if (aliased && aliased.mappings.length > 0) {
      result.push(aliased);
    }
  }

  return result;
}
