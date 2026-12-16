/**
 * Query antrean operator (§6.1) — item aktif + riwayat terbaru.
 */
import { prisma } from "./prisma";
import { TRANSACTION_STATUS } from "./constants";
import { isPublicLinkValid, type EventInfo } from "./event-window";
import { getPackagePrices } from "./package-prices";
import { resolveQueuePackageName } from "./operator-package";
import type { ProcessingStage, QueueItem, QueuePayload } from "./operator-types";

export type { ProcessingStage, QueueItem, QueuePayload };

const include = {
  preOrder: { select: { packageLabel: true, packageType: true } },
  session: {
    include: {
      photos: { select: { shotIndex: true }, orderBy: { shotIndex: "asc" } },
      frame: {
        select: {
          id: true,
          name: true,
          frameType: true,
          slotCount: true,
          canvasWidth: true,
          canvasHeight: true,
        },
      },
    },
  },
} as const;

type Row = Awaited<ReturnType<typeof fetchRows>>[number];

function getFrameType(row: Row): "STRIP" | "KORAN" | null {
  const sessionFrameType = row.session?.frame?.frameType;
  if (sessionFrameType === "KORAN" || sessionFrameType === "STRIP") return sessionFrameType;

  const storedType = row.orderType === "PO" ? row.preOrder?.packageType : row.frameType;
  if (storedType === "KORAN" || storedType === "STRIP") return storedType;
  return null;
}

function fetchRows() {
  return prisma.transaction.findMany({
    include,
    orderBy: { createdAt: "desc" },
    take: 300,
  });
}

export function deriveStage(row: Row): ProcessingStage | null {
  const session = row.session;
  if (!session) return null;
  if (!session.frameId) return "FRAME";
  if (session.photos.length < (session.frame?.slotCount ?? 6)) return "PHOTO";
  if (!session.finalImagePath) return "REVIEW";
  return "READY";
}

export function toQueueItem(row: Row, info: EventInfo, packageName: string | null): QueueItem {
  const now = Date.now();
  const ageMs = now - row.createdAt.getTime();
  const hasFinal = Boolean(row.session?.finalImagePath);
  const frameType = getFrameType(row);
  return {
    id: row.id,
    code: row.code,
    status: row.status,
    totalAmount: row.totalAmount,
    totalPrice: row.totalAmount,
    packageStripsCount: row.packageStripsCount,
    paymentMethod: row.paymentMethod,
    createdAt: row.createdAt.toISOString(),
    paidAt: row.paidAt?.toISOString() ?? null,
    expiresAt: row.expiresAt.toISOString(),
    cancelReason: row.cancelReason,
    remainingMs:
      row.status === TRANSACTION_STATUS.PENDING
        ? Math.max(0, row.expiresAt.getTime() - now)
        : null,
    stage: deriveStage(row),
    sessionId: row.session?.id ?? null,
    frameId: row.session?.frameId ?? null,
    frameName: row.session?.frame?.name ?? null,
    frame: row.session?.frame
      ? { frameType: row.session.frame.frameType === "KORAN" ? "KORAN" : "STRIP" }
      : null,
    frameType,
    packageName,
    slotCount: row.session?.frame?.slotCount ?? null,
    photoCount: row.session?.photos.length ?? 0,
    hasFinal,
    softCopyAvailable:
      hasFinal &&
      isPublicLinkValid(
        {
          status: row.status,
          createdAt: row.createdAt,
          session: row.session ? { finalImagePath: row.session.finalImagePath } : null,
        },
        info
      ),
    stale:
      row.status === TRANSACTION_STATUS.PROCESSING &&
      info.maxHours > 0 &&
      ageMs > info.maxHours * 3_600_000,
  };
}

const ACTIVE: string[] = [
  TRANSACTION_STATUS.PENDING,
  TRANSACTION_STATUS.PAID,
  TRANSACTION_STATUS.PROCESSING,
];
const STATUS_ORDER: Record<string, number> = { PENDING: 0, PROCESSING: 1, PAID: 2 };

export async function listQueue(info: EventInfo): Promise<QueuePayload> {
  const [rows, packages] = await Promise.all([fetchRows(), getPackagePrices()]);
  const active: QueueItem[] = [];
  const recent: QueueItem[] = [];
  let completed = 0;
  let cancelled = 0;

  for (const row of rows) {
    const frameType = getFrameType(row);
    const packageName = resolveQueuePackageName(
      row.orderType,
      frameType,
      row.packagePriceId,
      row.preOrder?.packageLabel ?? null,
      row.totalAmount,
      packages
    );
    const item = toQueueItem(row, info, packageName);
    if (ACTIVE.includes(row.status)) {
      active.push(item);
    } else {
      recent.push(item);
      if (row.status === TRANSACTION_STATUS.COMPLETED) completed++;
      if (row.status === TRANSACTION_STATUS.CANCELLED) cancelled++;
    }
  }

  active.sort(
    (a, b) =>
      (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9) ||
      b.createdAt.localeCompare(a.createdAt)
  );

  return {
    active,
    recent: recent.slice(0, 50),
    counts: { active: active.length, completed, cancelled },
  };
}
