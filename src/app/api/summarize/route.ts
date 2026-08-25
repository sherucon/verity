import { NextRequest, NextResponse } from "next/server";
import { streamChatCompletion } from "@/lib/openrouter";
import { getDocument } from "@/lib/vectorStore";

export async function POST(request: NextRequest) {
  try {
    const { documentText, documentId } = await request.json();

    let textToSummarize = documentText;

    // If text was not provided directly in payload, try retrieving from vector store
    if (!textToSummarize && documentId) {
      const doc = getDocument(documentId);
      if (doc) {
        textToSummarize = doc.fullText;
      }
    }

    if (!textToSummarize || textToSummarize.trim().length === 0) {
      return NextResponse.json(
        { error: "Missing documentText or documentId" },
        { status: 400 }
      );
    }

    const systemPrompt =
      "You are a professional legal assistant specializing in contract and legal document analysis. Provide clear, objective, and well-structured legal summaries.";

    const prompt = `Summarize the following legal document into clear, actionable bullet points and sections.

Focus specifically on:
- **Key Obligations & Responsibilities**: What each party is required to do
- **Important Rights & Protections**: Specific privileges, warranties, and protections granted
- **Potential Risks & Liabilities**: Indemnification clauses, liability caps, warranties, and risks
- **Critical Deadlines & Time-Sensitive Clauses**: Notice periods, renewal windows, milestones
- **Financial Terms & Payment Obligations**: Fees, billing schedules, penalties, taxes
- **Termination Conditions & Remedies**: Grounds for termination, cure periods, survival terms

Format your response with clear markdown headers, bold keywords, and concise bullet points.

---
DOCUMENT:
${textToSummarize}`;

    const stream = await streamChatCompletion(prompt, systemPrompt);

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Transfer-Encoding": "chunked",
      },
    });
  } catch (error) {
    console.error("Summarization error:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Failed to summarize document";

    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}