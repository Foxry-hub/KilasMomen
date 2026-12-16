/**
 * Persistensi frame (§6.3.1): unggah, analisis ulang di server, thumbnail, slotsConfig v2.
 */
import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import type { Frame } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { SETTING_KEYS, getSetting } from "@/lib/settings";
import { isValidSlotCountForCategory, type FrameCategory } from "@/lib/constants";
import { THUMB_MAX_SIDE, suggestPrintProfile } from "./frame.config";
import {
  analyzeFrame,
  buildAnalysis,
  formatLabel,
  makeThumb,
  parseSlotsConfig,
  serializeSlotsConfig,
  FrameError,
  type FrameAnalysis,
  type PrintProfileConfig,
  type Slot,
  type SlotsConfig,
} from "./analyze";

const FRAMES_DIR = path.resolve(process.cwd(), "storage", "frames");

export function frameOverlayRelativePath(id: string): string {
  return `frames/${id}.png`;
}
export function frameThumbRelativePath(id: string): string {
  return `frames/${id}.thumb.png`;
}

/** Dimensi kamera dari `camera.maxResolution` untuk peringatan upscale (§6.3.3). */
export function cameraDims(maxResolution: string): { w: number; h: number } {
  return maxResolution === "4K" ? { w: 3840, h: 2160 } : { w: 1920, h: 1080 };
}

export async function getFrameContext(): Promise<{
  activePaper: string;
  minDpiWarn: number;
  camera: { w: number; h: number };
}> {
  const [activePaper, minDpiWarn, maxRes] = await Promise.all([
    getSetting(SETTING_KEYS.PRINT_ACTIVE_PAPER),
    getSetting(SETTING_KEYS.PRINT_MIN_DPI_WARN),
    getSetting(SETTING_KEYS.CAMERA_MAX_RESOLUTION),
  ]);
  return {
    activePaper: activePaper || "4R",
    minDpiWarn: Number(minDpiWarn) || 150,
    camera: cameraDims(maxRes || "FULL_HD"),
  };
}

export interface FrameRow {
  id: string;
  name: string;
  category: string;
  frameType: "STRIP" | "KORAN";
  isRecommended: boolean;
  slotCount: number;
  slots: Slot[];
  print: PrintProfileConfig | null;
  canvasWidth: number;
  canvasHeight: number;
  overlayPath: string;
  thumbnailPath: string | null;
  isActive: boolean;
  isExclusive: boolean;
  preOrderId: string | null;
  sortOrder: number;
  formatLabel: string;
  overlayUrl: string;
  thumbnailUrl: string;
}

export function serializeFrame(frame: Frame): FrameRow {
  const config = parseSlotsConfig(frame.slotsConfig);
  const overlayPath = frame.overlayPath;
  const thumbnailPath = frame.thumbnailPath ?? overlayPath;
  return {
    id: frame.id,
    name: frame.name,
    category: frame.category,
    frameType: frame.frameType === "KORAN" ? "KORAN" : "STRIP",
    isRecommended: frame.isRecommended,
    slotCount: frame.slotCount,
    slots: config?.slots ?? [],
    print: config?.print ?? null,
    canvasWidth: frame.canvasWidth,
    canvasHeight: frame.canvasHeight,
    overlayPath,
    thumbnailPath,
    isActive: frame.isActive,
    isExclusive: frame.isExclusive,
    preOrderId: frame.preOrderId,
    sortOrder: frame.sortOrder,
    formatLabel: formatLabel(frame.canvasWidth, frame.canvasHeight, config?.print.paper ?? "4R"),
    overlayUrl: `/api/media/${overlayPath}`,
    thumbnailUrl: `/api/media/${thumbnailPath}`,
  };
}

export interface CreateFrameInput {
  file: Buffer;
  name: string;
  category: FrameCategory;
  frameType: "STRIP" | "KORAN";
  isRecommended: boolean;
  /** Slot/profil yang disesuaikan operator (opsional; divalidasi terhadap hasil analisis). */
  slots?: Slot[];
  print?: PrintProfileConfig;
  isExclusive?: boolean;
  preOrderId?: string | null;
}

function targetSlotsForCategory(category: FrameCategory, requested?: number): number | undefined {
  if (category === "TWO") return 2;
  if (category === "THREE") return 3;
  return requested && isValidSlotCountForCategory(category, requested) ? requested : undefined;
}

export function normalizeFrameSlots(slots: Slot[], width: number, height: number): Slot[] {
  return slots.map((slot) => {
    if (
      !slot ||
      ![slot.x, slot.y, slot.w, slot.h, slot.rotation ?? 0].every(Number.isFinite) ||
      Math.abs(slot.rotation ?? 0) > 20
    ) {
      throw new FrameError("SLOT_INVALID", "Koordinat slot tidak valid");
    }

    const w = Math.max(0, Math.min(width, Math.round(slot.w)));
    const h = Math.max(0, Math.min(height, Math.round(slot.h)));
    return {
      x: Math.max(0, Math.min(width - w, Math.round(slot.x))),
      y: Math.max(0, Math.min(height - h, Math.round(slot.y))),
      w,
      h,
      rotation: Number((slot.rotation ?? 0).toFixed(1)),
    };
  });
}

