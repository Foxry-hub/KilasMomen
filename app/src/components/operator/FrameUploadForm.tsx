"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { copy } from "@/lib/copy.id";
import { Button } from "@/components/ui/Button";
import type { FrameRow, Slot } from "@/lib/operator-types";
import { suggestFramePrintProfile } from "@/features/frames/frame.config";
import { resizeSlots } from "@/features/frames/slot-editor";
import { FramePreview } from "./FramePreview";

interface Suggestion {
  dpi: number;
  paper: string;
  widthIn: number;
  heightIn: number;
  fit: "CONTAIN" | "COVER";
  effectiveDpi: number;
  upscale: boolean;
  warnings: string[];
}

interface Analysis {
  width: number;
  height: number;
  ratio: number;
  orientation: "PORTRAIT" | "LANDSCAPE" | "SQUARE";
  megapixels: number;
  slots: Slot[];
  warnings: string[];
  printSuggestion: Suggestion;
  effectiveDpi: number;
  upscale: boolean;
}

export function FrameUploadForm({
  onSaved,
  onCancel,
}: {
  onSaved: (frame: FrameRow) => void;
  onCancel: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const imageUrlRef = useRef<string | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [activeSlotIndex, setActiveSlotIndex] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [frameType, setFrameType] = useState<"STRIP" | "KORAN">("STRIP");
  const [slotCount, setSlotCount] = useState(4);
  const [isRecommended, setIsRecommended] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current);
    };
  }, []);

  const analyzeFile = async (target: File, targetSlotCount: number) => {
    const form = new FormData();
    form.append("file", target);
    form.append("slotCount", String(targetSlotCount));
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/operator/frames/analyze", { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as Analysis & { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Gagal menganalisis berkas");
      setAnalysis(data);
      const nextSlots = resizeSlots(data.slots ?? [], targetSlotCount, data.width, data.height);
      setSlots(nextSlots);
      setActiveSlotIndex(nextSlots.length ? 0 : null);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Gagal menganalisis berkas");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const pickFile = async (next: File) => {
    setError(null);
    setAnalysis(null);
    if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current);
    const url = URL.createObjectURL(next);
    imageUrlRef.current = url;
    setImageUrl(url);
    setFile(next);
    const success = await analyzeFile(next, slotCount);
    if (success && !name) setName(next.name.replace(/\.png$/i, "").slice(0, 40));
  };

  const printSuggestion = useMemo(() => {
    if (!analysis) return null;
    return suggestFramePrintProfile(analysis.width, analysis.height, frameType);
  }, [analysis, frameType]);

  const changeSlotCount = (nextCount: number) => {
    setSlotCount(nextCount);
    if (!analysis) return;
    const nextSlots = resizeSlots(slots, nextCount, analysis.width, analysis.height);
    setSlots(nextSlots);
    if (nextCount > slots.length) setActiveSlotIndex(nextSlots.length - 1);
    else if (activeSlotIndex !== null) setActiveSlotIndex(Math.min(activeSlotIndex, nextSlots.length - 1));
  };

  const addSlot = () => {
    if (!analysis) return;
    changeSlotCount(Math.min(6, slots.length + 1));
  };

  const removeLastSlot = () => {
    if (slots.length <= 2) return;
    const nextSlots = slots.slice(0, -1);
    setSlots(nextSlots);
    setSlotCount(nextSlots.length);
    if (activeSlotIndex !== null) setActiveSlotIndex(Math.min(activeSlotIndex, nextSlots.length - 1));
  };

  const save = async () => {
    if (!file || !analysis) return;
    if (!name.trim()) {
      setError("Nama frame wajib diisi");
      return;
    }
    if (slots.length !== slotCount) {
      setError("Jumlah slot berbeda dari pilihan. Jalankan deteksi ulang.");
      return;
    }
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append("file", file);
    form.append("name", name.trim());
    form.append("frameType", frameType);
    form.append("slotCount", String(slotCount));
    form.append("isRecommended", isRecommended ? "true" : "false");
    form.append("slots", JSON.stringify(slots));
    const res = await fetch("/api/operator/frames", { method: "POST", body: form });
    const data = (await res.json().catch(() => ({}))) as FrameRow & { error?: string };
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "Gagal menyimpan frame");
      return;
    }
    onSaved(data);
  };

  return (
    <div className="border-4 border-ink bg-paper p-3 shadow-brut">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-sans text-lg font-semibold uppercase tracking-wide">{copy.operator.frames.upload}</h3>
        <button onClick={onCancel} className="min-h-11 font-sans text-xs font-bold uppercase tracking-wide underline">
          {copy.common.cancel}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-sans font-semibold uppercase tracking-wide">Berkas PNG</span>
            <input
              type="file"
              accept="image/png"
              className="border-2 border-ink bg-white p-1 text-xs"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void pickFile(f);
              }}
            />
            <span className="text-ink/60">{copy.operator.frames.uploadHint}</span>
          </label>

          {file && imageUrl && analysis && (
            <>
              <FramePreview
                imageUrl={imageUrl}
                width={analysis.width}
                height={analysis.height}
                slots={slots}
                editable
                onChange={setSlots}
                activeIndex={activeSlotIndex}
                onActiveChange={setActiveSlotIndex}
              />
            </>
          )}
          {busy && !analysis && <p className="text-xs">{copy.common.loading}</p>}
        </div>

        <div className="flex flex-col gap-2 text-xs">
          {analysis && (
            <>
              <dl className="grid grid-cols-2 gap-1 border-2 border-ink bg-white p-2">
                <dt className="font-sans font-semibold uppercase tracking-wide">Dimensi</dt>
                <dd className="font-mono">
                  {analysis.width}×{analysis.height} px
                </dd>
                <dt className="font-sans font-semibold uppercase tracking-wide">Orientasi</dt>
                <dd>{analysis.orientation}</dd>
                <dt className="font-sans font-semibold uppercase tracking-wide">Megapiksel</dt>
                <dd className="font-mono">{analysis.megapixels.toFixed(1)} MP</dd>
                <dt className="font-sans font-semibold uppercase tracking-wide">Slot terdeteksi</dt>
                <dd className="font-mono">{slots.length}</dd>
                <dt className="font-sans font-semibold uppercase tracking-wide">Profil cetak</dt>
                <dd className="font-mono">
                  {printSuggestion?.paper} · {printSuggestion?.widthIn}×
                  {printSuggestion?.heightIn} in
                </dd>
                <dt className="font-sans font-semibold uppercase tracking-wide">DPI efektif</dt>
                <dd className="font-mono">{printSuggestion?.effectiveDpi}</dd>
              </dl>

              {analysis.upscale && (
                <p className="border-2 border-ink bg-brand-yellow px-2 py-1">
                  {copy.operator.frames.dpiWarn} — foto kamera akan di-upscale.
                </p>
              )}
              {analysis.warnings.map((w, i) => (
                <p key={i} className="border-2 border-ink bg-brand-red px-2 py-1 font-sans text-xs font-semibold tracking-wide text-white">
                  {w}
                </p>
              ))}
            </>
          )}

          <label className="flex flex-col gap-1">
            <span className="font-sans font-semibold uppercase tracking-wide">Nama</span>
            <input
              className="border-2 border-ink bg-white px-2 py-1.5"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-sans font-semibold uppercase tracking-wide">Tipe Frame</span>
            <select
              className="border-2 border-ink bg-white px-2 py-1.5"
              value={frameType}
              onChange={(e) => setFrameType(e.target.value as "STRIP" | "KORAN")}
            >
              <option value="STRIP">STRIP</option>
              <option value="KORAN">KORAN</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-sans font-semibold uppercase tracking-wide">Jumlah Slot</span>
            <select
              className="border-2 border-ink bg-white px-2 py-1.5"
              value={slotCount}
              disabled={busy}
              onChange={(event) => {
                const nextCount = Number(event.target.value);
                changeSlotCount(nextCount);
              }}
            >
              {[2, 3, 4, 5, 6].map((count) => (
                <option key={count} value={count}>{count}</option>
              ))}
            </select>
          </label>

          {analysis && (
            <>
              <Button
                size="xs"
                variant="secondary"
                className="min-h-11 w-full"
                disabled={busy}
                onClick={() => { if (file) void analyzeFile(file, slotCount); }}
              >
                DETEKSI ULANG SLOT
              </Button>
              <Button
                size="xs"
                variant="secondary"
                className="min-h-11 w-full"
                disabled={busy || slots.length >= 6}
                onClick={addSlot}
              >
                + TAMBAH SLOT
              </Button>
              <Button
                size="xs"
                variant="secondary"
                className="min-h-11 w-full"
                disabled={busy || slots.length <= 2}
                onClick={removeLastSlot}
              >
                HAPUS SLOT TERAKHIR
              </Button>
            </>
          )}

          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={isRecommended}
              onChange={(e) => setIsRecommended(e.target.checked)}
            />
            <span className="font-sans font-semibold uppercase tracking-wide">{copy.operator.frames.recommend}</span>
          </label>

          {error && <p className="text-brand-red">{error}</p>}

          <Button
            size="sm"
            variant="success"
            disabled={!analysis || busy}
            onClick={save}
          >
            {copy.operator.frames.save}
          </Button>
        </div>
      </div>
    </div>
  );
}
