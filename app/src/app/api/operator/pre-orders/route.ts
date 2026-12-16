import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { badRequest, requireOperator } from "@/lib/operator-api";
import { prisma } from "@/lib/prisma";
import { analyzeFrame, FrameError } from "@/features/frames/analyze";
import { createFrame, serializeFrame } from "@/features/frames/frame-service";
import { suggestPrintProfile } from "@/features/frames/frame.config";
import { getPackagePrices } from "@/lib/package-prices";

function frameCategory(slotCount: number): "TWO" | "THREE" | "MANY" | null {
  if (slotCount === 2) return "TWO";
  if (slotCount === 3) return "THREE";
  if (slotCount >= 4 && slotCount <= 6) return "MANY";
  return null;
}

/** Daftar PO dan frame khusus miliknya. */
export async function GET() {
  const guard = await requireOperator();
  if (guard) return guard;

  const items = await prisma.preOrder.findMany({
    include: { frames: { orderBy: { createdAt: "asc" } } },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({
    items: items.map((item) => ({
      ...item,
      createdAt: item.createdAt.toISOString(),
      frames: item.frames.map(serializeFrame),
    })),
  });
}

/** Buat PO dari pembayaran WhatsApp dan simpan frame eksklusifnya. */
export async function POST(request: Request) {
  const guard = await requireOperator();
  if (guard) return guard;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return badRequest("Formulir tidak valid");
  }

  const customerName = String(form.get("customerName") ?? "").trim();
  const packagePriceId = form.get("packagePriceId");
  const designType = form.get("designType");
  const selectedPackage = (await getPackagePrices()).find((option) => option.id === packagePriceId);
  const frameType = "EXCLUSIVE";
  if (!customerName || customerName.length > 60) return badRequest("Nama pemesan wajib diisi (maks. 60 karakter)");
  if (!selectedPackage || (designType !== "OWN" && designType !== "TEAM")) {
    return badRequest("Paket PO tidak valid");
  }
  const price =
    designType === "OWN" ? selectedPackage.pricePOCustomOwn : selectedPackage.pricePOCustomTeam;
  const packageLabel = `${selectedPackage.name} — ${
    designType === "OWN" ? "Desain Sendiri" : "Request Desain Tim"
  }`;

  const files = form.getAll("frames").filter((file): file is File => file instanceof File && file.size > 0);
  if (files.length === 0) {
    return badRequest("Unggah minimal satu PNG untuk frame eksklusif");
  }

  const prepared: {
    file: Buffer;
    category: "TWO" | "THREE" | "MANY";
    slots: Awaited<ReturnType<typeof analyzeFrame>>["slots"];
    print: ReturnType<typeof suggestPrintProfile>;
  }[] = [];
  try {
    for (const file of files) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const analysis = await analyzeFrame(buffer);
      const category = frameCategory(analysis.slots.length);
      if (!category) {
        return badRequest("Setiap frame harus memiliki 2 sampai 6 slot transparan");
      }
      const paper = "4R";
      prepared.push({
        file: buffer,
        category,
        slots: analysis.slots,
        print: suggestPrintProfile(analysis.width, analysis.height, paper),
      });
    }
  } catch (error) {
    if (error instanceof FrameError) return badRequest(error.message);
    console.error("Pre-order frame analysis failed:", error);
    return NextResponse.json({ error: "Gagal menganalisis frame" }, { status: 500 });
  }

  let preOrder: { id: string; poCode: string };
  try {
    preOrder = await prisma.$transaction(async (tx) => {
      const count = await tx.preOrder.count();
      const poCode = `PO-${String(count + 1).padStart(2, "0")}`;
      const created = await tx.preOrder.create({
        data: {
          poCode,
          customerName,
          packageType: selectedPackage.frameType,
          packageLabel,
          price,
          frameType,
        },
        select: { id: true, poCode: true },
      });
      return created;
    });
  } catch (error) {
    console.error("Pre-order creation failed:", error);
    return NextResponse.json({ error: "Gagal membuat sesi PO" }, { status: 500 });
  }

  try {
    for (const [index, frame] of prepared.entries()) {
      const prefix = `[EXCLUSIVE] ${preOrder.poCode} — `;
      const suffix = ` (${selectedPackage.frameType}) ${index + 1}`;
      const customerLabel = customerName.slice(0, 60 - prefix.length - suffix.length);
      await createFrame({
        file: frame.file,
        name: `${prefix}${customerLabel}${suffix}`,
        category: frame.category,
        frameType: selectedPackage.frameType,
        isRecommended: false,
        slots: frame.slots,
        print: {
          dpi: frame.print.dpi,
          paper: "4R",
          widthIn: frame.print.widthIn,
          heightIn: frame.print.heightIn,
          fit: frame.print.fit,
        },
        isExclusive: true,
        preOrderId: preOrder.id,
      });
    }
  } catch (error) {
    const storedFrames = await prisma.frame.findMany({
      where: { preOrderId: preOrder.id },
      select: { overlayPath: true, thumbnailPath: true },
    });
    await prisma.preOrder.delete({ where: { id: preOrder.id } });
    await Promise.all(
      storedFrames.flatMap((frame) =>
        [frame.overlayPath, frame.thumbnailPath]
          .filter((file): file is string => Boolean(file))
          .map((file) =>
            fs.unlink(path.resolve(process.cwd(), "storage", file)).catch((cleanupError: unknown) => {
              console.error("Failed to clean up incomplete PO frame:", cleanupError);
            })
          )
      )
    );
    if (error instanceof FrameError) return badRequest(error.message);
    console.error("Pre-order frame save failed:", error);
    return NextResponse.json({ error: "Gagal menyimpan frame PO" }, { status: 500 });
  }

  const item = await prisma.preOrder.findUniqueOrThrow({
    where: { id: preOrder.id },
    include: { frames: { orderBy: { createdAt: "asc" } } },
  });
  return NextResponse.json(
    {
      ...item,
      createdAt: item.createdAt.toISOString(),
      frames: item.frames.map(serializeFrame),
    },
    { status: 201 }
  );
}
