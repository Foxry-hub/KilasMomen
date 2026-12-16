"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { copy } from "@/lib/copy.id";
import { COLOR_FILTERS, SHOT_COUNT, type ColorFilter } from "@/lib/constants";
import {
  composeFrame,
  defaultAssignments,
  filterCss,
  loadImage,
  type DrawableImage,
} from "@/features/canvas/composeFrame";
import { cacheBustedPhotoUrl, kioskJson, kioskUpload } from "@/components/kiosk/api";
import { useHeartbeat, useKioskSession } from "@/components/kiosk/hooks";
import { ConnectingOverlay, SessionEndedOverlay } from "@/components/kiosk/ScreenOverlays";

/** slotIndex → shotIndex. */
type AssignmentMap = Record<number, number>;

function toArray(map: AssignmentMap) {
  return Object.entries(map).map(([slotIndex, shotIndex]) => ({
    slotIndex: Number(slotIndex),
    shotIndex,
  }));
}

export default function EditorPage() {
  const router = useRouter();
  const params = useParams<{ sessionId: string }>();
  const sessionId = params?.sessionId ?? "";

  const [ended, setEnded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [assignments, setAssignments] = useState<AssignmentMap>({});
  const [filter, setFilter] = useState<ColorFilter>("ORIGINAL");
  const [selectedShot, setSelectedShot] = useState<number | null>(null);
  const [imagesReady, setImagesReady] = useState(false);

  const imagesRef = useRef<Record<number, DrawableImage>>({});
  const overlayRef = useRef<DrawableImage | null>(null);
  const initializedRef = useRef(false);

  const donePath = `/kiosk/session/${sessionId}/done`;

  const { data, connection } = useKioskSession(sessionId, {
    onCancelled: () => setEnded(true),
  });
  useHeartbeat("EDITOR");

  const session = data?.session ?? null;
  const frame = session?.frame ?? null;
  const targetShotCount = SHOT_COUNT;
  const photos = session?.photos ?? [];
  const photoSignature = photos.map((p) => `${p.url}|${p.capturedAt}`).join("|");

  /* Guard layar: arahkan ke layar yang benar sesuai data (§7.9). */
  useEffect(() => {
    if (!data || !session) return;
    if (!session.frameId) {
      router.replace(`/kiosk/frame/${data.id}`);
      return;
    }
    if (session.hasFinal) {
      router.replace(donePath);
      return;
    }
    if (session.photoCount < targetShotCount) {
      router.replace(`/kiosk/session/${sessionId}/capture`);
    }
  }, [data, session, router, sessionId, donePath, targetShotCount]);

  /* Pulihkan penempatan + filter tersimpan, atau pakai default slot i ← foto i+1 (§7.7). */
  useEffect(() => {
    if (!session || initializedRef.current) return;
    initializedRef.current = true;
    setFilter((session.filterChosen as ColorFilter) ?? "ORIGINAL");
    if (session.slotAssignments?.length) {
      const map: AssignmentMap = {};
      for (const a of session.slotAssignments) map[a.slotIndex] = a.shotIndex;
      setAssignments(map);
    } else if (frame) {
      setAssignments(defaultAssignments(frame.slotCount));
    }
  }, [session, frame]);

  /* Muat foto + overlay ke memori untuk pratinjau & render akhir. */
  useEffect(() => {
    if (!frame || photos.length === 0) return;
    let cancelled = false;
    const targetFrame = frame;
    (async () => {
      const next: Record<number, DrawableImage> = {};
      await Promise.all(
        photos.map(async (p) => {
          try {
            next[p.shotIndex] = await loadImage(cacheBustedPhotoUrl(p));
          } catch {
            /* lewati foto yang gagal dimuat */
          }
        })
      );
      let overlay: DrawableImage | null = null;
      try {
        overlay = await loadImage(targetFrame.overlayUrl);
      } catch {
        /* overlay opsional */
      }
      if (cancelled) return;
      imagesRef.current = next;
      overlayRef.current = overlay;
      setImagesReady(true);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame?.id, frame?.overlayUrl, photoSignature]);

  /* Autosave penempatan + filter (§7.7). */
  useEffect(() => {
    if (!initializedRef.current || !sessionId) return;
    const timer = setTimeout(() => {
      kioskJson(`/api/kiosk/sessions/${sessionId}/layout`, {
        method: "PUT",
        body: { slotAssignments: toArray(assignments), filterChosen: filter },
      });
    }, 700);
    return () => clearTimeout(timer);
  }, [assignments, filter, sessionId]);

  const photoByShot = useMemo(() => {
    const map: Record<number, string> = {};
    for (const p of photos) map[p.shotIndex] = cacheBustedPhotoUrl(p);
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoSignature]);

  /* Posisi slot dalam persen agar pratinjau tetap proporsional di semua layar. */
  const previewSlots = useMemo(() => {
    if (!frame) return [];
    const cw = frame.canvasWidth || 1;
    const ch = frame.canvasHeight || 1;
    return frame.slots.map((s) => ({
      left: (s.x / cw) * 100,
      top: (s.y / ch) * 100,
      width: (s.w / cw) * 100,
      height: (s.h / ch) * 100,
      rotation: s.rotation ?? 0,
    }));
  }, [frame]);

  /* Ketuk slot: tanpa pilihan → pilih foto di slot; dengan pilihan → tempatkan/tukar. */
  const tapSlot = useCallback(
    (slotIndex: number) => {
      if (selectedShot == null) {
        const current = assignments[slotIndex];
        if (current != null) setSelectedShot(current);
        return;
      }
      const next = { ...assignments };
      const fromKey = Object.keys(next).find((k) => next[Number(k)] === selectedShot);
      if (fromKey !== undefined) {
        const from = Number(fromKey);
        if (from !== slotIndex) {
          const displaced = assignments[slotIndex];
          if (displaced != null) next[from] = displaced;
          else delete next[from];
        }
      }
      next[slotIndex] = selectedShot;
      setAssignments(next);
      setSelectedShot(null);
    },
    [assignments, selectedShot]
  );

  const togglePhoto = useCallback((shotIndex: number) => {
    setSelectedShot((prev) => (prev === shotIndex ? null : shotIndex));
  }, []);

  /* Render di dimensi asli frame lalu unggah `final.jpg` (§7.8). */
  const finish = useCallback(async () => {
    if (!frame || busy || !imagesReady) return;
    setBusy(true);
    setNotice(null);
    try {
      const canvas = document.createElement("canvas");
      composeFrame(canvas, {
        width: frame.canvasWidth,
        height: frame.canvasHeight,
        slots: frame.slots,
        assignments,
        images: imagesRef.current,
        overlay: overlayRef.current,
        filter,
      });
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/jpeg", 0.92)
      );
      if (!blob) {
        setNotice(copy.errors.generic);
        setBusy(false);
        return;
      }

      const form = new FormData();
      form.append("file", blob, "final.jpg");
      form.append("filterChosen", filter);
      form.append("slotAssignments", JSON.stringify(toArray(assignments)));
      const res = await kioskUpload(`/api/kiosk/sessions/${sessionId}/finalize`, form);
      if (res.ok) {
        router.replace(donePath);
      } else if (res.status === 409) {
        setEnded(true);
      } else {
        setNotice(res.error ?? copy.errors.generic);
        setBusy(false);
      }
    } catch {
      setNotice(copy.errors.generic);
      setBusy(false);
    }
  }, [frame, busy, imagesReady, assignments, filter, sessionId, router, donePath]);

  const previewWidthRatio =
    ((frame?.canvasWidth ?? 4) / (frame?.canvasHeight ?? 3)) * 100;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b-4 border-ink bg-brand-yellow p-2 sm:p-3 lg:p-4">
        <h1 className="font-display text-lg uppercase tracking-tight sm:text-2xl lg:text-3xl">
          {copy.kiosk.editor.title}
        </h1>
        <p className="font-sans text-xs text-ink/80 sm:text-sm">{copy.kiosk.editor.chooseSlot}</p>
      </header>

      <main className="scrollbar-hidden min-h-0 flex-1 overflow-y-auto lg:overflow-hidden">
        <div className="mx-auto grid min-h-full w-full max-w-6xl grid-cols-1 items-stretch gap-4 px-3 py-3 lg:h-full lg:min-h-0 lg:grid-cols-12 lg:items-center lg:gap-6 lg:px-6 lg:py-4">
          {/* Pratinjau frame (kiri) */}
          <section
            className="[container-type:size] flex min-h-[40dvh] flex-col items-center justify-center overflow-hidden border-4 border-ink bg-white p-4 shadow-[6px_6px_0px_#000] lg:col-span-5 lg:h-full lg:max-h-[calc(100dvh-160px)] lg:min-h-0"
          >
            <div
              className="relative max-h-full max-w-full outline outline-4 outline-ink bg-white shadow-brut-lg"
              style={{
                aspectRatio: `${frame?.canvasWidth ?? 4} / ${frame?.canvasHeight ?? 3}`,
                width: `min(100cqw, ${previewWidthRatio}cqh)`,
              }}
            >
              {previewSlots.map((rect, i) => {
                const shot = assignments[i];
                const src = shot != null ? photoByShot[shot] : undefined;
                const isActive = shot != null && shot === selectedShot;
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => tapSlot(i)}
                    className={[
                      "absolute z-10 overflow-hidden",
                      isActive ? "z-20 outline outline-4 outline-brand-pink" : "",
                    ].join(" ")}
                    style={{
                      left: `${rect.left}%`,
                      top: `${rect.top}%`,
                      width: `${rect.width}%`,
                      height: `${rect.height}%`,
                      transform: `rotate(${rect.rotation}deg)`,
                      transformOrigin: "center center",
                    }}
                  >
                    {src ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={src}
                        alt={`Slot ${i + 1}`}
                        className="h-full w-full object-cover"
                        style={{ filter: filterCss(filter) }}
                      />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center bg-ink/10 font-display text-3xl text-ink/40">
                        +
                      </span>
                    )}
                  </button>
                );
              })}

              {frame?.overlayUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={frame.overlayUrl}
                  alt=""
                  className="pointer-events-none absolute inset-0 z-30 h-full w-full"
                />
              )}
            </div>
          </section>

          {/* Grid 6 foto + filter (kanan) */}
          <section className="flex min-h-0 flex-col justify-center gap-4 lg:col-span-7 lg:h-full lg:overflow-hidden">
            <div className="flex shrink-0 flex-col justify-center border-4 border-ink bg-white p-4 shadow-[6px_6px_0px_#000]">
              <h2 className="mb-1 font-display text-sm uppercase">
                1. PILIH {frame?.slotCount ?? "…"} FOTO TERBAIK
              </h2>
              <p className="mb-2 text-xs text-ink/70">
                {selectedShot == null
                  ? "Pilih foto, lalu sentuh slot frame yang ingin diisi."
                  : `Foto #${selectedShot} aktif. Sentuh slot frame untuk memasangnya.`}
              </p>
              <div className="my-auto mx-auto grid w-full max-w-lg grid-cols-3 grid-rows-2 gap-3">
                {Array.from({ length: targetShotCount }, (_, i) => {
                  const n = i + 1;
                  const src = photoByShot[n];
                  const isSelected = selectedShot === n;
                  const assignedSlot = Object.entries(assignments).find(
                    ([, shotIndex]) => shotIndex === n
                  )?.[0];
                  return (
                    <button
                      key={n}
                      type="button"
                      onClick={() => togglePhoto(n)}
                      className={[
                        "relative aspect-[4/3] w-full min-h-0 overflow-hidden border-4 border-ink shadow-brut-sm transition-transform duration-100 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none",
                        isSelected ? "bg-brand-yellow outline outline-4 outline-brand-pink" : "bg-white",
                      ].join(" ")}
                    >
                      {src ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={src}
                          alt={`Foto ${n}`}
                          className="h-full w-full object-cover"
                          style={{ filter: filterCss(filter) }}
                        />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center font-display text-ink/30">
                          #{n}
                        </span>
                      )}
                      <span className="absolute left-1 top-1 border-2 border-ink bg-white px-1.5 font-mono text-xs font-bold">
                        #{n}
                      </span>
                      {assignedSlot !== undefined && (
                        <span className="absolute right-1 top-1 border-2 border-ink bg-brand-green px-1.5 font-sans text-[11px] font-bold uppercase tracking-wide">
                          SLOT {Number(assignedSlot) + 1}
                        </span>
                      )}
                      {isSelected && (
                        <span className="absolute bottom-1 right-1 border-2 border-ink bg-brand-yellow px-1.5 font-sans text-[11px] font-bold uppercase tracking-wide">
                          DIPILIH
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="shrink-0 border-4 border-ink bg-white p-4 shadow-[6px_6px_0px_#000]">
              <h2 className="mb-2 font-display text-sm uppercase">
                2. PILIH FILTER WARNA
              </h2>
              <div className="grid grid-cols-4 gap-2.5">
                {COLOR_FILTERS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    className={[
                      "min-h-11 w-full border-4 border-ink py-2 font-sans text-xs font-bold uppercase tracking-wide shadow-brut-sm transition-transform duration-100 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none",
                      filter === f ? "bg-brand-cyan" : "bg-white",
                    ].join(" ")}
                  >
                    {copy.filter[f]}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer className="shrink-0 border-t-4 border-ink bg-[#FAF6E9] px-3 py-2 lg:px-6 lg:py-3">
        {notice && (
          <p className="mb-2 text-center font-display text-sm uppercase text-brand-red">
            {notice}
          </p>
        )}
        <div className="mx-auto w-full max-w-6xl">
          <button
            type="button"
            disabled={busy || !imagesReady}
            onClick={finish}
            className="block min-h-11 w-full border-4 border-ink bg-brand-green py-2 font-display text-lg uppercase shadow-brut-lg transition-transform duration-100 active:translate-x-1 active:translate-y-1 active:shadow-none disabled:disabled-stripes disabled:cursor-not-allowed sm:py-3 sm:text-2xl lg:text-3xl"
          >
            {busy ? copy.common.loading : copy.kiosk.editor.finish}
          </button>
        </div>
      </footer>

      <ConnectingOverlay show={connection === "offline" && !ended} />
      {ended && <SessionEndedOverlay onDone={() => router.replace("/kiosk")} />}
    </div>
  );
}
