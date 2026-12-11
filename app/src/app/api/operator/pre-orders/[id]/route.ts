import { NextResponse } from "next/server";
import { badRequest, conflict, notFound, requireOperator } from "@/lib/operator-api";
import { prisma } from "@/lib/prisma";

/** Buka atau kembalikan sesi PO ke antrean. Hanya satu PO dapat aktif. */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireOperator();
  if (guard) return guard;

  const { id } = await ctx.params;
  let action: unknown;
  try {
    action = (await request.json()).action;
  } catch {
    return badRequest("Permintaan tidak valid");
  }
  if (action !== "activate" && action !== "reset") return badRequest("Aksi PO tidak valid");

  const result = await prisma.$transaction(async (tx) => {
    const current = await tx.preOrder.findUnique({ where: { id } });
    if (!current) return { error: "NOT_FOUND" as const };

    if (action === "activate") {
      if (current.status !== "WAITING") return { error: "CONFLICT" as const, status: current.status };
      const active = await tx.preOrder.findFirst({ where: { status: "ACTIVE" } });
      if (active && active.id !== id) {
        return { error: "CONFLICT" as const, status: "ACTIVE" };
      }
      const activeOts = await tx.transaction.findFirst({
        where: {
          orderType: "OTS",
          status: { in: ["PENDING", "PAID", "PROCESSING"] },
          OR: [{ session: { is: null } }, { session: { is: { finalImagePath: null } } }],
        },
        select: { id: true },
      });
      if (activeOts) return { error: "OTS_ACTIVE" as const, status: "ACTIVE" };
      const updated = await tx.preOrder.updateMany({
        where: { id, status: "WAITING" },
        data: { status: "ACTIVE" },
      });
      return updated.count ? { status: "ACTIVE" } : { error: "CONFLICT" as const, status: current.status };
    }

    if (current.status !== "ACTIVE") return { error: "CONFLICT" as const, status: current.status };
    const sessions = await tx.transaction.findMany({
      where: { preOrderId: id, status: { in: ["PAID", "PROCESSING"] } },
      include: { session: { include: { photos: true } } },
    });
    if (sessions.some((transaction) => transaction.session?.photos.length || transaction.session?.finalImagePath)) {
      return { error: "HAS_PHOTOS" as const, status: current.status };
    }
    await tx.preOrder.update({ where: { id }, data: { status: "WAITING" } });
    await tx.transaction.updateMany({
      where: { preOrderId: id, status: { in: ["PAID", "PROCESSING"] } },
      data: {
        status: "CANCELLED",
        cancelReason: "OPERATOR",
        cancelledAt: new Date(),
      },
    });
    return { status: "WAITING" };
  });

  if ("error" in result) {
    if (result.error === "NOT_FOUND") return notFound("PO tidak ditemukan");
    if (result.error === "OTS_ACTIVE") {
      return conflict(result.status, "Selesaikan sesi OTS yang sedang berjalan terlebih dahulu");
    }
    if (result.error === "HAS_PHOTOS") {
      return conflict(result.status, "Sesi sudah memiliki foto; selesaikan sesi sebelum membatalkan");
    }
    return conflict(result.status, "Status PO sudah berubah");
  }
  return NextResponse.json({ status: result.status });
}
