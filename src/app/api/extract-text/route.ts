import { NextRequest, NextResponse } from "next/server";
import { extractTextFromPDFBuffer } from "@/lib/pdf";
import { chunkDocumentText, chunkDocumentPages } from "@/lib/chunker";
import { generateEmbeddings } from "@/lib/embeddings";
import { storeDocument } from "@/lib/vectorStore";
import { ExtractTextResponse } from "@/lib/types";

const MAX_PDF_BYTES = 20 * 1024 * 1024;
const MAX_REQUEST_BYTES = 30 * 1024 * 1024;

export async function POST(request: NextRequest) {
  try {
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
      return NextResponse.json(
        { error: "That file is larger than 20 MB. Choose a smaller PDF." },
        { status: 413 }
      );
    }

    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid request. Send a JSON body with fileBase64." },
        { status: 400 }
      );
    }

    const { fileBase64, fileName } = (payload ?? {}) as {
      fileBase64?: unknown;
      fileName?: unknown;
    };

    if (typeof fileBase64 !== "string" || fileBase64.length === 0) {
      return NextResponse.json(
        { error: "Missing fileBase64 payload." },
        { status: 400 }
      );
    }

    if (typeof fileName !== "string" || fileName.length > 255) {
      return NextResponse.json(
        { error: "Missing or invalid fileName." },
        { status: 400 }
      );
    }

    if (fileBase64.length > Math.ceil((MAX_PDF_BYTES * 4) / 3) + 4) {
      return NextResponse.json(
        { error: "That file is larger than 20 MB. Choose a smaller PDF." },
        { status: 413 }
      );
    }

    if (
      !/^[A-Za-z0-9+/]+={0,2}$/.test(fileBase64) ||
      fileBase64.length % 4 !== 0
    ) {
      return NextResponse.json(
        { error: "The uploaded file is not valid base64 PDF data." },
        { status: 400 }
      );
    }

    const padding = fileBase64.endsWith("==")
      ? 2
      : fileBase64.endsWith("=")
        ? 1
        : 0;
    const decodedLength = (fileBase64.length * 3) / 4 - padding;
    if (decodedLength <= 0) {
      return NextResponse.json(
        { error: "The uploaded PDF is empty." },
        { status: 400 }
      );
    }
    if (decodedLength > MAX_PDF_BYTES) {
      return NextResponse.json(
        { error: "That file is larger than 20 MB. Choose a smaller PDF." },
        { status: 413 }
      );
    }

    const buffer = Buffer.from(fileBase64, "base64");
    if (
      buffer.length < 5 ||
      buffer.subarray(0, 5).toString("latin1") !== "%PDF-"
    ) {
      return NextResponse.json(
        { error: "This file is not a valid PDF. Choose a PDF document." },
        { status: 400 }
      );
    }

    let extracted: Awaited<ReturnType<typeof extractTextFromPDFBuffer>>;
    try {
      extracted = await extractTextFromPDFBuffer(buffer);
    } catch (parseError) {
      console.warn("PDF parse rejected:", parseError);
      return NextResponse.json(
        {
          error:
            "This PDF could not be read. It may be damaged or password-protected. Try another PDF.",
        },
        { status: 400 }
      );
    }

    const { text, totalPages, pages } = extracted;

    if (!text || text.trim().length === 0) {
      return NextResponse.json(
        {
          error:
            "This PDF appears to be a scan or image-only file, so we couldn't find selectable text. Run OCR on it in your PDF editor or scanner, then upload the searchable PDF.",
        },
        { status: 400 }
      );
    }

    const documentId = crypto.randomUUID();
    const chunks =
      pages && pages.length > 0
        ? chunkDocumentPages(pages)
        : chunkDocumentText(text);

    let embeddings: number[][] = [];
    try {
      const chunkTexts = chunks.map((chunk) =>
        [chunk.sectionTitle || "", chunk.clauseNumber || "", chunk.text]
          .filter(Boolean)
          .join(" ")
      );
      embeddings = await generateEmbeddings(chunkTexts);
    } catch (embErr) {
      console.warn("Embedding generation warning:", embErr);
    }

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
    return NextResponse.json(
      {
        error:
          "We couldn't process that PDF right now. Try again or choose another PDF.",
      },
      { status: 500 }
    );
  }
}
