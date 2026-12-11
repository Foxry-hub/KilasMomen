"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import type { FrameRow } from "@/lib/operator-types";
import { apiJson, rupiah } from "./utils";

interface PreOrderRow {
  id: string;
  poCode: string;
  customerName: string;
  packageType: "STRIP" | "KORAN";
  price: number;
  frameType: "EXCLUSIVE" | "REGULAR";
  status: "WAITING" | "ACTIVE" | "COMPLETED";
  frames: FrameRow[];
}

export function PreOrderPanel() {
  const [items, setItems] = useState<PreOrderRow[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [packageType, setPackageType] = useState<"STRIP" | "KORAN">("STRIP");
  const [price, setPrice] = useState("");
  const [frameType, setFrameType] = useState<"EXCLUSIVE" | "REGULAR">("EXCLUSIVE");
  const [files, setFiles] = useState<File[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const { ok, data } = await apiJson<{ items: PreOrderRow[] }>("/api/operator/pre-orders");
    if (ok) {
      setItems(data.items);
      setError(null);
    } else {
      setError((data as { error?: string }).error ?? "Gagal memuat daftar PO");
    }
  }, []);

  useEffect(() => {
    apiJson<{ items: PreOrderRow[] }>("/api/operator/pre-orders").then(({ ok, data }) => {
      if (ok) {
        setItems(data.items);
        setError(null);
      } else {
        setError((data as { error?: string }).error ?? "Gagal memuat daftar PO");
      }
    });
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase();
    return items.filter(
      (item) =>
        !q ||
        item.poCode.toLocaleLowerCase().includes(q) ||
        item.customerName.toLocaleLowerCase().includes(q)
    );
  }, [items, search]);

  const create = async () => {
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append("customerName", customerName);
    form.append("packageType", packageType);
    form.append("price", price);
    form.append("frameType", frameType);
    files.forEach((file) => form.append("frames", file));
    try {
      const response = await fetch("/api/operator/pre-orders", { method: "POST", body: form });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Gagal membuat sesi PO");
      setCustomerName("");
      setPrice("");
      setFiles([]);
      setError(null);
      await reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Gagal membuat sesi PO");
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (item: PreOrderRow, action: "activate" | "reset") => {
    setBusy(true);
    setError(null);
    const { ok, data } = await apiJson(`/api/operator/pre-orders/${item.id}`, {
      method: "PATCH",
      body: { action },
    });
    if (!ok) {
      setError((data as { error?: string }).error ?? "Gagal mengubah status PO");
    } else {
      await reload();
    }
    setBusy(false);
  };

  return (
    <div className="scrollbar-brut flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3">
      <h1 className="font-display text-xl uppercase">Manajemen PO</h1>

      <section className="border-4 border-ink bg-white p-3 shadow-brut">
        <h2 className="mb-3 font-display uppercase">Buat Sesi PO dari WhatsApp</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-display uppercase">Nama pemesan</span>
            <input className="border-2 border-ink px-2 py-1.5" maxLength={60} value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-display uppercase">Paket</span>
            <select className="border-2 border-ink px-2 py-1.5" value={packageType} onChange={(e) => setPackageType(e.target.value as "STRIP" | "KORAN")}>
              <option value="STRIP">STRIP · 4R (2x6)</option>
              <option value="KORAN">KORAN · A4</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-display uppercase">Sudah dibayar (Rp)</span>
            <input className="border-2 border-ink px-2 py-1.5" type="number" min="1" step="1" value={price} onChange={(e) => setPrice(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-display uppercase">Frame</span>
            <select
              className="border-2 border-ink px-2 py-1.5"
              value={frameType}
              onChange={(e) => {
                const next = e.target.value as "EXCLUSIVE" | "REGULAR";
                setFrameType(next);
                if (next === "REGULAR") setFiles([]);
              }}
            >
              <option value="EXCLUSIVE">EXCLUSIVE</option>
              <option value="REGULAR">REGULAR</option>
            </select>
          </label>
          {frameType === "EXCLUSIVE" && (
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-display uppercase">PNG frame khusus</span>
              <input
                className="border-2 border-ink px-2 py-1.5"
                type="file"
                accept="image/png"
                multiple
                onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
              />
            </label>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button size="sm" variant="success" disabled={busy} onClick={create}>
            Simpan PO
          </Button>
          {files.length > 0 && <span className="text-xs">{files.length} frame dipilih</span>}
          {error && <p role="alert" className="text-xs text-brand-red">{error}</p>}
        </div>
      </section>

      <div className="flex items-center gap-3">
        <h2 className="mr-auto font-display uppercase">Daftar PO</h2>
        <input
          aria-label="Cari nama atau kode PO"
          className="border-2 border-ink bg-white px-2 py-1.5 text-sm"
          placeholder="Cari nama atau kode PO"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="grid gap-3 xl:grid-cols-2">
        {filtered.map((item) => (
          <article key={item.id} className="border-4 border-ink bg-white p-3 shadow-brut">
            <header className="flex flex-wrap items-start gap-2">
              <div className="mr-auto">
                <h3 className="font-display uppercase">{item.poCode} — {item.customerName}</h3>
                <p className="font-mono text-xs">{item.packageType} · {item.frameType} · {rupiah(item.price)}</p>
              </div>
              <span className={`border-2 border-ink px-2 py-1 font-display text-xs ${item.status === "ACTIVE" ? "bg-brand-green" : item.status === "COMPLETED" ? "bg-paper" : "bg-brand-yellow"}`}>
                {item.status}
              </span>
            </header>
            <div className="mt-3 flex flex-wrap gap-2">
              {item.frames.map((frame) => (
                <figure key={frame.id} className="w-24">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="h-28 w-full border-2 border-ink object-contain bg-paper" src={frame.thumbnailUrl} alt={frame.name} />
                  <figcaption className="mt-1 break-words text-[10px]">{frame.name}</figcaption>
                </figure>
              ))}
              {item.frameType === "REGULAR" && <p className="text-xs text-ink/60">Menggunakan frame umum.</p>}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {item.status === "WAITING" && (
                <Button size="xs" variant="primary" disabled={busy} onClick={() => void changeStatus(item, "activate")}>
                  Buka Sesi PO di Kiosk
                </Button>
              )}
              {item.status === "ACTIVE" && (
                <Button size="xs" variant="danger" disabled={busy} onClick={() => void changeStatus(item, "reset")}>
                  Batalkan / Kembalikan ke Mode OTS
                </Button>
              )}
            </div>
          </article>
        ))}
        {filtered.length === 0 && <p className="text-sm text-ink/60">PO tidak ditemukan.</p>}
      </div>
    </div>
  );
}
