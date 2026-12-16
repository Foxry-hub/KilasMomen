"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import type { FrameRow } from "@/lib/operator-types";
import type { PackagePriceRow } from "@/lib/package-prices";
import { buildPreOrderPackageOptions } from "@/lib/pre-order-packages";
import { apiJson, rupiah } from "./utils";

interface PreOrderRow {
  id: string;
  poCode: string;
  customerName: string;
  packageType: "STRIP" | "KORAN";
  packageLabel: string;
  price: number;
  frameType: "EXCLUSIVE" | "REGULAR";
  status: "WAITING" | "ACTIVE" | "COMPLETED";
  frames: FrameRow[];
}

export function PreOrderPanel() {
  const [items, setItems] = useState<PreOrderRow[]>([]);
  const [packagePrices, setPackagePrices] = useState<PackagePriceRow[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [packageOptionId, setPackageOptionId] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const packageOptions = useMemo(
    () => buildPreOrderPackageOptions(packagePrices),
    [packagePrices]
  );
  const selectedPackage =
    packageOptions.find((option) => option.id === packageOptionId) ?? packageOptions[0];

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
    let active = true;
    apiJson<{ items: PreOrderRow[] }>("/api/operator/pre-orders")
      .then(({ ok, data }) => {
        if (!active) return;
        if (ok) setItems(data.items);
        else setError((data as { error?: string }).error ?? "Gagal memuat daftar PO");
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Gagal memuat daftar PO");
      });
    apiJson<{ packagePrices: PackagePriceRow[] }>("/api/operator/settings")
      .then(({ ok, data }) => {
        if (!active || !ok) return;
        const prices = data.packagePrices ?? [];
        setPackagePrices(prices);
        setPackageOptionId((current) => current || `${prices[0]?.id ?? ""}:OWN`);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Gagal memuat harga paket");
      });
    return () => {
      active = false;
    };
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
    if (!selectedPackage) {
      setError("Belum ada paket harga. Atur paket terlebih dahulu.");
      setBusy(false);
      return;
    }
    form.append("packagePriceId", selectedPackage.packagePriceId);
    form.append("designType", selectedPackage.designType);
    files.forEach((file) => form.append("frames", file));
    try {
      const response = await fetch("/api/operator/pre-orders", { method: "POST", body: form });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Gagal membuat sesi PO");
      setCustomerName("");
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
      <h1 className="font-sans text-xl font-semibold uppercase tracking-wide">Manajemen PO</h1>

      <section className="border-4 border-ink bg-white p-2 shadow-brut sm:p-3">
        <h2 className="mb-3 font-sans font-semibold uppercase tracking-wide">Buat Sesi PO dari WhatsApp</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="flex min-w-0 flex-col gap-1 text-xs">
            <span className="font-sans font-semibold uppercase tracking-wide">Nama pemesan</span>
            <input className="min-h-11 w-full border-2 border-ink px-2 py-1.5" maxLength={60} value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs">
            <span className="font-sans font-semibold uppercase tracking-wide">Paket &amp; opsi desain</span>
            <select
              className="min-h-11 w-full border-2 border-ink px-2 py-1.5"
              value={selectedPackage?.id ?? ""}
              onChange={(event) => setPackageOptionId(event.target.value)}
            >
              {packageOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs">
            <span className="font-sans font-semibold uppercase tracking-wide">Sudah dibayar (Rp)</span>
            <input
              className="min-h-11 w-full border-2 border-ink bg-paper px-2 py-1.5"
              type="text"
              value={selectedPackage ? rupiah(selectedPackage.price) : ""}
              readOnly
            />
          </label>
          <div className="flex items-center">
            <span className="border-2 border-ink bg-brand-green px-2 py-1 font-sans text-[11px] font-semibold uppercase tracking-wide">
              FRAME: EXCLUSIVE (OTOMATIS)
            </span>
          </div>
          <label className="flex min-w-0 flex-col gap-1 text-xs">
            <span className="font-sans font-semibold uppercase tracking-wide">PNG frame khusus</span>
            <input
              className="min-h-11 w-full border-2 border-ink px-2 py-1.5"
              type="file"
              accept="image/png"
              multiple
              onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
            />
          </label>
        </div>
        <div className="mt-3 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
          <Button size="sm" variant="success" className="w-full sm:w-auto" disabled={busy || !selectedPackage} onClick={create}>
            Simpan PO
          </Button>
          {files.length > 0 && <span className="text-xs">{files.length} frame dipilih</span>}
          {error && <p role="alert" className="text-xs text-brand-red">{error}</p>}
        </div>
      </section>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <h2 className="mr-auto font-sans font-semibold uppercase tracking-wide">Daftar PO</h2>
        <input
          aria-label="Cari nama atau kode PO"
          className="min-h-11 w-full border-2 border-ink bg-white px-2 py-1.5 text-sm sm:w-auto"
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
                <h3 className="font-sans font-semibold uppercase tracking-wide">{item.poCode} — {item.customerName}</h3>
                <p className="text-xs">{item.packageLabel}</p>
                <p className="font-mono text-xs">{item.packageType} · FRAME: {item.frameType} · {rupiah(item.price)}</p>
              </div>
              <span className={`border-2 border-ink px-2 py-1 font-sans text-[11px] font-semibold uppercase tracking-wide ${item.status === "ACTIVE" ? "bg-brand-green" : item.status === "COMPLETED" ? "bg-paper" : "bg-brand-yellow"}`}>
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
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              {item.status === "WAITING" && (
                <Button size="xs" variant="primary" className="w-full sm:w-auto" disabled={busy} onClick={() => void changeStatus(item, "activate")}>
                  Buka Sesi PO di Kiosk
                </Button>
              )}
              {item.status === "ACTIVE" && (
                <Button size="xs" variant="danger" className="w-full sm:w-auto" disabled={busy} onClick={() => void changeStatus(item, "reset")}>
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
