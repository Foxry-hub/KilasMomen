import { NextResponse } from "next/server";
import { badRequest, conflict, notFound, requireKiosk } from "@/lib/kiosk-api";
import { TRANSACTION_STATUS } from "@/lib/constants";
import { prisma } from "@/lib/prisma";
import { publish } from "@/lib/events";

/** PATCH /api/kiosk/sessions/[id]/frame — simpan frame terpilih (§7.4). */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireKiosk(request);
  if (guard) return guard;

  const { id } = await ctx.params;
  let body: { frameId?: unknown } = {};
  try {
    body = (await request.json()) as { frameId?: unknown };
  } catch {
    return badRequest("Body tidak valid");
  }

  const frameId = typeof body.frameId === "string" ? body.frameId : "";

  const session = await prisma.photoSession.findUnique({
    where: { id },
    include: { transaction: { include: { preOrder: true } }, photos: true },
  });
  if (!session) return notFound("Sesi tidak ditemukan");
  if (session.transaction.status !== TRANSACTION_STATUS.PROCESSING) {
    return conflict(session.transaction.status, "Frame hanya dapat dipilih saat sesi diproses");
  }

  if (body.frameId === null) {
    if (session.photos.length) return conflict(session.transaction.status, "Frame tidak dapat diganti setelah foto diambil");
    await prisma.photoSession.update({ where: { id }, data: { frameId: null } });
    publish("session", { action: "frame-cleared", sessionId: id });
    return NextResponse.json({ ok: true, frameId: null });
  }

  if (!frameId) return badRequest("Frame tidak valid");

  const frame = await prisma.frame.findUnique({ where: { id: frameId } });
  if (!frame || !frame.isActive) return badRequest("Frame tidak tersedia");

  const transaction = session.transaction;
  const preOrder = transaction.preOrder;
  if (transaction.orderType === "PO" && !preOrder) {
    return badRequest("Data PO tidak valid");
  }
  if (transaction.orderType === "PO" && preOrder?.status !== "ACTIVE") {
    return conflict(transaction.status, "Sesi PO tidak aktif");
  }
  const expectedFrameType = preOrder?.packageType ?? transaction.frameType;
  const isAllowed =
    transaction.orderType === "PO" && preOrder?.frameType === "EXCLUSIVE"
      ? frame.isExclusive && frame.preOrderId === preOrder.id
      : !frame.isExclusive && frame.preOrderId === null;
  if (!isAllowed) return badRequest("Frame tidak tersedia untuk sesi ini");
  if (frame.frameType !== expectedFrameType) return badRequest("Tipe frame tidak sesuai paket");

  await prisma.photoSession.update({
    where: { id },
    data: { frameId },
  });

  publish("session", { action: "frame-chosen", sessionId: id, frameId });
  return NextResponse.json({ ok: true, frameId });
}
