"use client";

import { useCallback, useEffect, useState } from "react";
import { copy } from "@/lib/copy.id";
import { Button } from "@/components/ui/Button";
import type { FrameRow, Slot } from "@/lib/operator-types";
import { resizeSlots } from "@/features/frames/slot-editor";
import { FramePreview } from "./FramePreview";
import { FrameUploadForm } from "./FrameUploadForm";
import { apiJson } from "./utils";

function FrameEditRow({
  frame,
  onSaved,
  onCancel,
}: {
  frame: FrameRow;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(frame.name);
  const [frameType, setFrameType] = useState(frame.frameType);
  const [isRecommended, setIsRecommended] = useState(frame.isRecommended);
  const [slots, setSlots] = useState<Slot[]>(frame.slots);
  const [slotCount, setSlotCount] = useState(frame.slotCount);
  const [activeSlotIndex, setActiveSlotIndex] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const detectSlots = async () => {
    setDetecting(true);
    setError(null);
    try {
      const imageResponse = await fetch(frame.overlayUrl);
      if (!imageResponse.ok) throw new Error("Gagal memuat gambar frame");
      const image = await imageResponse.blob();
      const form = new FormData();
      form.append("file", new File([image], `${frame.id}.png`, { type: "image/png" }));
      form.append("slotCount", String(slotCount));

      const response = await fetch("/api/operator/frames/analyze", {
        method: "POST",
        body: form,
      });
      const data = (await response.json().catch(() => ({}))) as {
        slots?: Slot[];
        error?: string;
      };
      if (!response.ok || !Array.isArray(data.slots)) {
        throw new Error(data.error ?? "Gagal mendeteksi slot");
      }
      const nextSlots = resizeSlots(data.slots, slotCount, frame.canvasWidth, frame.canvasHeight);
      setSlots(nextSlots);
      setActiveSlotIndex(nextSlots.length ? 0 : null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Gagal mendeteksi slot");
    } finally {
      setDetecting(false);
    }
  };

  const alignSlots = () => {
    if (!slots.length) return;
    const commonWidth = Math.max(
      1,
      Math.min(frame.canvasWidth, Math.round(slots.reduce((sum, slot) => sum + slot.w, 0) / slots.length))
    );
    const centerX =
      slots.reduce((sum, slot) => sum + slot.x + slot.w / 2, 0) / slots.length;
    const x = Math.max(0, Math.min(frame.canvasWidth - commonWidth, Math.round(centerX - commonWidth / 2)));
    setSlots(slots.map((slot) => ({ ...slot, x, w: commonWidth })));
  };

  const changeSlotCount = (nextCount: number) => {
    const nextSlots = resizeSlots(slots, nextCount, frame.canvasWidth, frame.canvasHeight);
    setSlotCount(nextCount);
    setSlots(nextSlots);
    if (nextCount > slots.length) setActiveSlotIndex(nextSlots.length - 1);
    else if (activeSlotIndex !== null) setActiveSlotIndex(Math.min(activeSlotIndex, nextSlots.length - 1));
  };

  const addSlot = () => changeSlotCount(Math.min(6, slots.length + 1));

  const removeLastSlot = () => {
    if (slots.length <= 2) return;
    const nextSlots = slots.slice(0, -1);
    setSlots(nextSlots);
    setSlotCount(nextSlots.length);
    if (activeSlotIndex !== null) setActiveSlotIndex(Math.min(activeSlotIndex, nextSlots.length - 1));
  };

  const save = async () => {
    if (slots.length !== slotCount) {
      setError("Jumlah slot berubah. Jalankan deteksi ulang sebelum menyimpan.");
      return;
    }
    setBusy(true);
    setError(null);
    const { ok, data } = await apiJson(`/api/operator/frames/${frame.id}`, {
      method: "PATCH",
      body: { name, frameType, slotCount, isRecommended, slots },
    });
    setBusy(false);
    if (!ok) {
      setError((data as { error?: string }).error ?? copy.errors.generic);
      return;
    }
    onSaved();
  };

  return (
    <div className="border-2 border-ink bg-paper p-3">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <FramePreview
          imageUrl={frame.overlayUrl}
          width={frame.canvasWidth}
          height={frame.canvasHeight}
          slots={slots}
          editable
          onChange={setSlots}
          activeIndex={activeSlotIndex}
          onActiveChange={setActiveSlotIndex}
        />
        <div className="flex flex-col items-stretch gap-2 lg:items-start">
          <label className="flex min-h-11 items-center gap-2 font-sans text-sm font-semibold uppercase tracking-wide">
            Jumlah Slot
            <select
              className="border-2 border-ink bg-white px-2 py-1"
              value={slotCount}
              disabled={busy || detecting}
              onChange={(event) => changeSlotCount(Number(event.target.value))}
            >
              {[2, 3, 4, 5, 6].map((count) => (
                <option key={count} value={count}>
                  {count}
                </option>
              ))}
            </select>
          </label>
          <Button size="xs" variant="secondary" className="min-h-11 w-full lg:w-auto" disabled={detecting || busy} onClick={detectSlots}>
            DETEKSI ULANG SLOT
          </Button>
          <Button
            size="xs"
            variant="secondary"
            className="min-h-11 w-full lg:w-auto"
            disabled={busy || detecting || slots.length >= 6}
            onClick={addSlot}
          >
            + TAMBAH SLOT
          </Button>
          <Button
            size="xs"
            variant="secondary"
            className="min-h-11 w-full lg:w-auto"
            disabled={busy || detecting || slots.length <= 2}
            onClick={removeLastSlot}
          >
            HAPUS SLOT TERAKHIR
          </Button>
          <Button
            size="xs"
            variant="secondary"
            className="min-h-11 w-full lg:w-auto"
            disabled={busy || slots.length === 0}
            onClick={alignSlots}
          >
            RATAKAN LEBAR & POSISI X
          </Button>
          <Button
            size="xs"
            variant="secondary"
            className="min-h-11 w-full lg:w-auto"
            disabled={busy || slots.length === 0}
            onClick={() => setSlots(slots.map((slot) => ({ ...slot, rotation: 0 })))}
          >
            LURUSKAN SEMUA (0°)
          </Button>
          <Button size="xs" variant="success" className="min-h-11 w-full lg:w-auto" disabled={busy || detecting} onClick={save}>
            SIMPAN PERUBAHAN FRAME
          </Button>
        </div>
        <div className="flex flex-col gap-2 text-xs">
          <label className="flex flex-col gap-1">
            <span className="font-sans font-semibold uppercase tracking-wide">Nama</span>
            <input
              className="border-2 border-ink bg-white px-2 py-1.5"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-sans font-semibold uppercase tracking-wide">Tipe Frame</span>
            <select
              className="border-2 border-ink bg-white px-2 py-1.5"
              value={frameType}
              onChange={(event) => setFrameType(event.target.value as "STRIP" | "KORAN")}
            >
              <option value="STRIP">STRIP</option>
              <option value="KORAN">KORAN</option>
            </select>
          </label>
          <p className="font-sans text-xs font-semibold uppercase tracking-wide">
            Ukuran Cetak: {frameType === "KORAN" ? "A4" : "2x6"}{" "}
            {frame.canvasHeight >= frame.canvasWidth ? "Potret" : "Lansekap"}
            {frameType === "STRIP" ? " (2-up 4R)" : ""}
          </p>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={isRecommended}
              onChange={(e) => setIsRecommended(e.target.checked)}
            />
            <span className="font-sans font-semibold uppercase tracking-wide">{copy.operator.frames.recommend}</span>
          </label>
          {error && <p className="text-brand-red">{error}</p>}
          <div className="flex gap-2">
            <Button size="xs" variant="secondary" disabled={busy} onClick={onCancel}>
              {copy.common.cancel}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Manajemen frame: unggah, analisis, daftar, ubah, nonaktifkan (§6.3.1). */
export function FrameManager() {
  const [frames, setFrames] = useState<FrameRow[]>([]);
  const [showUpload, setShowUpload] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { ok, data } = await apiJson<{ frames: FrameRow[] }>("/api/operator/frames");
    if (ok) setFrames(data.frames ?? []);
  }, []);

  useEffect(() => {
    let active = true;
    apiJson<{ frames: FrameRow[] }>("/api/operator/frames")
      .then(({ ok, data }) => {
        if (active && ok) setFrames(data.frames ?? []);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        const message = reason instanceof Error ? reason.message : copy.errors.generic;
        setNotice(message);
      });
    return () => {
      active = false;
    };
  }, []);

  const patch = async (id: string, body: Record<string, unknown>) => {
    const { ok, data } = await apiJson(`/api/operator/frames/${id}`, { method: "PATCH", body });
    if (!ok) {
      setNotice((data as { error?: string }).error ?? copy.errors.generic);
      window.setTimeout(() => setNotice(null), 4000);
      return;
    }
    void load();
  };

  const remove = async (frame: FrameRow) => {
    if (!window.confirm(`Hapus frame "${frame.name}" dan file PNG-nya? Frame yang terikat PO aktif atau sesi tersimpan akan ditolak.`)) return;
    const { ok, data } = await apiJson(`/api/operator/frames/${frame.id}`, { method: "DELETE" });
    if (!ok) {
      setNotice((data as { error?: string }).error ?? copy.errors.generic);
      window.setTimeout(() => setNotice(null), 4000);
      return;
    }
    void load();
  };

  return (
    <div className="scrollbar-brut flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-sans text-xl font-semibold uppercase tracking-wide">{copy.operator.frames.title}</h2>
        <Button size="sm" variant="primary" className="min-h-11 shrink-0" onClick={() => setShowUpload((v) => !v)}>
          {showUpload ? copy.common.cancel : copy.operator.frames.upload}
        </Button>
      </div>

      {notice && (
        <p className="border-2 border-ink bg-brand-red px-3 py-1.5 font-sans text-xs font-semibold tracking-wide text-white">{notice}</p>
      )}

      {showUpload && (
        <FrameUploadForm
          onSaved={() => {
            setShowUpload(false);
            void load();
          }}
          onCancel={() => setShowUpload(false)}
        />
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {frames.map((frame) => (
          <article
            key={frame.id}
            className="flex flex-col border-2 border-ink bg-white shadow-brut-sm"
          >
            {editing === frame.id ? (
              <FrameEditRow
                frame={frame}
                onSaved={() => {
                  setEditing(null);
                  void load();
                }}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <>
                <div className="flex h-40 items-center justify-center border-b-2 border-ink bg-paper p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={frame.thumbnailUrl}
                    alt={frame.name}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="flex flex-1 flex-col gap-1 p-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans font-semibold uppercase tracking-wide">{frame.name}</span>
                    {frame.isRecommended && (
                      <span className="border-2 border-ink bg-brand-yellow px-1 text-[11px] font-sans font-semibold uppercase tracking-wide">
                        Rekomendasi
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-ink/70">
                    {frame.frameType} · {frame.formatLabel} · {frame.slotCount} slot ·{" "}
                    {frame.canvasWidth}×{frame.canvasHeight}
                  </span>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <button
                      className={[
                        "min-h-11 border-2 border-ink px-2 py-2 font-sans text-[11px] font-bold uppercase tracking-wide",
                        frame.isActive ? "bg-brand-green" : "bg-white",
                      ].join(" ")}
                      onClick={() => patch(frame.id, { isActive: !frame.isActive })}
                    >
                      {copy.operator.frames.active}
                    </button>
                    <button
                      className="min-h-11 border-2 border-ink bg-white px-2 py-2 font-sans text-[11px] font-bold uppercase tracking-wide"
                      onClick={() => patch(frame.id, { isRecommended: !frame.isRecommended })}
                    >
                      Rekomendasi
                    </button>
                    <button
                      className="min-h-11 border-2 border-ink bg-brand-cyan px-2 py-2 font-sans text-[11px] font-bold uppercase tracking-wide"
                      onClick={() => setEditing(frame.id)}
                    >
                      {copy.common.edit}
                    </button>
                    <button
                      className="min-h-11 border-2 border-ink bg-brand-red px-2 py-2 font-sans text-[11px] font-bold uppercase tracking-wide text-white"
                      onClick={() => void remove(frame)}
                    >
                      HAPUS
                    </button>
                  </div>
                </div>
              </>
            )}
          </article>
        ))}
        {frames.length === 0 && (
          <p className="col-span-full py-10 text-center font-sans text-sm font-medium text-ink/40">
            Belum ada frame. Unggah PNG transparan untuk memulai.
          </p>
        )}
      </div>
    </div>
  );
}
