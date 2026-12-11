"use client";

import { useEffect, useState } from "react";
import { kioskJson } from "./api";

interface ActivePreOrder {
  id: string;
  poCode: string;
  customerName: string;
  packageType: string;
  frameType: string;
}

export function PreOrderBanner() {
  const [preOrder, setPreOrder] = useState<ActivePreOrder | null>(null);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      const result = await kioskJson<{ preOrder: ActivePreOrder | null }>("/api/kiosk/pre-orders/active");
      if (!cancelled && result.ok && result.data) setPreOrder(result.data.preOrder);
    };
    void poll();
    const timer = setInterval(poll, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  if (!preOrder) return null;
  return (
    <div className="shrink-0 border-b-2 border-ink bg-brand-yellow px-3 py-1 text-center font-display text-xs uppercase">
      SESI PO: {preOrder.poCode} — {preOrder.customerName} ({preOrder.packageType})
    </div>
  );
}
