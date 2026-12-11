import { NextResponse } from "next/server";
import { requireKiosk } from "@/lib/kiosk-api";
import { prisma } from "@/lib/prisma";

/** PO aktif untuk indikator dan fast-track pada halaman splash kios. */
export async function GET(request: Request) {
  const guard = await requireKiosk(request);
  if (guard) return guard;

  const preOrder = await prisma.preOrder.findFirst({
    where: { status: "ACTIVE" },
    select: { id: true, poCode: true, customerName: true, packageType: true, frameType: true },
  });
  return NextResponse.json({ preOrder });
}
