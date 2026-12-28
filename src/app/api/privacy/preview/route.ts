import { NextRequest, NextResponse } from "next/server";
import { countMappings } from "@/lib/privacy";
import { buildPrivacyContextForRequest } from "@/lib/privacy/server";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const { documentText, privacy } = await request.json();
    if (!documentText || typeof documentText !== "string") {
      return NextResponse.json(
        { error: "Missing documentText" },
        { status: 400 }
      );
    }
    const privacyOptions =
      privacy && typeof privacy === "object"
        ? privacy
        : { profile: "standard", engine: "builtin" };
    const { context, engineUsed, fallbackReason } =
      await buildPrivacyContextForRequest(documentText, privacyOptions);
    return NextResponse.json({
      entities: context.entities,
      entityCount: context.entities.length,
      mappingCount: countMappings(context.entities),
      preview: context.redact(documentText.slice(0, 1400)),
      engineUsed,
      fallbackReason,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to build privacy preview.",
      },
      { status: 500 }
    );
  }
}
