import assert from "node:assert/strict";
import {
  buildAskContext,
  getLocalAssistantReply,
  GREETING_REPLY,
  IDENTITY_REPLY,
} from "../src/lib/contextEngine";
import type { DocumentChunk, DocumentRecord } from "../src/lib/types";

function makeChunk(
  chunkIndex: number,
  text: string,
  clauseNumber?: string,
  sectionTitle?: string
): DocumentChunk {
  return {
    id: `chunk-${chunkIndex}`,
    chunkIndex,
    text,
    charStart: 0,
    charEnd: text.length,
    tokenCountEstimate: Math.ceil(text.length / 4),
    pageNumber: 1,
    clauseNumber,
    sectionNumber: clauseNumber?.split(".")[0],
    sectionTitle,
  };
}

function makeDoc(chunks: DocumentChunk[], fullText: string): DocumentRecord {
  return {
    documentId: "doc-1",
    fileName: "test.pdf",
    fullText,
    chunks: chunks.map((chunk) => ({ ...chunk, embedding: [0.1, 0.2] })),
    totalPages: 1,
    createdAt: Date.now(),
    lastAccessedAt: Date.now(),
  };
}

function testLocalReplies() {
  for (const question of [
    "which llm are you",
    "Which LLM are you?",
    "what model are you",
    "what's your provider",
    "who made you",
    "who trained you",
    "are you ChatGPT",
    "are you built by Liquid AI",
    "what is your underlying model",
    "who are you",
  ]) {
    assert.equal(
      getLocalAssistantReply(question),
      IDENTITY_REPLY,
      `identity question not caught: ${question}`
    );
  }

  for (const question of ["whatsup", "What's up?", "hello", "hi!", "good morning"]) {
    assert.equal(
      getLocalAssistantReply(question),
      GREETING_REPLY,
      `greeting not caught: ${question}`
    );
  }

  assert.equal(
    getLocalAssistantReply("What is excluded from confidential information?"),
    null
  );
  assert.equal(getLocalAssistantReply("What is the liability cap?"), null);
}

function testFullContextEngine() {
  const chunks = [
    makeChunk(
      0,
      "1.1 Confidential Information means all non-public information disclosed under this Agreement.",
      "1.1",
      "Definitions"
    ),
    makeChunk(
      1,
      "2.1 Confidential Information does not include publicly available information.",
      "2.1",
      "Exclusions"
    ),
  ];
  const doc = makeDoc(chunks, "1.1 ... 2.1 ...");
  const result = buildAskContext({
    doc,
    sources: [],
    question: "What does confidential information mean?",
    history: [],
    summary: "Key obligations include confidentiality.",
  });

  assert.equal(result.fullContextUsed, true);
  assert.equal(result.contextMode, "full-document");
  assert.ok(result.systemPrompt.includes("You are Verity, a legal document review assistant."));
  assert.ok(result.systemPrompt.includes("Never identify yourself as a specific AI model"));
  assert.ok(result.systemPrompt.includes("[Chunk #1 | Section 1.1 Definitions]"));
  assert.ok(result.systemPrompt.includes("[Chunk #2 | Section 2.1 Exclusions]"));
  assert.ok(result.systemPrompt.includes("SESSION SUMMARY"));
  assert.ok(result.systemPrompt.includes("Cite facts with [cite:N]"));
}

function testLargeDocumentRetrievalContext() {
  const chunks: DocumentChunk[] = [];
  for (let i = 0; i < 120; i++) {
    chunks.push(
      makeChunk(
        i,
        `Clause ${i + 1}.1 ${"This is a long legal clause. ".repeat(25)}`,
        `${Math.floor(i / 10) + 1}.${(i % 10) + 1}`,
        `Section Title ${Math.floor(i / 10) + 1}`
      )
    );
  }
  const doc = makeDoc(chunks, chunks.map((c) => c.text).join("\n"));
  const result = buildAskContext({
    doc,
    sources: [
      {
        chunkIndex: 42,
        text: chunks[42].text,
        score: 0.9,
        clauseNumber: chunks[42].clauseNumber,
        sectionTitle: chunks[42].sectionTitle,
      },
    ],
    question: "What does clause 43.3 say?",
    history: [],
  });
  assert.equal(result.fullContextUsed, false);
  assert.equal(result.contextMode, "retrieval");
  assert.ok(result.systemPrompt.includes("DOCUMENT OUTLINE:"));
  assert.ok(result.systemPrompt.includes("RELEVANT CLAUSE EXCERPTS:"));
  assert.ok(result.systemPrompt.includes("[Chunk #43"));
  assert.ok(result.systemPrompt.includes("This is a long legal clause."));
}

function testDocumentTextFallbackAndHistory() {
  const result = buildAskContext({
    documentText: "A short agreement.",
    question: "What does it say?",
    history: [],
  });
  assert.equal(result.contextMode, "document-text");
  assert.equal(result.fullContextUsed, false);
  assert.ok(result.systemPrompt.includes("do NOT include any [cite:N]"));
  assert.ok(result.systemPrompt.includes("A short agreement."));

  const history = Array.from({ length: 14 }, (_, index) => ({
    role: (index % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
    content: `Turn ${index + 1}: ${"details ".repeat(150)}`,
  }));
  const trimmed = buildAskContext({
    documentText: "Doc",
    question: "Follow up?",
    history,
  }).history;
  assert.ok(trimmed.length > 0 && trimmed.length <= 10);
  assert.ok(trimmed[trimmed.length - 1].content.startsWith("Turn 14"));
  const totalChars = trimmed.reduce((sum, turn) => sum + turn.content.length, 0);
  assert.ok(totalChars <= 8000, `history exceeded budget: ${totalChars}`);
}

function main() {
  testLocalReplies();
  testFullContextEngine();
  testLargeDocumentRetrievalContext();
  testDocumentTextFallbackAndHistory();
  console.log(
    "Context engine tests passed: identity/greeting guards, full document context, retrieval fallback, outline, history trimming."
  );
}

main();
