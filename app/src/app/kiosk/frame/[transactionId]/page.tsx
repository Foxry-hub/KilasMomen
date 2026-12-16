"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { copy } from "@/lib/copy.id";
import { kioskJson } from "@/components/kiosk/api";
import { useHeartbeat, useStatusPoll } from "@/components/kiosk/hooks";
import { SessionEndedOverlay } from "@/components/kiosk/ScreenOverlays";
import { deriveScreen } from "@/components/kiosk/recovery";
import type { FrameRow } from "@/components/kiosk/types";

export default function FramePage() {
  const router = useRouter();
  const params = useParams<{ transactionId: string }>();
  const transactionId = params?.transactionId ?? "";

  const [frames, setFrames] = useState<FrameRow[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ended, setEnded] = useState(false);
  const startedRef = useRef(false);

  const goSplash = useCallback(() => router.replace("/kiosk"), [router]);

  const { data } = useStatusPoll(transactionId, { onCancelled: () => setEnded(true) });
  useHeartbeat("FRAME");

  /* Pemicu T3 saat layar dibuka (§7.4). */
  useEffect(() => {
    if (startedRef.current || !transactionId) return;
    startedRef.current = true;
    kioskJson<{ sessionId: string }>(
      `/api/kiosk/transactions/${transactionId}/start-processing`,
      { method: "POST" }
    ).then((res) => {
      if (res.ok && res.data) setSessionId(res.data.sessionId);
      else if (res.status === 409) setEnded(true);
      else router.replace(`/kiosk/payment/${transactionId}`);
    });
  }, [transactionId, router]);

  /* Katalog frame (§7.4). */
  useEffect(() => {
    if (!sessionId) return;
    kioskJson<{ frames: FrameRow[] }>(`/api/kiosk/frames?transactionId=${encodeURIComponent(transactionId)}`).then((res) => {
      if (res.ok && res.data) setFrames(res.data.frames);
    });
  }, [transactionId, sessionId]);

  /* Sudah memilih frame → lanjutkan (§7.9). */
  useEffect(() => {
    if (data?.session?.frameId) {
      router.replace(deriveScreen(data));
    }
  }, [data, router]);

  const chooseFrame = useCallback(
    async (frameId: string) => {
      if (!sessionId || busy) return;
      setBusy(true);
      const res = await kioskJson(`/api/kiosk/sessions/${sessionId}/frame`, {
        method: "PATCH",
        body: { frameId },
      });
      setBusy(false);
      if (res.ok) router.push(`/kiosk/session/${sessionId}/capture`);
      else if (res.status === 409) setEnded(true);
    },
    [sessionId, busy, router]
  );

  const singleExclusive =
    data?.orderType === "PO" &&
    data.preOrder?.frameType === "EXCLUSIVE" &&
    frames.length === 1;

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <header className="shrink-0 border-b-4 border-ink bg-white p-2 sm:p-3 lg:p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-display text-lg uppercase tracking-tight sm:text-2xl lg:text-3xl">
            {copy.kiosk.frame.title}
          </h1>
          <span className="border-2 border-ink bg-brand-yellow px-3 py-1 font-display uppercase">
            {data?.frameType === "KORAN" ? "KORAN (A4 FULL)" : "STRIP (2x6)"}
          </span>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-hidden p-2 sm:p-3 lg:p-4">
        {singleExclusive ? (
          <div className="mx-auto flex h-full max-w-3xl flex-col items-center justify-center gap-2 sm:gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={frames[0].thumbnailUrl}
              alt={frames[0].name}
              className="max-h-[calc(100dvh-180px)] max-w-full border-4 border-ink bg-white object-contain shadow-brut-lg"
            />
            <p className="font-display text-center uppercase">{frames[0].name}</p>
            <button
              type="button"
              disabled={busy || !sessionId}
              onClick={() => void chooseFrame(frames[0].id)}
              className="min-h-11 border-4 border-ink bg-brand-green px-6 py-3 font-display text-lg uppercase shadow-brut sm:text-xl"
            >
              Lanjut Foto
            </button>
          </div>
        ) : frames.length === 0 ? (
          <p className="py-16 text-center font-display text-xl uppercase text-ink/40">
            {data?.orderType === "PO"
              ? "Frame untuk paket ini belum tersedia. Hubungi operator."
              : copy.common.none}
          </p>
        ) : (
          <div className="grid h-full grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 lg:gap-4">
            {frames.map((frame) => (
              <button
                key={frame.id}
                type="button"
                disabled={busy}
                onClick={() => chooseFrame(frame.id)}
                className="flex min-h-0 flex-col border-4 border-ink bg-white p-1.5 shadow-brut-lg transition-transform duration-100 active:translate-x-1 active:translate-y-1 active:shadow-none disabled:cursor-not-allowed sm:p-2"
                style={{ aspectRatio: "4 / 3" }}
              >
                <div className="relative flex min-h-0 flex-1 items-center justify-center bg-ink/5">
                  {frame.isRecommended && (
                    <span className="absolute left-1 top-1 z-10 border-2 border-ink bg-brand-green px-2 py-0.5 font-display text-[10px] uppercase shadow-brut-sm">
                      {copy.frameCategory.REKOMENDASI}
                    </span>
                  )}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={frame.thumbnailUrl}
                    alt={frame.name}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="mt-1 shrink-0 text-left sm:mt-2">
                  <p className="truncate font-display text-xs uppercase sm:text-sm">{frame.name}</p>
                  <p className="font-mono text-[11px] uppercase text-ink/60">
                    {frame.slotCount} • {frame.formatLabel}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </main>

      {ended && <SessionEndedOverlay onDone={goSplash} />}
    </div>
  );
}
