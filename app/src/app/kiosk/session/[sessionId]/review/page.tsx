"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { copy } from "@/lib/copy.id";
import { SHOT_COUNT } from "@/lib/constants";
import { cacheBustedPhotoUrl } from "@/components/kiosk/api";
import { useConfig, useHeartbeat, useKioskSession } from "@/components/kiosk/hooks";
import { ConnectingOverlay, SessionEndedOverlay } from "@/components/kiosk/ScreenOverlays";

export default function ReviewPage() {
  const router = useRouter();
  const params = useParams<{ sessionId: string }>();
  const sessionId = params?.sessionId ?? "";

  const { config } = useConfig();
  const [ended, setEnded] = useState(false);
  const [retakeShot, setRetakeShot] = useState<number | null>(null);
  const busyRef = useRef(false);

  const editorPath = `/kiosk/session/${sessionId}/editor`;
  const capturePath = `/kiosk/session/${sessionId}/capture`;

  const { data, connection } = useKioskSession(sessionId, {
    onCancelled: () => setEnded(true),
  });

  useHeartbeat("REVIEW");

  const quota = config?.retakeQuota ?? 3;
  const used = data?.session?.retakeCountUsed ?? 0;
  const quotaLeft = Math.max(0, quota - used);

  useEffect(() => {
    if (!data) return;
    if (!data.session || !data.session.frameId) router.replace(`/kiosk/frame/${data.id}`);
    else if (data.session.hasFinal) router.replace(`/kiosk/session/${sessionId}/done`);
  }, [data, router, sessionId]);

  const retake = useCallback(
    (shotIndex: number) => {
      if (busyRef.current || quotaLeft <= 0) return;
      busyRef.current = true;
      setRetakeShot(shotIndex);
      router.replace(`${capturePath}?retake=${shotIndex}`);
    },
    [capturePath, quotaLeft, router]
  );

  const photos = data?.session?.photos ?? [];
  const targetShotCount = SHOT_COUNT;
  const slots = Array.from({ length: targetShotCount }, (_, i) =>
    photos.find((p) => p.shotIndex === i + 1)
  );

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b-4 border-ink bg-white p-4 lg:p-5">
        <h1 className="font-display text-2xl uppercase tracking-tight lg:text-3xl">
          {copy.kiosk.review.title}
        </h1>
        <span
          className={[
            "border-4 border-ink px-4 py-2 font-display text-sm uppercase shadow-brut-sm lg:text-base",
            quotaLeft > 0 ? "bg-brand-yellow" : "bg-brand-red text-white",
          ].join(" ")}
        >
          {!data
            ? "Memuat sesi..."
            : quotaLeft > 0
              ? copy.kiosk.review.retakeLeft(quotaLeft)
              : copy.kiosk.review.retakeEmpty}
        </span>
      </header>

      <main className="min-h-0 flex-1 overflow-hidden p-2 sm:p-3 lg:p-4">
        <div className="mx-auto grid h-full w-full max-w-5xl grid-cols-2 content-center gap-2 sm:grid-cols-3 lg:grid-cols-6 lg:gap-3">
          {slots.map((photo, idx) => (
            <div key={idx} className="flex min-h-0 flex-col border-4 border-ink bg-white p-1.5 shadow-brut sm:p-2">
              <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-ink/10">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={cacheBustedPhotoUrl(photo)}
                    alt={`Foto ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="font-display text-ink/30">#{idx + 1}</span>
                )}
                <span className="absolute left-1 top-1 border-2 border-ink bg-white px-2 font-mono text-xs">
                  #{idx + 1}
                </span>
              </div>
              <button
                type="button"
                disabled={
                  !data?.session?.photos.some((item) => item.shotIndex === idx + 1) ||
                  quotaLeft <= 0 ||
                  retakeShot !== null
                }
                onClick={() => retake(idx + 1)}
                className="mt-1 min-h-11 border-4 border-ink bg-brand-cyan py-2 font-display text-xs uppercase shadow-brut-sm transition-transform duration-100 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:disabled-stripes disabled:cursor-not-allowed sm:mt-2 sm:text-sm"
              >
                {copy.kiosk.review.retake}
              </button>
            </div>
          ))}
        </div>
      </main>

      <footer className="shrink-0 border-t-4 border-ink bg-white p-2 sm:p-3">
        <button
          type="button"
          disabled={!data || photos.length < targetShotCount || retakeShot !== null}
          onClick={() => router.push(editorPath)}
          className="mx-auto block min-h-11 w-full max-w-3xl border-4 border-ink bg-brand-green py-3 font-display text-xl uppercase shadow-brut-lg transition-transform duration-100 active:translate-x-1 active:translate-y-1 active:shadow-none disabled:disabled-stripes disabled:cursor-not-allowed sm:py-4 sm:text-2xl lg:text-3xl"
        >
          {copy.kiosk.review.continue}
        </button>
      </footer>
      <ConnectingOverlay show={connection === "offline" && !ended} />
      {ended && <SessionEndedOverlay onDone={() => router.replace("/kiosk")} />}
    </div>
  );
}
