"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { copy } from "@/lib/copy.id";
import { SHOT_COUNT } from "@/lib/constants";
import { cacheBustedPhotoUrl, kioskJson, kioskUpload } from "@/components/kiosk/api";
import { useConfig, useHeartbeat, useKioskSession } from "@/components/kiosk/hooks";
import { ConnectingOverlay, SessionEndedOverlay } from "@/components/kiosk/ScreenOverlays";
import { useCamera } from "@/components/kiosk/useCamera";
import { playCountdownBeep, playShutterSound } from "@/components/kiosk/sfx";
import type { FrameRow, KioskFrameView, KioskPhotoRef } from "@/components/kiosk/types";

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function drawObjectCover(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  mirrored: boolean
): void {
  const scale = Math.min(window.devicePixelRatio || 1, 1.5);
  const width = Math.max(1, Math.round(canvas.clientWidth * scale));
  const height = Math.max(1, Math.round(canvas.clientHeight * scale));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const context = canvas.getContext("2d");
  if (!context) return;
  const sourceAspect = video.videoWidth / video.videoHeight;
  const targetAspect = width / height;
  const sourceWidth = sourceAspect > targetAspect ? video.videoHeight * targetAspect : video.videoWidth;
  const sourceHeight = sourceAspect > targetAspect ? video.videoHeight : video.videoWidth / targetAspect;
  const sourceX = (video.videoWidth - sourceWidth) / 2;
  const sourceY = (video.videoHeight - sourceHeight) / 2;

  context.save();
  if (mirrored) {
    context.translate(width, 0);
    context.scale(-1, 1);
  }
  context.drawImage(
    video,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    0,
    0,
    width,
    height
  );
  context.restore();
}

function MiniVideoCanvas({
  slotIndex,
  registerCanvas,
}: {
  slotIndex: number;
  registerCanvas: (index: number, canvas: HTMLCanvasElement | null) => void;
}) {
  const canvasRef = useCallback(
    (canvas: HTMLCanvasElement | null) => registerCanvas(slotIndex, canvas),
    [registerCanvas, slotIndex]
  );
  return <canvas ref={canvasRef} className="h-full w-full" />;
}

