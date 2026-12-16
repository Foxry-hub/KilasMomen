import { NextResponse } from "next/server";
import { requireKiosk } from "@/lib/kiosk-api";
import { prisma } from "@/lib/prisma";
import { SETTING_KEYS, getSetting } from "@/lib/settings";
import { serializeFrame } from "@/features/frames/frame-service";

/** GET /api/kiosk/frames — katalog frame aktif (§7.4). Rekomendasi di atas, lalu sortOrder/nama. */
export async function GET(request: Request) {
  const guard = await requireKiosk(request);
  if (guard) return guard;

  const url = new URL(request.url);
  const transactionId = url.searchParams.get("transactionId");
  const transaction = transactionId
    ? await prisma.transaction.findUnique({
        where: { id: transactionId },
        include: { preOrder: true },
      })
    : null;
  if (transactionId && !transaction) {
    return NextResponse.json({ error: "Transaksi tidak ditemukan" }, { status: 404 });
  }
  if (transaction && transaction.status !== "PROCESSING") {
    return NextResponse.json({ error: "Sesi frame tidak aktif" }, { status: 409 });
  }

  const orderType = transaction?.orderType ?? "OTS";
  const po = transaction?.preOrder;
  if (orderType === "PO" && !po) {
    return NextResponse.json({ error: "Data PO tidak valid" }, { status: 409 });
  }
  if (orderType === "PO" && po?.status !== "ACTIVE") {
    return NextResponse.json({ error: "Sesi PO tidak aktif" }, { status: 409 });
  }
  const expectedFrameType = po?.packageType ?? transaction?.frameType ?? "STRIP";
  const where =
    orderType === "PO" && po?.frameType === "EXCLUSIVE"
      ? { isActive: true, isExclusive: true, preOrderId: po.id, frameType: expectedFrameType }
      : {
          isActive: true,
          isExclusive: false,
          preOrderId: null,
          frameType: expectedFrameType,
        };

  const frames = await prisma.frame.findMany({
    where,
    orderBy: [{ isRecommended: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
  });

  let rows = frames.map(serializeFrame);

  const filterByPaper = (await getSetting(SETTING_KEYS.KIOSK_FILTER_BY_ACTIVE_PAPER)) === "true";
  if (filterByPaper) {
    const activePaper = (await getSetting(SETTING_KEYS.PRINT_ACTIVE_PAPER)) || "4R";
    rows = rows.filter((f) => f.print?.paper === activePaper);
  }

  if (transactionId) {
    rows = rows.map((frame) =>
      frame.isExclusive
        ? {
            ...frame,
            overlayUrl: `${frame.overlayUrl}?transactionId=${encodeURIComponent(transactionId)}`,
            thumbnailUrl: `${frame.thumbnailUrl}?transactionId=${encodeURIComponent(transactionId)}`,
          }
        : frame
    );
  }

  return NextResponse.json({ frames: rows });
}
