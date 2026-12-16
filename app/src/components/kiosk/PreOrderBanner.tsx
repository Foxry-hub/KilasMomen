"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { kioskJson } from "./api";

export interface ActivePreOrder {
  poCode: string;
  customerName: string;
}

export function PreOrderBanner() {
  const pathname = usePathname();
  const [preOrder, setPreOrder] = useState<ActivePreOrder | null>(null);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      const result = await kioskJson<{ preOrder: ActivePreOrder | null }>(
        "/api/kiosk/pre-orders/active"
      );
      if (!cancelled && result.ok && result.data) setPreOrder(result.data.preOrder);
    };
    void poll();
    const timer = setInterval(poll, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  if (pathname !== "/kiosk" && !preOrder) return null;
  if (pathname !== "/kiosk") {
    return (
      <div className="shrink-0 border-b-2 border-ink bg-brand-yellow px-3 py-1 text-center font-display text-xs uppercase">
        SESI PO: {preOrder?.poCode} — {preOrder?.customerName}
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-none absolute right-4 top-4 z-20 max-w-[calc(100%-2rem)] border-4 border-ink px-3 py-2 text-right font-display text-xs uppercase shadow-brut-sm ${
        preOrder ? "bg-brand-pink" : "bg-brand-yellow"
      }`}
    >
      {preOrder
        ? `SESI PO: ${preOrder.poCode} — ${preOrder.customerName}`
        : "MODE: REGULER (OTS)"}
    </div>
  );
}
