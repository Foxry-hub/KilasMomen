"use client";

import { useEffect, useMemo, useState } from "react";
import { copy } from "@/lib/copy.id";
import { Button } from "@/components/ui/Button";
import type { RecapPayload } from "@/lib/operator-types";
import { QrModal } from "./QrModal";
import { apiJson, dayStamp, rupiah } from "./utils";

const STATUS_OPTIONS = ["", "PENDING", "PAID", "PROCESSING", "COMPLETED", "CANCELLED"];

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-2 border-ink bg-white p-3 shadow-brut-sm">
      <p className="font-sans text-[11px] font-semibold uppercase tracking-wide text-ink/60">{label}</p>
      <p className="font-mono text-lg">{value}</p>
    </div>
  );
}

function avgDuration(ms: number | null): string {
  if (!ms || ms <= 0) return "—";
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}m ${total % 60}s`;
}

/** Riwayat dan Rekap dengan filter + ekspor CSV (§6.7.2). */
export function HistoryPanel() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState("");
  const [method, setMethod] = useState("");
  const [orderType, setOrderType] = useState("");
  const [q, setQ] = useState("");
  const [payload, setPayload] = useState<RecapPayload | null>(null);
  const [loadedQuery, setLoadedQuery] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [qrSession, setQrSession] = useState<string | null>(null);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (status) params.set("status", status);
    if (method) params.set("method", method);
    if (orderType) params.set("orderType", orderType);
    if (q.trim()) params.set("q", q.trim());
    return params.toString();
  }, [from, to, status, method, orderType, q]);

  const loading = loadedQuery !== query;

  useEffect(() => {
    let active = true;
    apiJson<RecapPayload & { error?: string }>(`/api/operator/recap?${query}`)
      .then(({ ok, data }) => {
        if (!active) return;
        if (ok) {
          setPayload(data);
          setLoadError(null);
        } else {
          setLoadError(data.error ?? "Gagal memuat riwayat");
        }
        setLoadedQuery(query);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setLoadError(reason instanceof Error ? reason.message : "Gagal memuat riwayat");
        setLoadedQuery(query);
      });
    return () => {
      active = false;
    };
  }, [query]);

  const recap = payload?.recap;

  return (
    <div className="scrollbar-brut flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3">
      <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-3 xl:grid-cols-7">
        <h2 className="col-span-2 font-sans text-xl font-semibold uppercase tracking-wide sm:col-span-3 xl:col-span-1">
          {copy.operator.history.title}
        </h2>
        <label className="flex min-w-0 flex-col gap-1 text-xs">
          <span className="font-sans font-semibold uppercase tracking-wide">Dari</span>
          <input
            type="date"
            className="min-h-11 w-full border-2 border-ink bg-white px-2 py-1"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-xs">
          <span className="font-sans font-semibold uppercase tracking-wide">Sampai</span>
          <input
            type="date"
            className="min-h-11 w-full border-2 border-ink bg-white px-2 py-1"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-xs">
          <span className="font-sans font-semibold uppercase tracking-wide">Status</span>
          <select
            className="min-h-11 w-full border-2 border-ink bg-white px-2 py-1"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s || copy.common.all}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-xs">
          <span className="font-sans font-semibold uppercase tracking-wide">Metode</span>
          <select
            className="min-h-11 w-full border-2 border-ink bg-white px-2 py-1"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
          >
            <option value="">{copy.common.all}</option>
            <option value="CASH">{copy.paymentMethod.CASH}</option>
            <option value="QRIS">{copy.paymentMethod.QRIS}</option>
            <option value="WHATSAPP">WhatsApp</option>
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-xs">
          <span className="font-sans font-semibold uppercase tracking-wide">Tipe</span>
          <select
            className="min-h-11 w-full border-2 border-ink bg-white px-2 py-1"
            value={orderType}
            onChange={(e) => setOrderType(e.target.value)}
          >
            <option value="">Semua</option>
            <option value="PO">PO</option>
            <option value="OTS">OTS</option>
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-xs">
          <span className="font-sans font-semibold uppercase tracking-wide">Cari</span>
          <input
            className="min-h-11 w-full border-2 border-ink bg-white px-2 py-1"
            placeholder="Kode invoice"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <a className="col-span-2 sm:col-span-1" href={`/api/operator/recap?${query}${query ? "&" : ""}format=csv`}>
          <Button size="sm" variant="primary" className="w-full">
            {copy.operator.history.exportCsv}
          </Button>
        </a>
      </div>

      {loadError && (
        <p role="alert" className="border-2 border-ink bg-brand-red px-3 py-1.5 font-sans text-xs font-semibold text-white">
          {loadError}
        </p>
      )}

      {recap && (
        <section className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <StatCard label={copy.operator.history.income} value={rupiah(recap.income)} />
          <StatCard label={copy.operator.history.orders} value={String(recap.orders)} />
          <StatCard label={copy.operator.history.totalPrints} value={String(recap.totalPrints)} />
          <StatCard
            label={copy.operator.history.voided}
            value={`${recap.voided.count} · ${rupiah(recap.voided.amount)}`}
          />
          <StatCard
            label="Per metode"
            value={recap.byMethod.map((m) => `${m.key}: ${m.count}`).join(" · ") || "—"}
          />
          <StatCard
            label="Per paket"
            value={recap.byPackage.map((p) => `${p.key}: ${p.count}`).join(" · ") || "—"}
          />
          <StatCard
            label={copy.operator.history.cancelledBeforePaid}
            value={`${recap.cancelledBeforePaid.total} (T:${recap.cancelledBeforePaid.TIMEOUT} I:${recap.cancelledBeforePaid.KIOSK_IDLE} O:${recap.cancelledBeforePaid.OPERATOR})`}
          />
          <StatCard label="Rata-rata durasi" value={avgDuration(recap.avgSessionMs)} />
          {recap.profitEstimate !== null && (
            <StatCard label="Estimasi keuntungan" value={rupiah(recap.profitEstimate)} />
          )}
        </section>
      )}

      <section className="hidden min-h-0 flex-1 overflow-auto border-2 border-ink bg-white md:block">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 bg-brand-yellow">
            <tr className="text-left font-sans font-semibold uppercase tracking-wide">
              <th className="border-b-2 border-ink px-2 py-1">Kode</th>
              <th className="border-b-2 border-ink px-2 py-1">Tipe</th>
              <th className="border-b-2 border-ink px-2 py-1">Status</th>
              <th className="border-b-2 border-ink px-2 py-1">Paket</th>
              <th className="border-b-2 border-ink px-2 py-1">Total</th>
              <th className="border-b-2 border-ink px-2 py-1">Metode</th>
              <th className="border-b-2 border-ink px-2 py-1">Dibuat</th>
              <th className="border-b-2 border-ink px-2 py-1">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {(payload?.items ?? []).map((item) => (
              <tr key={item.id} className="odd:bg-paper">
                <td className="border-b border-ink/20 px-2 py-1 font-mono">{item.code}</td>
                <td className="border-b border-ink/20 px-2 py-1">{item.orderType}</td>
                <td className="border-b border-ink/20 px-2 py-1">
                  {copy.status[item.status as keyof typeof copy.status] ?? item.status}
                  {item.cancelReason === "OPERATOR_AFTER_PAYMENT" && ` (${copy.status.VOID})`}
                </td>
                <td className="border-b border-ink/20 px-2 py-1">
                  {item.orderType === "PO"
                    ? `${item.frameType} · ${item.packageType ?? "PO"}`
                    : `${item.frameType} · ${item.packageStripsCount} strip`}
                </td>
                <td className="border-b border-ink/20 px-2 py-1 font-mono">
                  {rupiah(item.totalAmount)}
                </td>
                <td className="border-b border-ink/20 px-2 py-1">
                  {item.paymentMethod
                    ? copy.paymentMethod[item.paymentMethod as keyof typeof copy.paymentMethod] ??
                      item.paymentMethod
                    : "—"}
                </td>
                <td className="border-b border-ink/20 px-2 py-1">{dayStamp(item.createdAt)}</td>
                <td className="border-b border-ink/20 px-2 py-1">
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
                </td>
              </tr>
            ))}
            {!loading && (payload?.items.length ?? 0) === 0 && (
              <tr>
                <td colSpan={8} className="px-2 py-10 text-center text-ink/40">
                  {copy.operator.queue.empty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
      <section className="flex flex-col gap-2 md:hidden">
        {(payload?.items ?? []).map((item) => (
          <article key={item.id} className="border-2 border-ink bg-white p-3 shadow-brut-sm">
            <header className="flex flex-wrap items-start gap-2">
              <div className="mr-auto min-w-0">
                <p className="break-all font-mono text-sm font-bold">{item.code}</p>
                <p className="font-sans text-xs font-semibold uppercase tracking-wide">
                  {item.frameType} ·{" "}
                  {item.orderType === "PO"
                    ? item.packageType ?? "PO"
                    : `${item.packageStripsCount} strip`}
                </p>
              </div>
              <span className="border-2 border-ink bg-paper px-2 py-1 font-sans text-[11px] font-semibold uppercase tracking-wide">
                {copy.status[item.status as keyof typeof copy.status] ?? item.status}
                {item.cancelReason === "OPERATOR_AFTER_PAYMENT" && ` (${copy.status.VOID})`}
              </span>
            </header>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono font-bold">{rupiah(item.totalAmount)}</span>
              <span>{item.paymentMethod
                ? copy.paymentMethod[item.paymentMethod as keyof typeof copy.paymentMethod] ??
                  item.paymentMethod
                : "—"}</span>
              <span>{dayStamp(item.createdAt)}</span>
            </div>
            {item.status === "COMPLETED" &&
              item.hasFinal &&
              item.softCopyAvailable &&
              item.sessionId && (
                <Button
                  size="xs"
                  variant="primary"
                  className="mt-2 w-full"
                  onClick={() => setQrSession(item.sessionId)}
                >
                  {copy.operator.actions.showQr}
                </Button>
              )}
          </article>
        ))}
        {!loading && (payload?.items.length ?? 0) === 0 && (
          <p className="border-2 border-ink bg-white px-2 py-10 text-center text-ink/40">
            {copy.operator.queue.empty}
          </p>
        )}
      </section>
      {qrSession && <QrModal sessionId={qrSession} onClose={() => setQrSession(null)} />}
    </div>
  );
}
