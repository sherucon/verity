import { NextRequest, NextResponse } from "next/server";
import { streamChatCompletion } from "@/lib/openrouter";
import { generateEmbeddings } from "@/lib/embeddings";
import { getDocument, searchDocument } from "@/lib/vectorStore";
import { ChatHistoryMessage, DocumentRecord, SearchResult } from "@/lib/types";
import { buildPrivacyContextForRequest } from "@/lib/privacy/server";
import {
  buildAskContext,
  getLocalAssistantReply,
} from "@/lib/contextEngine";
import OpenAI from "openai";

export async function POST(request: NextRequest) {
  try {
    const {
      documentText,
      documentId,
      question,
      history,
      privacy,
      summary,
    } = await request.json();

    if (
      !question ||
      typeof question !== "string" ||
      (!documentText && !documentId)
    ) {
      return NextResponse.json(
        {
          error:
            "Missing required fields: question and documentId or documentText",
        },
        { status: 400 }
      );
    }

    const localReply = getLocalAssistantReply(question);
    if (localReply) {
      return new Response(localReply, {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "X-Privacy-Engine": "local",
        },
      });
    }

    let sources: SearchResult[] = [];
    let privacySourceText = documentText || "";
    let documentRecord: DocumentRecord | null = null;

    // 1. If documentId is available, perform hybrid retrieval over the clause graph
    if (documentId) {
      const doc = getDocument(documentId);
      if (doc) {
        documentRecord = doc;
        if (doc.fullText) privacySourceText = doc.fullText;
        else if (doc.chunks.length > 0) {
          privacySourceText = doc.chunks.map((chunk) => chunk.text).join("\n\n");
        }

        if (doc.chunks.length > 0) {
          try {
            // If follow-up question references previous context, combine recent turn with current query for retrieval
            const previousTurn =
              Array.isArray(history) && history.length > 0
                ? history[history.length - 1]?.content || ""
                : "";
            const searchQuery = previousTurn
              ? `${question} ${previousTurn.slice(0, 150)}`
              : question;

            let queryEmbedding: number[] | null = null;
            try {
              const [embedding] = await generateEmbeddings([searchQuery]);
              queryEmbedding = embedding || null;
            } catch (embedErr) {
              console.warn(
                "Query embedding warning, using lexical retrieval:",
                embedErr
              );
            }

            sources = searchDocument(
              documentId,
              searchQuery,
              queryEmbedding,
              5
            );
          } catch (searchError) {
            console.warn(
              "Vector search warning, falling back to full text:",
              searchError
            );
          }
        }
      }
    }

    if (
      !documentRecord?.chunks?.length &&
      !documentRecord?.fullText &&
      !documentText
    ) {
      return NextResponse.json(
        {
          error:
            "Document context could not be found. Please re-upload the document.",
        },
        { status: 404 }
      );
    }

    const askContext = buildAskContext({
      doc: documentRecord,
      documentText,
      sources,
      question,
      history: Array.isArray(history)
        ? (history as ChatHistoryMessage[])
        : [],
      summary: typeof summary === "string" ? summary : undefined,
    });

    if (askContext.contextChars === 0) {
      return NextResponse.json(
        {
          error:
            "Document context could not be found. Please re-upload the document.",
        },
        { status: 404 }
      );
    }

    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: "system", content: askContext.systemPrompt },
    ];
    for (const turn of askContext.history) {
      messages.push({ role: turn.role, content: turn.content });
    }
    messages.push({ role: "user", content: question });

    const { context: privacyContext, engineUsed } =
      await buildPrivacyContextForRequest(
        privacySourceText ||
          documentRecord?.fullText ||
          documentText ||
          "",
        privacy
      );

    const stream = await streamChatCompletion(
      messages,
      undefined,
      privacyContext,
      undefined,
      request.signal
    );

    const headers: Record<string, string> = {
      "Content-Type": "text/plain; charset=utf-8",
      "Transfer-Encoding": "chunked",
      "X-Privacy-Engine": engineUsed,
      "X-Context-Mode": askContext.contextMode,
    };

    if (sources.length > 0) {
      headers["X-Sources"] = Buffer.from(JSON.stringify(sources)).toString(
        "base64"
      );
    }

    return new Response(stream, { headers });
  } catch (error) {
    const isTimeout =
      error instanceof Error &&
      (error.name === "LlmTimeoutError" ||
        error.name === "APIConnectionTimeoutError");
    if (isTimeout) {
      return NextResponse.json(
        {
          error:
            "The AI service took too long to respond. Try asking again.",
        },
        { status: 504 }
      );
    }
    console.error("Ask Q&A error:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Failed to answer question";

    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
