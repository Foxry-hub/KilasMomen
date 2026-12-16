"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { copy } from "@/lib/copy.id";
import { apiJson, OPERATOR_UNAUTHORIZED_EVENT } from "./utils";
import { StatusHeader } from "./StatusHeader";
import { useKioskStatus } from "./useKioskStatus";

const NAV = [
  { href: "/operator", label: copy.operator.nav.queue },
  { href: "/operator/po", label: "Manajemen PO" },
  { href: "/operator/frames", label: copy.operator.nav.frames },
  { href: "/operator/riwayat", label: copy.operator.nav.history },
  { href: "/operator/pengaturan", label: copy.operator.nav.settings },
];

/** Kerangka panel operator: brand, status, navigasi (§6.2). */
export function OperatorShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { status } = useKioskStatus();

  useEffect(() => {
    const handleUnauthorized = () => router.replace("/operator/login");
    window.addEventListener(OPERATOR_UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(OPERATOR_UNAUTHORIZED_EVENT, handleUnauthorized);
  }, [router]);

  const logout = async () => {
    await apiJson("/api/operator/logout", { method: "POST", body: {} });
    router.replace("/operator/login");
  };

  return (
    <div className="flex h-dvh flex-col overflow-x-hidden overflow-y-hidden">
      <header className="shrink-0 border-b-4 border-ink bg-paper">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4">
          <div className="flex items-baseline gap-2">
            <span className="font-display text-xl uppercase leading-none">
              {copy.brand.name}
            </span>
            <span className="font-mono text-xs uppercase text-ink/60">/ Operator</span>
          </div>
          <StatusHeader status={status} />
        </div>
        <nav className="flex flex-wrap items-center gap-1.5 border-t-2 border-ink px-3 py-1.5 pb-2 pr-2 md:flex-nowrap md:gap-2 sm:px-4">
          {NAV.map((item) => {
            const active =
              item.href === "/operator"
                ? pathname === "/operator"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={[
                  "min-h-11 shrink-0 whitespace-nowrap border-2 border-ink px-2.5 py-2 font-sans text-xs font-bold uppercase tracking-wide shadow-[3px_3px_0px_#000] sm:px-4 sm:py-2.5 sm:text-sm",
                  active ? "bg-brand-yellow" : "bg-white",
                ].join(" ")}
              >
                {item.label}
              </Link>
            );
          })}
          <button
            onClick={logout}
            className="min-h-11 shrink-0 whitespace-nowrap border-2 border-ink bg-brand-red px-2.5 py-2 font-sans text-xs font-bold uppercase tracking-wide text-white shadow-[3px_3px_0px_#000] sm:px-4 sm:py-2.5 sm:text-sm md:ml-auto"
          >
            {copy.operator.nav.logout}
          </button>
        </nav>
      </header>
      <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
    </div>
  );
}
