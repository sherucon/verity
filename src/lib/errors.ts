export type ErrorContext = "summary" | "ask" | "upload";

function stripRawStatus(message: string | undefined): string {
  if (!message) return "";
  return message
    .replace(/\b(?:http|status|failed with status)\s*[:#-]?\s*\d{3}\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function friendlyErrorFromResponse(
  status: number,
  serverMessage: string | undefined,
  context: ErrorContext
): string {
  const clean = stripRawStatus(serverMessage);
  if (status === 413) {
    return "That file is too large. Upload a PDF under 20 MB.";
  }
  if (status === 408 || status === 504) {
    return "The AI service took too long to respond. Try again.";
  }
  if (status === 429) {
    return "The AI service is busy right now. Wait a moment and try again.";
  }
  if (status === 401 || status === 403) {
    return "The AI service is not configured correctly. Check the server credentials and try again.";
  }
  if (status === 400) {
    if (clean && clean.length <= 280) return clean;
    return "The request could not be processed. Check the input and try again.";
  }
  if (status >= 500) {
    if (context === "upload") {
      if (clean && clean.length <= 280) return clean;
      return "The document service had a temporary problem. Try again in a moment.";
    }
    if (context === "summary") {
      return "The summary could not be generated because the AI service had a temporary problem. Try again in a moment.";
    }
    return "The AI service had a temporary problem. Try again in a moment.";
  }
  if (clean && clean.length <= 280) return clean;
  return "Something went wrong. Please try again.";
}

export function friendlyErrorFromException(
  error: unknown,
  context: ErrorContext
): string {
  if (error instanceof Error) {
    const message = stripRawStatus(error.message);
    if (/failed to fetch|networkerror|load failed|fetch failed/i.test(message)) {
      return "Could not reach the local server or AI service. Check your connection and try again.";
    }
    if (/missing openrouter|api key|credentials/i.test(message)) {
      return "The AI service is not configured correctly. Check the server credentials and try again.";
    }
    if (/timed out|timeout|took too long/i.test(message)) {
      return "The AI service took too long to respond. Try again.";
    }
    if (message && message.length <= 280 && !/\b\d{3}\b/.test(message)) {
      return message;
    }
  }
  if (context === "summary") {
    return "The summary could not be generated. Please try again.";
  }
  if (context === "ask") {
    return "The answer could not be generated. Please try again.";
  }
  return "The document could not be processed. Please try again.";
}