function LiveFramePreview({
  frame,
  stream,
  mainVideoRef,
  message,
  shot,
  retakeShot,
  photos,
  capturedPreviews,
}: {
  frame: KioskFrameView | null;
  stream: MediaStream | null;
  mainVideoRef: { current: HTMLVideoElement | null };
  message: string | null;
  shot: number;
  retakeShot: number | null;
  photos: KioskPhotoRef[];
  capturedPreviews: Record<number, string>;
}) {
  const slotCount = frame?.slots.length ?? 0;
  const activeSlotIndex = slotCount ? ((retakeShot ?? shot) - 1) % slotCount : -1;
  const maxWidth = frame?.frameType === "STRIP" ? 145 : 190;
  const width = `min(${maxWidth}px, ${frame?.frameType === "STRIP" ? "38vw" : "42vw"})`;
  const canvasRefs = useRef(new Map<number, HTMLCanvasElement>());
  const registerCanvas = useCallback((index: number, canvas: HTMLCanvasElement | null) => {
    if (canvas) canvasRefs.current.set(index, canvas);
    else canvasRefs.current.delete(index);
  }, []);

  useEffect(() => {
    if (!stream) return;
    let animationFrame = 0;
    const draw = () => {
      const video = mainVideoRef.current;
      if (
        video?.srcObject === stream &&
        video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
        video.videoWidth > 0 &&
        video.videoHeight > 0
      ) {
        canvasRefs.current.forEach((canvas) => drawObjectCover(video, canvas, true));
      }
      animationFrame = window.requestAnimationFrame(draw);
    };
    animationFrame = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(animationFrame);
  }, [mainVideoRef, stream]);

  const photoForSlot = (slotIndex: number): string | null => {
    if (!slotCount) return null;
    const shotIndexes = new Set([
      ...photos
        .filter((photo) => (photo.shotIndex - 1) % slotCount === slotIndex)
        .map((photo) => photo.shotIndex),
      ...Object.keys(capturedPreviews)
        .map(Number)
        .filter((shotIndex) => (shotIndex - 1) % slotCount === slotIndex),
    ]);
    const latestShot = Math.max(0, ...shotIndexes);
    if (!latestShot) return null;
    if (capturedPreviews[latestShot]) return capturedPreviews[latestShot];
    const photo = photos.find((item) => item.shotIndex === latestShot);
    return photo ? cacheBustedPhotoUrl(photo) : null;
  };

  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-50 border-4 border-ink bg-white p-2 shadow-brut-lg">
      <div className="mb-1 border-2 border-ink bg-brand-green px-2 py-1 text-center font-sans text-[10px] font-bold uppercase tracking-wide">
        PRATINJAU FRAME
      </div>
      {frame && slotCount > 0 ? (
        <div
          aria-hidden="true"
          className="relative max-h-[70dvh] overflow-hidden bg-ink"
          style={{ width, aspectRatio: `${frame.canvasWidth} / ${frame.canvasHeight}` }}
        >
          {frame.slots.map((slot, index) => {
            const photo = photoForSlot(index);
            const isActive = index === activeSlotIndex;
            return (
              <div
                key={index}
                className={[
                  "absolute overflow-hidden",
                  isActive ? "border-2 border-brand-yellow" : "",
                ].join(" ")}
                style={{
                  left: `${(slot.x / frame.canvasWidth) * 100}%`,
                  top: `${(slot.y / frame.canvasHeight) * 100}%`,
                  width: `${(slot.w / frame.canvasWidth) * 100}%`,
                  height: `${(slot.h / frame.canvasHeight) * 100}%`,
                  transform: `rotate(${slot.rotation ?? 0}deg)`,
                  transformOrigin: "center",
                }}
              >
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo} alt="" className="h-full w-full object-cover" />
                ) : (
                  <MiniVideoCanvas slotIndex={index} registerCanvas={registerCanvas} />
                )}
              </div>
            );
          })}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={frame.overlayUrl}
            alt=""
            className="pointer-events-none absolute inset-0 z-10 h-full w-full object-contain"
          />
          {!stream && (
            <p className="absolute inset-x-0 bottom-0 z-20 bg-ink/80 px-1 py-0.5 text-center font-sans text-[9px] font-semibold text-white">
              MENGHUBUNGKAN KAMERA...
            </p>
          )}
        </div>
      ) : (
        <p className="flex h-20 w-40 items-center justify-center border-2 border-ink bg-paper p-2 text-center font-sans text-[10px] font-semibold">
          {message ?? "Memuat frame aktif..."}
        </p>
      )}
    </div>
  );
}

