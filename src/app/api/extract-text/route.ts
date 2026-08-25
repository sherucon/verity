import { NextRequest, NextResponse } from "next/server";
import { extractTextFromPDFBuffer } from "@/lib/pdf";
import { chunkDocumentText, chunkDocumentPages } from "@/lib/chunker";
import { generateEmbeddings } from "@/lib/openrouter";
import { storeDocument } from "@/lib/vectorStore";
import { ExtractTextResponse } from "@/lib/types";

export async function POST(request: NextRequest) {
  try {
    const { fileBase64, fileName } = await request.json();
    if (!fileBase64) {
      return NextResponse.json(
        { error: "Missing fileBase64 payload" },
        { status: 400 }
      );
    }

    // 1. Decode base64 to buffer
    const buffer = Buffer.from(fileBase64, "base64");

    // 2. Extract text and page count using local PDF parser
    const { text, totalPages, pages } = await extractTextFromPDFBuffer(buffer);

    if (!text || text.trim().length === 0) {
      return NextResponse.json(
        {
          error:
            "No text could be extracted from this PDF. Please ensure it contains readable text rather than scanned images without an OCR layer.",
        },
        { status: 400 }
      );
    }

    // 3. Generate unique document ID
    const documentId = crypto.randomUUID();

    // 4. Chunk document pages (page-aware)
    const chunks = pages && pages.length > 0
      ? chunkDocumentPages(pages)
      : chunkDocumentText(text);

    // 5. Generate embeddings for each chunk via OpenRouter
    let embeddings: number[][] = [];
    try {
      const chunkTexts = chunks.map((c) => c.text);
      embeddings = await generateEmbeddings(chunkTexts);
    } catch (embErr) {
      console.warn("Embedding generation warning:", embErr);
      // Fallback: continue even if embedding fails so summarization can still proceed
    }

    // 6. Index document and embeddings in vector store
    storeDocument(documentId, text, chunks, embeddings, totalPages, fileName);

    const responseData: ExtractTextResponse = {
      documentId,
      text,
      totalPages,
      chunkCount: chunks.length,
      chunks,
    };

    return NextResponse.json(responseData);
  } catch (error) {
    console.error("Text extraction error:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Failed to extract text from document";
    return NextResponse.json(
      { error: `PDF Processing failed: ${errorMessage}` },
      { status: 500 }
    );
  }
}