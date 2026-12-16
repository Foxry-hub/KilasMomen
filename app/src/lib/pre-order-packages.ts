import type { PackagePriceRow } from "./package-prices";

export function buildPreOrderPackageOptions(packages: PackagePriceRow[]) {
  return packages.flatMap((pkg) => [
    {
      id: `${pkg.id}:OWN`,
      packagePriceId: pkg.id,
      designType: "OWN" as const,
      label: `${pkg.name} — Desain Sendiri (Rp${pkg.pricePOCustomOwn.toLocaleString("id-ID")})`,
      price: pkg.pricePOCustomOwn,
    },
    {
      id: `${pkg.id}:TEAM`,
      packagePriceId: pkg.id,
      designType: "TEAM" as const,
      label: `${pkg.name} — Request Desain Tim (Rp${pkg.pricePOCustomTeam.toLocaleString("id-ID")})`,
      price: pkg.pricePOCustomTeam,
    },
  ]);
}
