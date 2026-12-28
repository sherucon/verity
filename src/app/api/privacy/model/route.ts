import { NextResponse } from "next/server";
import {
  getRehydraModelStatus,
  removeRehydraModel,
  startRehydraModelDownload,
} from "@/lib/privacy/rehydra";

export const runtime = "nodejs";

export async function GET() {
  try {
    return NextResponse.json(await getRehydraModelStatus());
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to read model status.",
      },
      { status: 500 }
    );
  }
}

export async function POST() {
  try {
    return NextResponse.json(await startRehydraModelDownload());
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to start model download.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    return NextResponse.json(await removeRehydraModel());
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to remove model.",
      },
      { status: 500 }
    );
  }
}
