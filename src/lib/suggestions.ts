import { DocumentChunk } from "./types";

interface SuggestionRule {
  pattern: RegExp;
  question: string;
}

const SECTION_RULES: SuggestionRule[] = [
  {
    pattern: /fee|payment|compensation|invoice/i,
    question: "What are the payment terms?",
  },
  {
    pattern: /rent|escalat/i,
    question: "How does rent escalate over the term?",
  },
  {
    pattern: /security deposit/i,
    question: "How is the security deposit handled?",
  },
  {
    pattern: /limitation of liability|indemnif|liability/i,
    question: "What are the liability and indemnification terms?",
  },
  {
    pattern: /definition of confidential|confidential information/i,
    question: "What does confidential information mean?",
  },
  {
    pattern: /exclusion|excluded/i,
    question: "What is excluded from confidential information?",
  },
  {
    pattern: /obligations of the receiving|confidential/i,
    question: "What obligations apply to confidential information?",
  },
  {
    pattern: /termination|term and renewal|renewal/i,
    question: "What are the termination rights and notice requirements?",
  },
  {
    pattern: /compelled disclosure/i,
    question: "What happens if disclosure is legally compelled?",
  },
  {
    pattern: /governing law|jurisdiction|dispute/i,
    question: "What is the governing law?",
  },
  {
    pattern: /intellectual property/i,
    question: "Who owns the intellectual property?",
  },
  {
    pattern: /data security|privacy/i,
    question: "What are the data security and privacy obligations?",
  },
  {
    pattern: /warrant/i,
    question: "What warranties are provided?",
  },
  {
    pattern: /insurance/i,
    question: "What insurance requirements apply?",
  },
  {
    pattern: /assignment/i,
    question: "Can the agreement be assigned?",
  },
  {
    pattern: /return or destruction|destruction/i,
    question: "What happens to information after termination?",
  },
  {
    pattern: /remedies/i,
    question: "What remedies are available for breach?",
  },
  {
    pattern: /services|deliverable/i,
    question: "What services and deliverables are included?",
  },
];

const FALLBACK_QUESTIONS = [
  "What are the key obligations in this document?",
  "What are the termination rights?",
  "What are the key dates and deadlines?",
  "What are the main risks or liabilities?",
];

function normalizeQuestion(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

export function buildDocumentSuggestions(
  chunks: DocumentChunk[],
  max = 4
): string[] {
  const suggestions: string[] = [];
  const add = (question: string) => {
    if (suggestions.length >= max) return;
    if (
      suggestions.some(
        (existing) =>
          normalizeQuestion(existing) === normalizeQuestion(question)
      )
    ) {
      return;
    }
    suggestions.push(question);
  };

  const titles = new Set<string>();
  for (const chunk of chunks) {
    if (chunk.sectionTitle) titles.add(chunk.sectionTitle);
  }
  const titleList = Array.from(titles);

  for (const rule of SECTION_RULES) {
    if (suggestions.length >= max) break;
    if (titleList.some((title) => rule.pattern.test(title))) {
      add(rule.question);
    }
  }

  if (suggestions.length < max) {
    const definedTerms = Array.from(
      new Set(chunks.flatMap((chunk) => chunk.definedTerms || []))
    );
    for (const term of definedTerms) {
      if (suggestions.length >= max) break;
      add(`What does "${term}" mean?`);
    }
  }

  if (suggestions.length < max) {
    for (const chunk of chunks) {
      if (suggestions.length >= max) break;
      if (
        chunk.sectionNumber &&
        chunk.sectionTitle &&
        !chunk.clauseNumber?.includes(".")
      ) {
        add(
          `What are the key obligations in Section ${chunk.sectionNumber} ${chunk.sectionTitle}?`
        );
      }
    }
  }

  for (const question of FALLBACK_QUESTIONS) {
    if (suggestions.length >= max) break;
    add(question);
  }

  return suggestions;
}

export function buildFollowUpSuggestions(
  chunks: DocumentChunk[],
  askedQuestions: string[],
  max = 3
): string[] {
  const asked = new Set(askedQuestions.map(normalizeQuestion));
  const pool = [
    ...buildDocumentSuggestions(chunks, 12),
    ...FALLBACK_QUESTIONS,
  ];
  const results: string[] = [];
  for (const question of pool) {
    if (results.length >= max) break;
    const normalized = normalizeQuestion(question);
    if (asked.has(normalized)) continue;
    if (results.some((existing) => normalizeQuestion(existing) === normalized)) {
      continue;
    }
    results.push(question);
  }
  return results;
}
