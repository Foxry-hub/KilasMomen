import { NextResponse } from "next/server";
import { resolveStoragePath, serveStorageFile } from "@/lib/media";
import { prisma } from "@/lib/prisma";
import { canAccessFrameAsset } from "@/lib/frame-asset-access";
import path from "path";

/** GET /api/media/<path> — menyajikan berkas dari `storage/` (splash, qris, thumbnail frame). */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await ctx.params;
  const relativePath = segments.join("/");
  const absolute = resolveStoragePath(relativePath);
  if (!absolute) {
    return new NextResponse("Path tidak valid", { status: 400 });
  }
  const storageRelativePath = path
    .relative(path.resolve(process.cwd(), "storage"), absolute)
    .split(path.sep)
    .join("/");
  const framePath = storageRelativePath.toLowerCase();
  const frame = framePath.startsWith("frames/")
    ? await prisma.frame.findFirst({
        where: {
          OR: [{ overlayPath: framePath }, { thumbnailPath: framePath }],
        },
      })
    : null;
  if (frame?.isExclusive && !(await canAccessFrameAsset(_request, frame))) {
    return new NextResponse("Frame tidak tersedia", { status: 404 });
  }
  const fileName = segments[segments.length - 1] ?? "";
  const isSessionPhoto = segments[0] === "sessions" && /^shot-\d+\.jpg$/i.test(fileName);
  return serveStorageFile(absolute, {
    cacheControl: frame?.isExclusive
      ? "no-store, no-cache, must-revalidate"
      : isSessionPhoto
        ? "no-store, no-cache, must-revalidate"
        : undefined,
  });
}