export function isSlotInsideCanvas(slot: Slot, width: number, height: number): boolean {
  const radians = ((slot.rotation ?? 0) * Math.PI) / 180;
  const halfWidth = (Math.abs(Math.cos(radians)) * slot.w + Math.abs(Math.sin(radians)) * slot.h) / 2;
  const halfHeight = (Math.abs(Math.sin(radians)) * slot.w + Math.abs(Math.cos(radians)) * slot.h) / 2;
  const centerX = slot.x + slot.w / 2;
  const centerY = slot.y + slot.h / 2;
  return (
    centerX - halfWidth >= 0 &&
    centerY - halfHeight >= 0 &&
    centerX + halfWidth <= width &&
    centerY + halfHeight <= height
  );
}

function sanitizeName(name: string): string {
  const clean = name.replace(/[<>]/g, "").trim().slice(0, 60);
  return clean || "Frame";
}

/** Analisis berkas tanpa menyimpan (§9 `/frames/analyze`). */
export async function analyzeUpload(
  file: Buffer,
  category?: FrameCategory,
  requestedSlotCount?: number
) {
  const result = await analyzeFrame(
    file,
    category ? targetSlotsForCategory(category, requestedSlotCount) : requestedSlotCount
  );
  const ctx = await getFrameContext();
  const analysis: FrameAnalysis = buildAnalysis(result, ctx.activePaper, ctx.minDpiWarn, ctx.camera);
  if (category) {
    analysis.warnings = [
      ...analysis.warnings,
      ...(isValidSlotCountForCategory(category, result.slots.length)
        ? []
        : [`Jumlah slot ${result.slots.length} tidak cocok untuk kategori ${category}`]),
    ];
  }
  return analysis;
}

export async function createFrame(input: CreateFrameInput): Promise<Frame> {
  const ctx = await getFrameContext();
  const result = await analyzeFrame(
    input.file,
    targetSlotsForCategory(input.category, input.slots?.length)
  );

  // Dimensi selalu berasal dari PNG; slot dari klien dinormalisasi ke piksel kanvas.
  const slots = normalizeFrameSlots(
    input.slots?.length ? input.slots : result.slots,
    result.width,
    result.height
  );
  const slotCount = slots.length;
  if (!isValidSlotCountForCategory(input.category, slotCount)) {
    throw new FrameError(
      "SLOT_MISMATCH",
      `Jumlah slot ${slotCount} tidak cocok untuk kategori ${input.category}`
    );
  }

  const shortSide = Math.min(result.width, result.height);
  const minSlotSide = 0.05 * shortSide;
  for (const s of slots) {
    if (!isSlotInsideCanvas(s, result.width, result.height) || s.w < minSlotSide || s.h < minSlotSide) {
      throw new FrameError("SLOT_INVALID", "Ada slot di luar kanvas atau terlalu kecil");
    }
  }

  const id = randomUUID();
  await fs.mkdir(FRAMES_DIR, { recursive: true });
  const suggestion = suggestPrintProfile(
    result.width,
    result.height,
    ctx.activePaper,
    ctx.minDpiWarn
  );
  const print: PrintProfileConfig =
    input.print ?? {
      dpi: suggestion.dpi,
      paper: suggestion.paper,
      widthIn: suggestion.widthIn,
      heightIn: suggestion.heightIn,
      fit: suggestion.fit,
    };
  const config: SlotsConfig = { version: 2, slots, print };

  const overlayFile = path.join(FRAMES_DIR, `${id}.png`);
  const thumbnailFile = path.join(FRAMES_DIR, `${id}.thumb.png`);
  try {
    await fs.writeFile(overlayFile, input.file);
    await fs.writeFile(thumbnailFile, await makeThumb(input.file, THUMB_MAX_SIDE));
    return await prisma.frame.create({
      data: {
        id,
        name: sanitizeName(input.name),
        category: input.category,
        frameType: input.frameType,
        isRecommended: input.isRecommended,
        slotCount,
        slotsConfig: serializeSlotsConfig(config),
        overlayPath: frameOverlayRelativePath(id),
        thumbnailPath: frameThumbRelativePath(id),
        canvasWidth: result.width,
        canvasHeight: result.height,
        isActive: true,
        isExclusive: input.isExclusive ?? false,
        preOrderId: input.preOrderId ?? null,
      },
    });
  } catch (error) {
    await Promise.all(
      [overlayFile, thumbnailFile].map((file) =>
        fs.rm(file, { force: true }).catch((cleanupError: unknown) => {
          console.error("Failed to clean up incomplete frame upload:", cleanupError);
        })
      )
    );
    throw error;
  }
}
