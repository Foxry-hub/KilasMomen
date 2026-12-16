import { prisma } from "@/lib/prisma";

export type PackageFrameType = "STRIP" | "KORAN";

export interface PackagePriceRow {
  id: string;
  frameType: PackageFrameType;
  name: string;
  printQuota: string;
  priceOTS: number;
  pricePOCustomOwn: number;
  pricePOCustomTeam: number;
}

const INITIALIZED_KEY = "pricing.dynamicPackagesInitialized";

const DEFAULT_PACKAGE_PRICES: Omit<PackagePriceRow, "id">[] = [
  {
    frameType: "STRIP",
    name: "Strip Paket 1 (1–2 orang)",
    printQuota: "1 lembar 4R (2 strip) + QR",
    priceOTS: 25_000,
    pricePOCustomOwn: 20_000,
    pricePOCustomTeam: 25_000,
  },
  {
    frameType: "STRIP",
    name: "Strip Paket 2 (3–6 orang)",
    printQuota: "3 lembar 4R (6 strip) + QR",
    priceOTS: 60_000,
    pricePOCustomOwn: 55_000,
    pricePOCustomTeam: 65_000,
  },
  {
    frameType: "KORAN",
    name: "Koran Paket 1 (1–3 orang)",
    printQuota: "1–2 lembar cetak + QR",
    priceOTS: 50_000,
    pricePOCustomOwn: 45_000,
    pricePOCustomTeam: 55_000,
  },
  {
    frameType: "KORAN",
    name: "Koran Paket 2 (4–8 orang)",
    printQuota: "3–4 lembar cetak + QR",
    priceOTS: 70_000,
    pricePOCustomOwn: 65_000,
    pricePOCustomTeam: 75_000,
  },
  {
    frameType: "KORAN",
    name: "Koran Paket 3 (Sekampung)",
    printQuota: "5–6 lembar cetak + QR",
    priceOTS: 80_000,
    pricePOCustomOwn: 75_000,
    pricePOCustomTeam: 85_000,
  },
];

export async function getPackagePrices(): Promise<PackagePriceRow[]> {
  const initialized = await prisma.setting.findUnique({ where: { key: INITIALIZED_KEY } });
  if (!initialized) {
    await prisma.$transaction(async (tx) => {
      const marker = await tx.setting.findUnique({ where: { key: INITIALIZED_KEY } });
      if (marker) return;

      for (const [index, price] of DEFAULT_PACKAGE_PRICES.entries()) {
        await tx.packagePrice.create({
          data: { ...price, id: `initial-package-${index + 1}` },
        });
      }
      await tx.setting.create({ data: { key: INITIALIZED_KEY, value: "true" } });
    });
  }

  const prices = await prisma.packagePrice.findMany({
    orderBy: [{ frameType: "asc" }, { name: "asc" }],
  });
  return prices.sort(
    (a, b) =>
      (a.frameType === "STRIP" ? 0 : 1) - (b.frameType === "STRIP" ? 0 : 1) ||
      a.name.localeCompare(b.name)
  ) as PackagePriceRow[];
}
