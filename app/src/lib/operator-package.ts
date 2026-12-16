import type { PackagePriceRow } from "./package-prices";

export function resolveQueuePackageName(
  orderType: string,
  frameType: "STRIP" | "KORAN" | null,
  packagePriceId: string | null,
  packageLabel: string | null,
  totalPrice: number,
  packages: PackagePriceRow[]
): string | null {
  if (orderType === "PO" && packageLabel && /Paket\s+[1-3]/i.test(packageLabel)) {
    return packageLabel;
  }

  const packageById = packages.find(
    (pkg) => pkg.id === packagePriceId && (!frameType || pkg.frameType === frameType)
  );
  if (packageById) return packageById.name;

  const packageByPrice = packages.find(
    (pkg) =>
      pkg.frameType === frameType &&
      (orderType === "PO"
        ? pkg.pricePOCustomOwn === totalPrice || pkg.pricePOCustomTeam === totalPrice
        : pkg.priceOTS === totalPrice)
  );
  return packageByPrice?.name ?? packageLabel;
}