export default function CapturePage() {
  const router = useRouter();
  const params = useParams<{ sessionId: string }>();
  const searchParams = useSearchParams();
  const sessionId = params?.sessionId ?? "";
  const retakeParam = searchParams.get("retake") ?? searchParams.get("shotIndex");
  const retakeMode = retakeParam !== null;
  const requestedShot = retakeParam === null ? NaN : Number(retakeParam);
  const retakeShot =
    Number.isInteger(requestedShot) && requestedShot >= 1 && requestedShot <= SHOT_COUNT
      ? requestedShot
      : null;

  const { config } = useConfig();
  const [ended, setEnded] = useState(false);
  const [shot, setShot] = useState(1);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [flash, setFlash] = useState(false);
  const [retakeError, setRetakeError] = useState<string | null>(null);
  const [prepared, setPrepared] = useState(false);
  const [changingFrame, setChangingFrame] = useState(false);
  const [preparationError, setPreparationError] = useState<string | null>(null);
  const [fallbackFrameResult, setFallbackFrameResult] = useState<{
    transactionId: string;
    packageFrameType: "STRIP" | "KORAN" | undefined;
    frame: KioskFrameView | null;
    error: string | null;
  } | null>(null);

  const cancelledRef = useRef(false);
  const startedRef = useRef(false);
  const hasNavigatedRef = useRef(false);
  const uploadsRef = useRef<Promise<unknown>[]>([]);
  const previewUrlsRef = useRef(new Map<number, string>());
  const [capturedPreviews, setCapturedPreviews] = useState<Record<number, string>>({});

  const reviewPath = `/kiosk/session/${sessionId}/review`;
  const donePath = `/kiosk/session/${sessionId}/done`;
  const navigateToReview = useCallback(() => {
    if (hasNavigatedRef.current) return;
    hasNavigatedRef.current = true;
    router.replace(reviewPath);
  }, [reviewPath, router]);

  const { data, connection } = useKioskSession(sessionId, {
    onCancelled: () => {
      cancelledRef.current = true;
      setEnded(true);
    },
  });
  const sessionFrame = data?.session?.frame;
  const sessionFrameHasSlots = Boolean(sessionFrame?.slots?.length);
  const packageFrameType =
    data?.preOrder?.packageType === "STRIP" || data?.preOrder?.packageType === "KORAN"
      ? data.preOrder.packageType
      : data?.frameType;
  const fallbackMatchesSession =
    fallbackFrameResult?.transactionId === data?.id &&
    fallbackFrameResult?.packageFrameType === packageFrameType;
  const fallbackFrame = fallbackMatchesSession ? fallbackFrameResult?.frame ?? null : null;
  const framePreviewError = fallbackMatchesSession ? fallbackFrameResult?.error ?? null : null;
  const previewFrame = sessionFrame?.slots?.length ? sessionFrame : fallbackFrame;

  useEffect(() => {
    let active = true;
    if (!data?.id || sessionFrameHasSlots) return;
    const transactionId = data.id;
    const expectedFrameType = packageFrameType;

    void kioskJson<{ frames: FrameRow[] }>(
      `/api/kiosk/frames?transactionId=${encodeURIComponent(transactionId)}`
    ).then((result) => {
      if (!active) return;
      const frames = result.data?.frames ?? [];
      if (!result.ok || !frames.length) {
        setFallbackFrameResult({
          transactionId,
          packageFrameType: expectedFrameType,
          frame: null,
          error: result.error ?? "Frame aktif tidak tersedia.",
        });
        return;
      }

      const frame =
        frames.find((item) => item.frameType === expectedFrameType) ??
        frames.find((item) => item.isActive) ??
        frames[0];
      if (!frame.slots?.length) {
        setFallbackFrameResult({
          transactionId,
          packageFrameType: expectedFrameType,
          frame: null,
          error: "Frame aktif tidak memiliki slot pratinjau.",
        });
        return;
      }
      setFallbackFrameResult({
        transactionId,
        packageFrameType: expectedFrameType,
        frame,
        error: null,
      });
    });

    return () => {
      active = false;
    };
  }, [data?.id, data?.session?.frameId, packageFrameType, sessionFrameHasSlots]);

  const targetShotCount = SHOT_COUNT;

  const camera = useCamera({
    source: config?.camera.source,
    deviceLabel: config?.camera.deviceLabel ?? null,
    deviceId: config?.camera.deviceId ?? null,
    maxResolution: config?.camera.maxResolution,
    enabled: !ended,
  });
  const {
    active: cameraActive,
    capture,
    stream: cameraStream,
    mainVideoRef,
    devices: cameraDevices,
    error: cameraError,
    restart: restartCamera,
    selectDevice,
    selectedDeviceId,
    videoRef,
  } = camera;
  const framePreviewMessage = previewFrame
    ? cameraStream
      ? null
      : "Menghubungkan kamera..."
    : !data
      ? "Memuat data sesi..."
      : fallbackMatchesSession
        ? framePreviewError ?? "Frame aktif tidak memiliki pratinjau."
        : "Memuat frame aktif...";

  useHeartbeat("CAPTURE", {
    devices: cameraDevices,
    cameraStatus: cameraError ? "ERROR" : cameraActive ? "ACTIVE" : "IDLE",
  });

  const countdownSec = config?.countdownSec ?? 5;

  const rememberCapture = useCallback((shotIndex: number, blob: Blob) => {
    const previous = previewUrlsRef.current.get(shotIndex);
    if (previous) URL.revokeObjectURL(previous);
    const url = URL.createObjectURL(blob);
    previewUrlsRef.current.set(shotIndex, url);
    setCapturedPreviews((current) => ({ ...current, [shotIndex]: url }));
  }, []);

  useEffect(
    () => () => {
      for (const url of previewUrlsRef.current.values()) URL.revokeObjectURL(url);
    },
    []
  );

  /* Guard layar: arahkan ke layar yang benar sesuai data (§7.9). */
  useEffect(() => {
    if (!data) return;
    const s = data.session;
    if (!s || !s.frameId) {
      router.replace(`/kiosk/frame/${data.id}`);
      return;
    }
    if (s.hasFinal) {
      router.replace(donePath);
      return;
    }
    if (retakeMode) {
      if (!retakeShot || !s.photos.some((photo) => photo.shotIndex === retakeShot)) {
        navigateToReview();
      }
      return;
    }
    if (s.photoCount >= targetShotCount && !startedRef.current) navigateToReview();
  }, [data, router, donePath, retakeMode, retakeShot, navigateToReview, targetShotCount]);

  const upload = useCallback(
    (shotIndex: number, blob: Blob) => {
      const form = new FormData();
      form.append("shotIndex", String(shotIndex));
      form.append("isRetake", "false");
      form.append("file", blob, `shot-${shotIndex}.jpg`);
      return kioskUpload(`/api/kiosk/sessions/${sessionId}/photos`, form).then((res) => {
        if (res.status === 409) {
          cancelledRef.current = true;
          setEnded(true);
        }
        return res;
      });
    },
    [sessionId]
  );

  const runRetake = useCallback(
    async (shotIndex: number) => {
      setShot(shotIndex);
      for (let seconds = countdownSec; seconds >= 1; seconds--) {
        if (cancelledRef.current) return;
        setCountdown(seconds);
        playCountdownBeep(seconds === 1);
        await sleep(1000);
      }

      if (cancelledRef.current) return;
      setCountdown(0);
      const blob = await capture();
      setFlash(true);
      playShutterSound();
      setTimeout(() => setFlash(false), 200);
      if (!blob) {
        setCountdown(null);
        setRetakeError("Foto tidak berhasil diambil. Silakan coba lagi.");
        startedRef.current = false;
        return;
      }
      rememberCapture(shotIndex, blob);

      const form = new FormData();
      form.append("file", blob, `shot-${shotIndex}.jpg`);
      const result = await kioskUpload(
        `/api/kiosk/sessions/${sessionId}/photos/${shotIndex}/retake`,
        form
      );
      setCountdown(null);
      if (!result.ok) {
        if (result.status === 409 && result.conflictStatus !== "PROCESSING") {
          setEnded(true);
          return;
        }
        setRetakeError(result.error ?? "Gagal menyimpan foto ulang.");
        startedRef.current = false;
        return;
      }
      navigateToReview();
    },
    [capture, countdownSec, navigateToReview, rememberCapture, sessionId]
  );

  const runSession = useCallback(
    async (start: number, totalShots: number) => {
      for (let i = start; i <= totalShots; i++) {
        if (cancelledRef.current) return;
        setShot(i);

        for (let s = countdownSec; s >= 1; s--) {
          if (cancelledRef.current) return;
          setCountdown(s);
          playCountdownBeep(s === 1);
          await sleep(1000);
        }

        setCountdown(0);
        const blob = await capture();
        setFlash(true);
        playShutterSound();
        setTimeout(() => setFlash(false), 200);

        if (blob) {
          rememberCapture(i, blob);
          uploadsRef.current.push(upload(i, blob));
        }
        await sleep(1000);
      }

      setCountdown(null);
      if (cancelledRef.current) return;
      await Promise.allSettled(uploadsRef.current);
      if (!cancelledRef.current) navigateToReview();
    },
    [countdownSec, capture, upload, navigateToReview, rememberCapture]
  );

  /* Mulai otomatis setelah kamera aktif & sesi termuat (§7.5). */
  useEffect(() => {
    if (startedRef.current || ended) return;
    if (!data?.session || !cameraActive) return;

    if (retakeMode) {
      if (!retakeShot || retakeError) return;
      if (!data.session.photos.some((photo) => photo.shotIndex === retakeShot)) {
        navigateToReview();
        return;
      }
      startedRef.current = true;
      const timer = window.setTimeout(() => {
        void runRetake(retakeShot);
      }, 0);
      return () => window.clearTimeout(timer);
    }

    if (!prepared) return;
    const start = data.session.photoCount + 1;
    if (start > targetShotCount) {
      navigateToReview();
      return;
    }
    startedRef.current = true;
    void runSession(start, targetShotCount);
  }, [
    data,
    cameraActive,
    ended,
    retakeMode,
    retakeShot,
    retakeError,
    prepared,
    runRetake,
    runSession,
    targetShotCount,
    router,
    navigateToReview,
  ]);

  const changeFrame = async () => {
    if (!data?.session || changingFrame) return;
    setChangingFrame(true);
    setPreparationError(null);
    const result = await kioskJson(`/api/kiosk/sessions/${sessionId}/frame`, {
      method: "PATCH",
      body: { frameId: null },
    });
    setChangingFrame(false);
    if (!result.ok) {
      setPreparationError(result.error ?? "Gagal mengganti frame.");
      return;
    }
    router.replace(`/kiosk/frame/${data.id}`);
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {flash && <div className="fixed inset-0 z-[95] bg-white animate-flash" />}

      <header className="flex shrink-0 items-center justify-between border-b-4 border-ink bg-brand-cyan p-3 lg:p-4">
        <span className="font-display text-xl uppercase tracking-tight lg:text-2xl">
          {retakeMode
            ? `FOTO ULANG #${retakeShot ?? "?"}`
            : copy.kiosk.capture.shot(shot, targetShotCount)}
        </span>
        <div className="flex items-center gap-2">
          {Array.from({ length: targetShotCount }, (_, i) => {
            const isRetakeShot = retakeMode && i + 1 === retakeShot;
            const filled =
              !isRetakeShot &&
              (i + 1 <= (data?.session?.photoCount ?? 0) || i + 1 < shot);
            const current = isRetakeShot || (i + 1 === shot && countdown !== null);
            return (
              <span
                key={i}
                className={[
                  "size-4 border-2 border-ink",
                  filled ? "bg-brand-green" : current ? "bg-brand-yellow" : "bg-white",
                ].join(" ")}
              />
            );
          })}
        </div>
      </header>

      <main className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-ink">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="h-full w-full scale-x-[-1] object-contain"
        />

        {!ended && (prepared || retakeMode) && cameraActive && cameraStream && (
          <LiveFramePreview
            frame={previewFrame}
            stream={cameraStream}
            mainVideoRef={mainVideoRef}
            message={framePreviewMessage}
            shot={shot}
            retakeShot={retakeShot}
            photos={data?.session?.photos ?? []}
            capturedPreviews={capturedPreviews}
          />
        )}

        {!retakeMode && !prepared && data?.session?.frame && (
          <div className="absolute inset-0 z-30 flex items-center justify-center overflow-hidden bg-paper/95 p-2 sm:p-3 lg:p-4">
            <section className="grid max-h-full w-full max-w-5xl min-h-0 gap-2 overflow-hidden border-4 border-ink bg-white p-2 text-center shadow-brut-xl sm:gap-4 sm:p-4 lg:grid-cols-2 lg:items-center lg:p-5">
              <div className="flex min-h-0 items-center justify-center border-2 border-ink bg-paper p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={data.session.frame.overlayUrl}
                  alt={data.session.frame.name}
                  className="max-h-[min(34dvh,220px)] max-w-full object-contain sm:max-h-[min(42dvh,300px)] lg:max-h-[calc(100dvh-220px)]"
                />
              </div>
              <div className="flex min-h-0 flex-col items-center justify-center gap-2 sm:gap-3">
                <div>
                  <h1 className="font-display text-2xl uppercase sm:text-4xl lg:text-5xl">SIAP BERFOTO?</h1>
                  <p className="mt-1 font-display text-base uppercase sm:mt-3 sm:text-lg">{data.session.frame.name}</p>
                  <p className="mt-1 text-sm sm:mt-2 sm:text-base">
                    Anda akan mengisi {data.session.frame.slotCount} slot foto.
                  </p>
                  <p className="mt-1 text-xs sm:mt-3 sm:text-sm">Siapkan gayamu dan posisi di depan kamera!</p>
                  {!cameraActive && (
                    <p className="mt-3 text-sm text-brand-red">
                      {cameraError ?? "Menunggu kamera siap."}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={!cameraActive || changingFrame}
                  onClick={() => setPrepared(true)}
                  className="min-h-11 w-full border-4 border-ink bg-brand-green px-4 py-3 font-display text-xl uppercase shadow-brut-lg active:translate-x-1 active:translate-y-1 active:shadow-none disabled:cursor-not-allowed disabled:opacity-50 sm:px-8 sm:py-4 sm:text-3xl"
                >
                  MULAI FOTO
                </button>
                <button
                  type="button"
                  disabled={changingFrame}
                  onClick={() => void changeFrame()}
                  className="min-h-11 border-2 border-ink bg-white px-4 py-2 font-display text-xs uppercase"
                >
                  {changingFrame ? "MEMUAT..." : "Ganti Frame"}
                </button>
                {preparationError && <p role="alert" className="text-sm text-brand-red">{preparationError}</p>}
              </div>
            </section>
          </div>
        )}

        {retakeError && retakeMode && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-ink/70 p-6">
            <div className="w-full max-w-lg border-4 border-ink bg-white p-6 text-center shadow-brut-xl">
              <p className="mb-5 font-display text-xl uppercase text-brand-red">{retakeError}</p>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setRetakeError(null);
                    startedRef.current = false;
                  }}
                  className="border-4 border-ink bg-brand-yellow px-5 py-3 font-display uppercase shadow-brut"
                >
                  Coba Lagi
                </button>
                <button
                  type="button"
                  onClick={() => router.replace(reviewPath)}
                  className="border-4 border-ink bg-white px-5 py-3 font-display uppercase shadow-brut"
                >
                  Kembali ke Review
                </button>
              </div>
            </div>
          </div>
        )}

        {countdown !== null && countdown > 0 && (
          <div className="pointer-events-none absolute right-4 top-4 z-20 lg:right-8 lg:top-8">
            <div className="animate-pop border-4 border-ink bg-brand-yellow p-4 text-center shadow-brut-lg lg:p-5">
              <p className="mb-1 font-display text-base uppercase lg:text-lg">
                {copy.kiosk.capture.getReady}
              </p>
              <p className="font-display text-6xl leading-none lg:text-7xl">{countdown}</p>
            </div>
          </div>
        )}

        {(cameraError || !cameraActive) && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-paper/95 p-6">
            <div className="w-full max-w-xl border-4 border-ink bg-white p-6 text-center shadow-brut-xl">
              <div className="mb-4 border-4 border-ink bg-brand-red p-3 shadow-brut">
                <p className="font-display text-2xl uppercase text-white">
                  ⚠ Kamera belum terhubung
                </p>
              </div>
              <p className="mb-5 font-sans text-sm text-ink/80">{cameraError}</p>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={restartCamera}
                  className="border-4 border-ink bg-brand-yellow px-6 py-3 font-display text-lg uppercase shadow-brut active:translate-x-1 active:translate-y-1 active:shadow-none"
                >
                  Pindai Ulang Kamera
                </button>
                {cameraDevices.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      const idx = cameraDevices.findIndex(
                        (d) => d.deviceId === selectedDeviceId
                      );
                      const next = cameraDevices[(idx + 1) % cameraDevices.length];
                      selectDevice(next.deviceId);
                    }}
                    className="border-4 border-ink bg-white px-6 py-3 font-display text-lg uppercase shadow-brut active:translate-x-1 active:translate-y-1 active:shadow-none"
                  >
                    Ganti Kamera
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      <ConnectingOverlay show={connection === "offline" && !ended} />
      {ended && <SessionEndedOverlay onDone={() => router.replace("/kiosk")} />}
    </div>
  );
}
