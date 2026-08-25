import { NextRequest, NextResponse } from "next/server";
import { streamChatCompletion, generateEmbeddings } from "@/lib/openrouter";
import { getDocument, searchDocument } from "@/lib/vectorStore";
import { ChatHistoryMessage, SearchResult } from "@/lib/types";
import OpenAI from "openai";

export async function POST(request: NextRequest) {
  try {
    const { documentText, documentId, question, history } = await request.json();

    if (!question || (!documentText && !documentId)) {
      return NextResponse.json(
        { error: "Missing required fields: question and documentId or documentText" },
        { status: 400 }
      );
    }

    let relevantContext = "";
    let sources: SearchResult[] = [];

    // 1. If documentId is available, perform semantic search over the vector store
    if (documentId) {
      const doc = getDocument(documentId);
      if (doc && doc.chunks.length > 0) {
        try {
          // If follow-up question references previous context, combine recent turn with current query for vector retrieval
          const previousTurn =
            Array.isArray(history) && history.length > 0
              ? history[history.length - 1]?.content || ""
              : "";
          const searchQuery = previousTurn
            ? `${question} ${previousTurn.slice(0, 150)}`
            : question;

          const [queryEmbedding] = await generateEmbeddings([searchQuery]);
          if (queryEmbedding && queryEmbedding.length > 0) {
            sources = searchDocument(documentId, queryEmbedding, 5, 0.2);
            if (sources.length > 0) {
              relevantContext = sources
                .map(
                  (src) =>
                    `[Chunk #${src.chunkIndex + 1}]:\n${src.text}`
                )
                .join("\n\n---\n\n");
            }
          }
        } catch (searchError) {
          console.warn("Vector search warning, falling back to full text:", searchError);
        }

        // Fallback if vector search yielded no relevant chunks
        if (!relevantContext && doc.fullText) {
          relevantContext = doc.fullText;
        }
      }
    }

    // 2. Fallback to raw documentText if no context was retrieved yet
    if (!relevantContext && documentText) {
      relevantContext = documentText;
    }

    if (!relevantContext) {
      return NextResponse.json(
        { error: "Document context could not be found. Please re-upload the document." },
        { status: 404 }
      );
    }

    const systemPrompt = `You are a helpful legal assistant with expertise in contract and legal document analysis.

DOCUMENT CONTEXT:
${relevantContext}

---
CRITICAL CITATION RULES:
1. Whenever you state any fact, party name, obligation, fee, liability, deadline, or clause from the document, ALWAYS append an inline citation mark in the exact format [cite:N] (where N is the 1-based chunk number corresponding to the relevant excerpt above, e.g. [cite:1] or [cite:3]).
2. Example: "Northstar Analytics, Inc. [cite:1] agrees to deliver the software within 30 days [cite:2] for a fixed fee of $10,000 [cite:3]."
3. Place [cite:N] directly after the corresponding sentence, phrase, or clause.

General Guidelines:
- Answer the user's questions clearly, objectively, and accurately based on the document context and ongoing conversation history.
- If the user asks a follow-up question (e.g. "tell me again", "in continuation", "who is the second party?"), use the conversation history to maintain context.
- If the information is NOT present in the provided document context, state clearly: "Based on the provided document, this information is not mentioned."
- If the question asks for definitive legal advice, remind the user to consult with a qualified attorney for formal counsel.`;

    // Construct full multi-turn conversation messages
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: "system", content: systemPrompt },
    ];

    // Append previous dialogue turns (up to the last 8 messages)
    if (Array.isArray(history)) {
      const recentHistory = (history as ChatHistoryMessage[]).slice(-8);
      for (const turn of recentHistory) {
        if (turn.role === "user" || turn.role === "assistant") {
          messages.push({
            role: turn.role,
            content: turn.content,
          });
        }
      }
    }

    // Append current user question
    messages.push({
      role: "user",
      content: question,
    });

    const stream = await streamChatCompletion(messages);

    const headers: Record<string, string> = {
      "Content-Type": "text/plain; charset=utf-8",
      "Transfer-Encoding": "chunked",
    };

    if (sources.length > 0) {
      headers["X-Sources"] = Buffer.from(JSON.stringify(sources)).toString("base64");
    }

    return new Response(stream, { headers });
  } catch (error) {
    console.error("Ask Q&A error:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Failed to answer question";

    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}