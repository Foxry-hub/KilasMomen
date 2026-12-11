import type { Frame } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isOperatorAuthenticated } from "@/lib/auth";

/** Exclusive frame assets are visible only to their operator or the owning active PO. */
export async function canAccessFrameAsset(request: Request, frame: Frame): Promise<boolean> {
  if (!frame.isExclusive || (await isOperatorAuthenticated())) return true;

  const transactionId = new URL(request.url).searchParams.get("transactionId");
  if (!transactionId) return false;
  const transaction = await prisma.transaction.findUnique({
    where: { id: transactionId },
    include: { preOrder: true },
  });
  return Boolean(
    transaction?.orderType === "PO" &&
      transaction.status === "PROCESSING" &&
      transaction.preOrder?.status === "ACTIVE" &&
      transaction.preOrder.frameType === "EXCLUSIVE" &&
      transaction.preOrderId === frame.preOrderId
  );
}
