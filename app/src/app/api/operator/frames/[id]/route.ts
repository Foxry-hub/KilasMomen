import fs from "fs/promises";
import { NextResponse } from "next/server";
import { badRequest, conflict, notFound, requireOperator } from "@/lib/operator-api";
import { prisma } from "@/lib/prisma";
import { categoryForSlotCount, frameTypeSchema } from "@/lib/constants";
import {
  FrameError,
  parseSlotsConfig,
  serializeSlotsConfig,
  type PrintProfileConfig,
  type Slot,
} from "@/features/frames/analyze";
import {
  isSlotInsideCanvas,
  normalizeFrameSlots,
  serializeFrame,
} from "@/features/frames/frame-service";
import { resolveStoragePath } from "@/lib/media";

/** Ubah metadata/slot/profil frame. Dimensi tidak dapat diubah (§9). */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireOperator();
  if (guard) return guard;

  const { id } = await ctx.params;
  const frame = await prisma.frame.findUnique({ where: { id } });
  if (!frame) return notFound("Frame tidak ditemukan");

  const body = (await request.json().catch(() => ({}))) as {
    name?: unknown;
    frameType?: unknown;
    slotCount?: unknown;
    isRecommended?: unknown;
    isActive?: unknown;
    sortOrder?: unknown;
    slots?: unknown;
    print?: unknown;
  };

  const config = parseSlotsConfig(frame.slotsConfig);
  const currentSlots = config?.slots ?? [];

  const parsedFrameType =
    body.frameType === undefined ? null : frameTypeSchema.safeParse(body.frameType);
  if (parsedFrameType && !parsedFrameType.success) return badRequest("Tipe frame tidak valid");
  const frameType = parsedFrameType?.success ? parsedFrameType.data : frame.frameType;
  const nextSlotCount =
    body.slotCount === undefined ? currentSlots.length : Number(body.slotCount);
  const nextCategory = categoryForSlotCount(nextSlotCount);
  if (!nextCategory) return badRequest("Jumlah slot harus 2 sampai 6");

  let nextSlots: Slot[];
  try {
    nextSlots = normalizeFrameSlots(
      Array.isArray(body.slots) ? (body.slots as Slot[]) : currentSlots,
      frame.canvasWidth,
      frame.canvasHeight
    );
  } catch (error) {
    if (error instanceof FrameError) return badRequest(error.message);
    throw error;
  }
  if (nextSlots.length !== nextSlotCount) {
    return badRequest("Jumlah slot tidak cocok dengan pilihan");
  }

  const shortSide = Math.min(frame.canvasWidth, frame.canvasHeight);
  const minSlotSide = 0.05 * shortSide;
  for (const s of nextSlots) {
    const bad =
      [s.x, s.y, s.w, s.h].some((n) => typeof n !== "number" || !Number.isFinite(n)) ||
      s.x < 0 ||
      s.y < 0 ||
      !isSlotInsideCanvas(s, frame.canvasWidth, frame.canvasHeight) ||
      s.w < minSlotSide ||
      s.h < minSlotSide;
    if (bad) return badRequest("Ada slot di luar kanvas atau terlalu kecil");
  }

  const nextPrint: PrintProfileConfig =
    body.print && typeof body.print === "object"
      ? { ...(config?.print ?? {}), ...(body.print as PrintProfileConfig) }
      : config?.print ?? { dpi: 300, paper: "4R", widthIn: 4, heightIn: 6, fit: "CONTAIN" };

  const updated = await prisma.frame.update({
    where: { id },
    data: {
      name: typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 60) : frame.name,
      category: nextCategory,
      frameType,
      isRecommended:
        typeof body.isRecommended === "boolean" ? body.isRecommended : frame.isRecommended,
      isActive: typeof body.isActive === "boolean" ? body.isActive : frame.isActive,
      sortOrder: Number.isInteger(body.sortOrder) ? Number(body.sortOrder) : frame.sortOrder,
      slotCount: nextSlots.length,
      slotsConfig: serializeSlotsConfig({ version: 2, slots: nextSlots, print: nextPrint }),
    },
  });

  return NextResponse.json(serializeFrame(updated));
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireOperator();
  if (guard) return guard;

  const { id } = await ctx.params;
  let filePaths: string[] = [];
  const result = await prisma.$transaction(async (tx) => {
    const frame = await tx.frame.findUnique({ where: { id } });
    if (!frame) return "NOT_FOUND" as const;

    if (frame.preOrderId) {
      const preOrder = await tx.preOrder.findUnique({
        where: { id: frame.preOrderId },
        select: { status: true },
      });
      if (preOrder?.status === "ACTIVE") return "ACTIVE_PO" as const;
    }

    if (await tx.photoSession.count({ where: { frameId: id } })) return "IN_USE" as const;

    const paths = [frame.overlayPath, frame.thumbnailPath].filter(
      (file): file is string => Boolean(file)
    );
    const resolved = paths.map(resolveStoragePath);
    if (resolved.some((file) => !file)) return "INVALID_PATH" as const;
    filePaths = resolved.filter((file): file is string => Boolean(file));

    await tx.frame.delete({ where: { id } });
    return "DELETED" as const;
  });

  if (result === "NOT_FOUND") return notFound("Frame tidak ditemukan");
  if (result === "ACTIVE_PO") return conflict("ACTIVE", "Frame terikat pada sesi PO aktif");
  if (result === "IN_USE") return conflict("IN_USE", "Frame terikat pada sesi tersimpan");
  if (result === "INVALID_PATH") return badRequest("Path file frame tidak valid");

  try {
    await Promise.all(filePaths.map((file) => fs.rm(file, { force: true })));
  } catch (error) {
    console.error("Frame files cleanup failed:", error);
    return NextResponse.json({ error: "Frame dihapus, tetapi file fisiknya gagal dibersihkan" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
