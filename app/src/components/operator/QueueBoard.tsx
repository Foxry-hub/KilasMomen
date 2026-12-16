"use client";

import { useCallback, useEffect, useState } from "react";
import { copy } from "@/lib/copy.id";
import { SHOT_COUNT } from "@/lib/constants";
import { Button } from "@/components/ui/Button";
import type { QueueItem, QueuePayload } from "@/lib/operator-types";
import {
  buildPrintHtml,
  defaultPrintSheets,
  printPageRule,
} from "@/features/print/printProfile";
import { QrModal } from "./QrModal";
import { apiJson, dayStamp, mmss, rupiah } from "./utils";

interface Props {
  queue: QueuePayload | null;
  reload: () => void;
  connection: "connecting" | "live" | "polling";
}

const STATUS_CLASS: Record<string, string> = {
  PENDING: "bg-brand-yellow",
  PAID: "bg-brand-cyan",
  PROCESSING: "bg-brand-violet",
  COMPLETED: "bg-brand-green",
  CANCELLED: "bg-brand-red text-white",
};

const STAGE_TEXT: Record<string, string> = {
  FRAME: copy.processingStage.FRAME,
  REVIEW: copy.processingStage.REVIEW,
  READY: copy.processingStage.READY,
};

function StageLabel({ item }: { item: QueueItem }) {
  if (item.status !== "PROCESSING" || !item.stage) return null;
  if (item.stage === "PHOTO") {
    return <span>{copy.processingStage.PHOTO(item.photoCount, SHOT_COUNT)}</span>;
  }
  return <span>Tahap: {STAGE_TEXT[item.stage] ?? item.stage}</span>;
}

function displayPackageName(name: string | null): string {
  return (
    name?.replace(/^(STRIP|KORAN)\s+/i, "").split(/\s+[—–]\s+/)[0].trim() ||
    "Paket tidak dikenali"
  );
}

async function waitForPrintImages(doc: Document): Promise<void> {
  let timeout: number | undefined;
  try {
    await Promise.race([
      Promise.all(
        Array.from(doc.images).map(async (image) => {
          if (!image.complete) {
            await new Promise<void>((resolve, reject) => {
              image.addEventListener("load", () => resolve(), { once: true });
              image.addEventListener(
                "error",
                () => reject(new Error("Gagal memuat gambar cetak")),
                { once: true }
              );
            });
          }
          if (!image.naturalWidth) throw new Error("Gambar cetak kosong");
          await image.decode();
        })
      ),
      new Promise<never>((_, reject) => {
        timeout = window.setTimeout(
          () => reject(new Error("Gambar cetak belum selesai dimuat")),
          5000
        );
      }),
    ]);
  } finally {
    if (timeout !== undefined) window.clearTimeout(timeout);
  }
}

