import { extractText, getDocumentProxy } from "unpdf";

export interface PDFExtractResult {
  text: string;
  totalPages: number;
  pages?: Array<{ text: string; num: number }>;
}

/**
 * Extracts text and metadata from a PDF buffer server-side
 */
export async function extractTextFromPDFBuffer(
  buffer: Buffer
): Promise<PDFExtractResult> {
  const uint8Array = new Uint8Array(buffer);
  const pdf = await getDocumentProxy(uint8Array);

  const { totalPages, text } = await extractText(pdf, { mergePages: false });

  const pageTexts: string[] = Array.isArray(text) ? text : [text];
  const pages = pageTexts.map((pageContent, idx) => ({
    text: (pageContent || "").trim(),
    num: idx + 1,
  }));

  const combinedText = pages
    .map((p) => p.text)
    .filter(Boolean)
    .join("\n\n");

  return {
    text: combinedText,
    totalPages: totalPages || pages.length || 1,
    pages,
  };
}
