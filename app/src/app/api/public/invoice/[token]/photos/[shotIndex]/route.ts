import fs from "fs/promises";
import { NextResponse } from "next/server";
import { SHOT_COUNT } from "@/lib/constants";
import { resolveStoragePath } from "@/lib/media";
import { findPublicTransaction } from "@/lib/session-output";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

/** GET /api/public/invoice/[token]/photos/[shotIndex] — foto mentah yang terikat ke soft copy. */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ token: string; shotIndex: string }> }
) {
  const { token, shotIndex: rawShotIndex } = await ctx.params;
  const shotIndex = Number(rawShotIndex);
  if (!Number.isInteger(shotIndex) || shotIndex < 1 || shotIndex > SHOT_COUNT) {
    return new NextResponse("Foto tidak ditemukan", { status: 404, headers: CORS_HEADERS });
  }

  const transaction = await findPublicTransaction(token);
  const photo = transaction?.session?.photos.find((item) => item.shotIndex === shotIndex);
  const absolutePath = photo ? resolveStoragePath(photo.filePath) : null;
  if (!absolutePath) {
    return new NextResponse("Foto tidak ditemukan", { status: 404, headers: CORS_HEADERS });
  }

  let buffer: Buffer;
  try {
    buffer = await fs.readFile(absolutePath);
  } catch {
    return new NextResponse("Foto tidak ditemukan", { status: 404, headers: CORS_HEADERS });
  }

  const headers = new Headers(CORS_HEADERS);
  headers.set("Content-Type", "image/jpeg");
  headers.set("Content-Length", buffer.length.toString());
  headers.set("Cache-Control", "no-store");
  headers.set("Content-Disposition", `inline; filename="Foto-${shotIndex}.jpg"`);
  return new NextResponse(new Uint8Array(buffer), { status: 200, headers });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}
