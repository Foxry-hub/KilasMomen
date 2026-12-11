import { NextResponse } from "next/server";
import { requireKiosk } from "@/lib/kiosk-api";
import { buildKioskStatus, KIOSK_TRANSACTION_INCLUDE } from "@/lib/kiosk-payload";
import { prisma } from "@/lib/prisma";
import {
  createPendingTransaction,
  createPreOrderTransaction,
  getActiveTransaction,
  startProcessing,
} from "@/lib/transaction-service";

async function loadStatus(id: string) {
  const transaction = await prisma.transaction.findUniqueOrThrow({
    where: { id },
    include: KIOSK_TRANSACTION_INCLUDE,
  });
  return buildKioskStatus(transaction);
}

/**
 * POST /api/kiosk/transactions — "Sentuh untuk Mulai" (§7.2).
 * Satu transaksi aktif per kiosk: bila sudah ada, kembalikan yang aktif (pemulihan §7.9).
 */
export async function POST(request: Request) {
  const guard = await requireKiosk(request);
  if (guard) return guard;

  let poCode: string | null = null;
  const bodyText = await request.text();
  if (bodyText) {
    try {
      const body = JSON.parse(bodyText) as { poCode?: unknown };
      if (body.poCode !== undefined) {
        if (typeof body.poCode !== "string" || !/^PO-\d{2,}$/.test(body.poCode)) {
          return NextResponse.json({ error: "Kode PO tidak valid" }, { status: 400 });
        }
        poCode = body.poCode;
      }
    } catch {
      return NextResponse.json({ error: "Body tidak valid" }, { status: 400 });
    }
  }

  const existing = await getActiveTransaction();
  if (existing) {
    if (poCode) {
      const requestedPo = await prisma.preOrder.findUnique({
        where: { poCode },
        select: { id: true, status: true },
      });
      if (!requestedPo || requestedPo.status !== "ACTIVE") {
        return NextResponse.json({ error: "Sesi PO tidak aktif" }, { status: 404 });
      }
      if (existing.orderType !== "PO" || existing.preOrderId !== requestedPo.id) {
        return NextResponse.json(
          { error: "Kiosk masih menjalankan sesi lain" },
          { status: 409 }
        );
      }
    }
    return NextResponse.json({ ...(await loadStatus(existing.id)), reused: true });
  }

  const activePo = poCode
    ? null
    : await prisma.preOrder.findFirst({ where: { status: "ACTIVE" }, select: { poCode: true } });
  const selectedPoCode = poCode ?? activePo?.poCode;
  const result = selectedPoCode
    ? await createPreOrderTransaction(selectedPoCode)
    : await createPendingTransaction();
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, status: result.status },
      { status: result.httpStatus }
    );
  }

  if (selectedPoCode) {
    const started = await startProcessing(result.data.id);
    if (!started.ok) {
      return NextResponse.json(
        { error: started.error, status: started.status },
        { status: started.httpStatus }
      );
    }
  }

  return NextResponse.json(
    { ...(await loadStatus(result.data.id)), reused: false },
    { status: 201 }
  );
}