export function QueueBoard({ queue, reload, connection }: Props) {
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [qrSession, setQrSession] = useState<string | null>(null);
  const [showRecent, setShowRecent] = useState(false);
  const [printSheetsByItem, setPrintSheetsByItem] = useState<Record<string, number>>({});

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const flash = useCallback((message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(null), 4000);
  }, []);

  const run = useCallback(
    async (key: string, fn: () => Promise<void>) => {
      setBusy(key);
      try {
        await fn();
        reload();
      } finally {
        setBusy(null);
      }
    },
    [reload]
  );

  const confirmPayment = (item: QueueItem, method: "CASH" | "QRIS") =>
    run(`${item.id}:${method}`, async () => {
      const { ok, data } = await apiJson(`/api/operator/transactions/${item.id}/confirm`, {
        method: "POST",
        body: { paymentMethod: method },
      });
      if (!ok) flash((data as { error?: string }).error ?? copy.errors.generic);
    });

  const cancelPending = (item: QueueItem) =>
    run(`${item.id}:cancel`, async () => {
      const { ok, data } = await apiJson(`/api/operator/transactions/${item.id}/cancel`, {
        method: "POST",
        body: {},
      });
      if (!ok) flash((data as { error?: string }).error ?? copy.errors.generic);
    });

  const cancelVoid = (item: QueueItem) => {
    if (!window.confirm(copy.operator.actions.cancelVoidDialog)) return;
    void run(`${item.id}:void`, async () => {
      const { ok, data } = await apiJson(`/api/operator/transactions/${item.id}/cancel`, {
        method: "POST",
        body: { afterPayment: true },
      });
      if (!ok) flash((data as { error?: string }).error ?? copy.errors.generic);
    });
  };

  const complete = (item: QueueItem) =>
    run(`${item.id}:done`, async () => {
      const { ok, data } = await apiJson(`/api/operator/transactions/${item.id}/complete`, {
        method: "POST",
        body: {},
      });
      if (!ok) flash((data as { error?: string }).error ?? copy.errors.generic);
    });

  const printLocal = (item: QueueItem, sheets: number) =>
    run(`${item.id}:print`, async () => {
      if (!item.sessionId || !item.frameType) {
        flash("Frame sesi tidak ditemukan");
        return;
      }
      const frameType = item.frameType;
      const src = `${window.location.origin}/api/operator/sessions/${item.sessionId}/final`;
      const html = buildPrintHtml(src, frameType, sheets);
      const iframe = document.createElement("iframe");
      iframe.style.position = "fixed";
      iframe.style.right = "0";
      iframe.style.bottom = "0";
      iframe.style.width = "0";
      iframe.style.height = "0";
      iframe.style.border = "0";
      document.body.appendChild(iframe);
      const printWindow = iframe.contentWindow;
      const doc = printWindow?.document;
      if (!printWindow || !doc) {
        iframe.remove();
        flash("Gagal menyiapkan halaman cetak");
        return;
      }

      const parentPageRule: { current: HTMLStyleElement | null } = { current: null };
      try {
        await new Promise<void>((resolve, reject) => {
          iframe.onload = () => {
            const loadedWindow = iframe.contentWindow;
            if (!loadedWindow) {
              reject(new Error("Gagal menyiapkan halaman cetak"));
              return;
            }
            void waitForPrintImages(loadedWindow.document)
              .then(async () => {
                await new Promise((resolve) => window.setTimeout(resolve, 100));
                const pageRule =
                  document.querySelector<HTMLStyleElement>("#happyclick-print-page-rule") ??
                  document.createElement("style");
                parentPageRule.current = pageRule;
                pageRule.id = "happyclick-print-page-rule";
                pageRule.textContent = printPageRule(frameType);
                document.head.appendChild(pageRule);
                loadedWindow.addEventListener(
                  "afterprint",
                  () => {
                    pageRule.remove();
                    iframe.remove();
                  },
                  { once: true }
                );
                loadedWindow.focus();
                loadedWindow.print();
                window.setTimeout(() => iframe.remove(), 60_000);
                resolve();
              })
              .catch(reject);
          };
          iframe.onerror = () => reject(new Error("Gagal memuat halaman cetak"));
          doc.open();
          doc.write(html);
          doc.close();
        });
      } catch (error) {
        parentPageRule.current?.remove();
        iframe.remove();
        flash(error instanceof Error ? error.message : "Gagal memuat gambar hasil cetak");
        return;
      }

      const { ok, data } = await apiJson(`/api/operator/sessions/${item.sessionId}/output-log`, {
        method: "POST",
        body: { type: "PRINT", copies: sheets },
      });
      if (!ok) flash((data as { error?: string }).error ?? "Cetak dimulai, tetapi log gagal disimpan");
    });

  const sendFotocopy = (item: QueueItem) => {
    // Tab dibuka sinkron di dalam klik agar tidak diblokir popup (§6.4).
    const tab = window.open("", "_blank");
    void run(`${item.id}:fotocopy`, async () => {
      const { ok, data } = await apiJson<{ waUrl: string | null; numberMissing: boolean }>(
        `/api/operator/sessions/${item.sessionId}/export-fotocopy`,
        { method: "POST", body: {} }
      );
      if (!ok) {
        tab?.close();
        flash((data as { error?: string }).error ?? copy.errors.generic);
        return;
      }
      if (data.numberMissing || !data.waUrl) {
        tab?.close();
        flash("Nomor WhatsApp tukang fotokopi belum diisi. Buka Pengaturan → Fotokopi.");
        return;
      }
      if (tab) tab.location.href = data.waUrl;
      else window.open(data.waUrl, "_blank");
    });
  };

  const active = queue?.active ?? [];
  const recent = queue?.recent ?? [];

  return (
    <section className="flex h-full min-h-0 flex-col border-4 border-ink bg-white shadow-brut">
      <header className="flex items-center justify-between gap-2 border-b-4 border-ink bg-brand-yellow px-3 py-2">
        <h2 className="font-display text-lg uppercase">{copy.operator.queue.title}</h2>
        <span className="font-mono text-xs">
          {connection === "live" ? "● LIVE" : copy.common.connecting}
        </span>
      </header>

      {notice && (
        <p className="border-b-2 border-ink bg-brand-red px-3 py-1.5 font-sans text-xs font-semibold tracking-wide text-white">{notice}</p>
      )}

      <div className="scrollbar-brut min-h-0 flex-1 overflow-y-auto p-3">
        {active.length === 0 && (
          <p className="py-10 text-center font-sans text-sm font-medium text-ink/40">
            {copy.operator.queue.empty}
          </p>
        )}

        <ul className="flex flex-col gap-3">
          {active.map((item) => {
            const noPackage = item.totalAmount <= 0;
            const sheets =
              printSheetsByItem[item.id] ?? defaultPrintSheets(item.packageName, item.frameType);
            const remaining =
              item.status === "PENDING"
                ? item.expiresAt
                  ? new Date(item.expiresAt).getTime() - now
                  : item.remainingMs
                : null;
            const isReady = item.stage === "READY";
            return (
              <li
                key={item.id}
                className="border-2 border-ink bg-paper p-3 shadow-brut-sm"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold">{item.code}</span>
                  <span
                    className={[
                      "border-2 border-ink px-1.5 text-[11px] font-sans font-semibold uppercase tracking-wide",
                      STATUS_CLASS[item.status] ?? "bg-white",
                    ].join(" ")}
                  >
                    {copy.status[item.status as keyof typeof copy.status] ?? item.status}
                  </span>
                  {item.stale && (
                    <span className="border-2 border-ink bg-ink px-1.5 text-[11px] font-sans font-bold uppercase tracking-wide text-white">
                      {copy.status.STALE}
                    </span>
                  )}
                  {item.cancelReason === "OPERATOR_AFTER_PAYMENT" && (
                    <span className="border-2 border-ink bg-brand-red px-1.5 text-[11px] font-sans font-bold uppercase tracking-wide text-white">
                      {copy.status.VOID}
                    </span>
                  )}
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  {noPackage ? (
                    <span className="font-sans font-medium text-ink/60">{copy.operator.queue.noPackage}</span>
                  ) : (
                    <>
                      <span>
                        {item.frameType ?? item.frame?.frameType ?? "STRIP"} ·{" "}
                        {displayPackageName(item.packageName)} · {rupiah(item.totalPrice)}
                      </span>
                      <span className="text-ink/60">{dayStamp(item.createdAt)}</span>
                      {remaining !== null && (
                        <span className="font-mono">sisa {mmss(remaining)}</span>
                      )}
                    </>
                  )}
                </div>

                {item.status === "PAID" && (
                  <p className="mt-1 text-xs italic text-ink/70">
                    Menunggu kios membuka Frame...
                  </p>
                )}
                {item.status === "PROCESSING" && (
                  <p className="mt-1 text-xs">
                    <StageLabel item={item} />
                  </p>
                )}

                <div className="mt-2 flex flex-wrap gap-2">
                  {item.status === "PENDING" && (
                    <>
                      <Button
                        size="xs"
                        variant="success"
                        disabled={noPackage || busy !== null}
                        onClick={() => confirmPayment(item, "CASH")}
                      >
                        {copy.operator.actions.confirmCash}
                      </Button>
                      <Button
                        size="xs"
                        variant="primary"
                        disabled={noPackage || busy !== null}
                        onClick={() => confirmPayment(item, "QRIS")}
                      >
                        {copy.operator.actions.confirmQris}
                      </Button>
                      <Button
                        size="xs"
                        variant="secondary"
                        disabled={busy !== null}
                        onClick={() => cancelPending(item)}
                      >
                        {copy.operator.actions.cancel}
                      </Button>
                    </>
                  )}

                  {item.status === "PROCESSING" && (
                    <>
                      <Button
                        size="xs"
                        variant="primary"
                        disabled={!isReady || !item.hasFinal}
                        onClick={() => setQrSession(item.sessionId)}
                      >
                        {copy.operator.actions.showQr}
                      </Button>
                      <div className="flex items-center gap-1">
                        <Button
                          size="xs"
                          variant="secondary"
                          aria-label="Kurangi lembar cetak"
                          disabled={sheets <= 1 || busy !== null}
                          onClick={() =>
                            setPrintSheetsByItem((current) => ({
                              ...current,
                              [item.id]: sheets - 1,
                            }))
                          }
                        >
                          -
                        </Button>
                        <span className="min-w-[4.5rem] text-center text-xs">{sheets} Lembar</span>
                        <Button
                          size="xs"
                          variant="secondary"
                          aria-label="Tambah lembar cetak"
                          disabled={busy !== null}
                          onClick={() =>
                            setPrintSheetsByItem((current) => ({
                              ...current,
                              [item.id]: sheets + 1,
                            }))
                          }
                        >
                          +
                        </Button>
                        <Button
                          size="xs"
                          variant="secondary"
                          disabled={!isReady || !item.hasFinal || busy !== null}
                          onClick={() => printLocal(item, sheets)}
                        >
                          {copy.operator.actions.printLocal}
                        </Button>
                      </div>
                      <Button
                        size="xs"
                        variant="secondary"
                        disabled={!isReady || !item.hasFinal || busy !== null}
                        onClick={() => sendFotocopy(item)}
                      >
                        {copy.operator.actions.sendFotocopy}
                      </Button>
                      <Button
                        size="xs"
                        variant="success"
                        disabled={busy !== null}
                        onClick={() => complete(item)}
                      >
                        {copy.operator.actions.markDone}
                      </Button>
                    </>
                  )}

                  {(item.status === "PAID" || item.status === "PROCESSING") && (
                    <Button
                      size="xs"
                      variant="danger"
                      disabled={busy !== null}
                      onClick={() => cancelVoid(item)}
                    >
                      {copy.operator.actions.cancelVoid}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        <div className="mt-4 border-t-2 border-ink pt-2">
          <button
            className="min-h-11 font-sans text-xs font-bold uppercase tracking-wide"
            onClick={() => setShowRecent((v) => !v)}
          >
            Riwayat: SELESAI {queue?.counts.completed ?? 0} · DIBATALKAN{" "}
            {queue?.counts.cancelled ?? 0} {showRecent ? "▲" : "▼"}
          </button>
          {showRecent && (
            <ul className="mt-2 flex flex-col gap-1.5">
              {recent.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between border-2 border-ink/20 bg-white px-2 py-1 text-xs"
                >
                  <span className="font-mono">{item.code}</span>
                  <span className="flex items-center gap-2">
                    {item.cancelReason === "OPERATOR_AFTER_PAYMENT" && (
                      <span className="font-sans text-[11px] font-semibold uppercase tracking-wide text-brand-red">
                        {copy.status.VOID}
                      </span>
                    )}
                    {item.status === "COMPLETED" &&
                      item.hasFinal &&
                      item.softCopyAvailable &&
                      item.sessionId && (
                        <Button
                          size="xs"
                          variant="primary"
                          onClick={() => setQrSession(item.sessionId)}
                        >
                          {copy.operator.actions.showQr}
                        </Button>
                      )}
                    <span className="text-ink/60">{dayStamp(item.createdAt)}</span>
                    <span
                      className={[
                        "border-2 border-ink px-1 text-[11px] font-sans font-semibold uppercase tracking-wide",
                        STATUS_CLASS[item.status] ?? "bg-white",
                      ].join(" ")}
                    >
                      {copy.status[item.status as keyof typeof copy.status] ?? item.status}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {qrSession && <QrModal sessionId={qrSession} onClose={() => setQrSession(null)} />}
    </section>
  );
}
