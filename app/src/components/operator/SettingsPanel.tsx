"use client";

import { useEffect, useState } from "react";
import { copy } from "@/lib/copy.id";
import { Button } from "@/components/ui/Button";
import { PAPER_PRESETS } from "@/features/frames/frame.config";
import type { PackagePriceRow, PackageFrameType } from "@/lib/package-prices";
import { apiJson } from "./utils";

type EditablePackagePrice = Omit<PackagePriceRow, "id"> & { id?: string };

function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs">
      <span className="font-sans font-semibold uppercase tracking-wide">{label}</span>
      {children}
      {hint && <span className="text-ink/50">{hint}</span>}
    </label>
  );
}

const inputClass = "min-h-11 w-full border-2 border-ink bg-white px-2 py-1.5";

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-2 border-ink bg-white shadow-brut-sm">
      <header className="border-b-2 border-ink bg-brand-cyan px-3 py-1.5">
        <h3 className="font-display text-sm uppercase">{title}</h3>
      </header>
      <div className="flex flex-col gap-3 p-3">{children}</div>
    </section>
  );
}

const PAPERS = Object.keys(PAPER_PRESETS);

/** Menu Setting Operator (§6.5). */
export function SettingsPanel() {
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [packagePrices, setPackagePrices] = useState<EditablePackagePrice[]>([]);
  const [pin, setPin] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const { ok, data } = await apiJson<{
      settings: Record<string, string>;
      packagePrices: PackagePriceRow[];
    }>(
      "/api/operator/settings"
    );
    if (!ok) return;
    setSettings(data.settings ?? {});
    setPackagePrices(data.packagePrices ?? []);
  };

  useEffect(() => {
    let active = true;
    apiJson<{
      settings: Record<string, string>;
      packagePrices: PackagePriceRow[];
    }>("/api/operator/settings")
      .then(({ ok, data }) => {
        if (!active || !ok) return;
        setSettings(data.settings ?? {});
        setPackagePrices(data.packagePrices ?? []);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setNotice(reason instanceof Error ? reason.message : "Gagal memuat pengaturan");
      });
    return () => {
      active = false;
    };
  }, []);

  const set = (key: string, value: string) =>
    setSettings((s) => ({ ...s, [key]: value }));

  const updatePackage = (
    frameType: PackageFrameType,
    index: number,
    field: keyof Omit<PackagePriceRow, "id" | "frameType">,
    value: string | number
  ) => {
    setPackagePrices((rows) => {
      let currentIndex = 0;
      return rows.map((row) => {
        if (row.frameType !== frameType) return row;
        if (currentIndex++ !== index) return row;
        return { ...row, [field]: value };
      });
    });
  };

  const removePackage = (frameType: PackageFrameType, index: number) => {
    setPackagePrices((rows) => {
      let currentIndex = 0;
      return rows.filter((row) => {
        if (row.frameType !== frameType) return true;
        return currentIndex++ !== index;
      });
    });
  };

  const addPackage = (frameType: PackageFrameType) => {
    setPackagePrices((rows) => [
      ...rows,
      {
        frameType,
        name: "",
        printQuota: "",
        priceOTS: frameType === "STRIP" ? 25_000 : 50_000,
        pricePOCustomOwn: frameType === "STRIP" ? 20_000 : 45_000,
        pricePOCustomTeam: frameType === "STRIP" ? 25_000 : 55_000,
      },
    ]);
  };

  const flash = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(null), 4000);
  };

  const save = async () => {
    setBusy(true);
    const body: Record<string, unknown> = {
      settings: {
        "publicBaseUrl": settings["publicBaseUrl"] ?? "",
        "tunnel.mode": settings["tunnel.mode"] ?? "QUICK",
        "fotocopy.waNumber": settings["fotocopy.waNumber"] ?? "",
        "fotocopy.messageTemplate": settings["fotocopy.messageTemplate"] ?? "",
        "print.activePaper": settings["print.activePaper"] ?? "4R",
        "print.minDpiWarn": settings["print.minDpiWarn"] ?? "150",
        "kiosk.filterByActivePaper": settings["kiosk.filterByActivePaper"] ?? "false",
        "cost.perStrip": settings["cost.perStrip"] ?? "",
        "cost.fixed": settings["cost.fixed"] ?? "",
        "softcopy.maxHours": settings["softcopy.maxHours"] ?? "12",
        "event.gapHours": settings["event.gapHours"] ?? "4",
        "event.autoCloseAt": settings["event.autoCloseAt"] ?? "",
      },
      packagePrices,
    };
    if (pin.trim()) body.pin = pin.trim();
    const { ok, data } = await apiJson("/api/operator/settings", { method: "PUT", body });
    setBusy(false);
    if (!ok) {
      flash((data as { error?: string }).error ?? copy.errors.generic);
      return;
    }
    setPin("");
    flash("Pengaturan disimpan");
    void load();
  };

  const upload = async (kind: "qris" | "splash", file: File) => {
    const form = new FormData();
    form.append("kind", kind);
    form.append("file", file);
    const res = await fetch("/api/operator/media", { method: "POST", body: form });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      flash(data.error ?? copy.errors.generic);
      return;
    }
    flash("Aset diunggah");
    void load();
  };

  const backup = async () => {
    setBusy(true);
    const { ok, data } = await apiJson<{ file?: string }>("/api/operator/backup", {
      method: "POST",
      body: {},
    });
    setBusy(false);
    flash(ok ? `Cadangan dibuat: ${data.file ?? ""}` : copy.errors.generic);
  };

  const testWa = () => {
    const raw = (settings["fotocopy.waNumber"] ?? "").replace(/[^\d]/g, "");
    if (!raw) {
      flash("Isi nomor WhatsApp lebih dulu.");
      return;
    }
    const normalized = raw.startsWith("0") ? `62${raw.slice(1)}` : raw;
    window.open(`https://web.whatsapp.com/send?phone=${normalized}`, "_blank");
  };

  const closeEvent = async () => {
    if (!window.confirm("Akhiri event? Semua link soft copy akan langsung nonaktif.")) return;
    await apiJson("/api/operator/event/close", { method: "POST", body: {} });
    flash("Event diakhiri");
  };

  return (
    <div className="scrollbar-brut flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="font-sans text-xl font-semibold uppercase tracking-wide">{copy.operator.settings.title}</h2>
        <Button size="sm" variant="success" className="w-full sm:w-auto" disabled={busy} onClick={save}>
          SIMPAN PENGATURAN
        </Button>
      </div>

      {notice && (
        <p className="border-2 border-ink bg-brand-yellow px-3 py-1.5 text-xs">{notice}</p>
      )}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3">
        {(["STRIP", "KORAN"] as const).map((frameType) => {
          const rows = packagePrices.filter((row) => row.frameType === frameType);
          const title = frameType === "STRIP" ? "TIPE: STRIP (2x6)" : "TIPE: KORAN (A4 FULL)";
          return (
            <Group key={frameType} title={title}>
              {rows.map((row, index) => (
                <div
                  key={row.id ?? `${frameType}-${index}`}
                  className="grid gap-2 border-2 border-ink bg-paper p-2 text-xs md:grid-cols-2 xl:grid-cols-3"
                >
                  <Field label="Nama Paket">
                    <input
                      className={inputClass}
                      value={row.name}
                      onChange={(event) =>
                        updatePackage(frameType, index, "name", event.target.value)
                      }
                    />
                  </Field>
                  <Field label="Jatah Cetak">
                    <input
                      className={inputClass}
                      value={row.printQuota}
                      onChange={(event) =>
                        updatePackage(frameType, index, "printQuota", event.target.value)
                      }
                    />
                  </Field>
                  {([
                    ["priceOTS", "Harga OTS"],
                    ["pricePOCustomOwn", "PO Desain Sendiri"],
                    ["pricePOCustomTeam", "PO Request Desain Tim"],
                  ] as const).map(([field, label]) => (
                    <Field key={field} label={`${label} (Rp)`}>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        className={inputClass}
                        value={row[field]}
                        onChange={(event) =>
                          updatePackage(frameType, index, field, Number(event.target.value))
                        }
                      />
                    </Field>
                  ))}
                  <div className="flex items-end">
                    <Button
                      size="xs"
                      variant="danger"
                      className="w-full sm:w-auto"
                      onClick={() => removePackage(frameType, index)}
                    >
                      HAPUS
                    </Button>
                  </div>
                </div>
              ))}
              <Button size="xs" variant="secondary" className="w-full sm:w-auto" onClick={() => addPackage(frameType)}>
                + TAMBAH PAKET BARU
              </Button>
            </Group>
          );
        })}

        <Group title={copy.operator.settings.payment}>
          <Field label="Gambar QRIS" hint="PNG/JPG maks 2 MB">
            <input
              type="file"
              accept="image/png,image/jpeg"
              className={inputClass}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void upload("qris", f);
              }}
            />
          </Field>
          {settings["qris.imagePath"] && (
            <span className="font-mono text-[10px] text-ink/60">
              {settings["qris.imagePath"]}
            </span>
          )}
        </Group>


        <Group title={copy.operator.settings.fotocopy}>
          <Field label="Nomor WhatsApp" hint="0812… / +62 812… dinormalisasi otomatis">
            <input
              className={inputClass}
              value={settings["fotocopy.waNumber"] ?? ""}
              onChange={(e) => set("fotocopy.waNumber", e.target.value)}
            />
          </Field>
          <Field label="Template pesan" hint="Placeholder: {code}, {strips}, {paper}">
            <textarea
              className={`${inputClass} h-20`}
              value={settings["fotocopy.messageTemplate"] ?? ""}
              onChange={(e) => set("fotocopy.messageTemplate", e.target.value)}
            />
          </Field>
          <Button size="xs" variant="secondary" className="w-full sm:w-auto" onClick={testWa}>
            Tes buka chat
          </Button>
        </Group>

        <Group title={copy.operator.settings.print}>
          <Field label="Kertas aktif">
            <select
              className={inputClass}
              value={settings["print.activePaper"] ?? "4R"}
              onChange={(e) => set("print.activePaper", e.target.value)}
            >
              {PAPERS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Ambang DPI peringatan">
            <input
              type="number"
              className={inputClass}
              value={settings["print.minDpiWarn"] ?? "150"}
              onChange={(e) => set("print.minDpiWarn", e.target.value)}
            />
          </Field>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={settings["kiosk.filterByActivePaper"] === "true"}
              onChange={(e) =>
                set("kiosk.filterByActivePaper", e.target.checked ? "true" : "false")
              }
            />
            <span className="font-sans font-semibold uppercase tracking-wide">Saring katalog sesuai kertas aktif</span>
          </label>
        </Group>

        <Group title={copy.operator.settings.event}>
          <Field label="Ambang soft copy (jam)" hint="Pengaman masa aktif link">
            <input
              type="number"
              className={inputClass}
              value={settings["softcopy.maxHours"] ?? "12"}
              onChange={(e) => set("softcopy.maxHours", e.target.value)}
            />
          </Field>
          <Field label="Jeda sambung event (jam)">
            <input
              type="number"
              className={inputClass}
              value={settings["event.gapHours"] ?? "4"}
              onChange={(e) => set("event.gapHours", e.target.value)}
            />
          </Field>
          <Field label="Tutup otomatis (HH:MM)" hint="Opsional">
            <input
              className={inputClass}
              placeholder="21:00"
              value={settings["event.autoCloseAt"] ?? ""}
              onChange={(e) => set("event.autoCloseAt", e.target.value)}
            />
          </Field>
          <Button size="xs" variant="danger" className="w-full sm:w-auto" onClick={closeEvent}>
            {copy.operator.event.close}
          </Button>
        </Group>

        <Group title="Tunnel">
          <Field label="Mode">
            <select
              className={inputClass}
              value={settings["tunnel.mode"] ?? "QUICK"}
              onChange={(e) => set("tunnel.mode", e.target.value)}
            >
              <option value="QUICK">Quick Tunnel</option>
              <option value="NAMED">Named Tunnel</option>
            </select>
          </Field>
          <Field label="URL publik" hint="Wajib https">
            <input
              className={inputClass}
              placeholder="https://xxxx.trycloudflare.com"
              value={settings["publicBaseUrl"] ?? ""}
              onChange={(e) => set("publicBaseUrl", e.target.value)}
            />
          </Field>
        </Group>

        <Group title="Kiosk">
          <Field label="Video splash" hint="MP4 H.264 maks 200 MB">
            <input
              type="file"
              accept="video/mp4"
              className={inputClass}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void upload("splash", f);
              }}
            />
          </Field>
        </Group>

        <Group title="Biaya (estimasi keuntungan)">
          <Field label="Biaya per lembar (Rp)">
            <input
              type="number"
              className={inputClass}
              value={settings["cost.perStrip"] ?? ""}
              onChange={(e) => set("cost.perStrip", e.target.value)}
            />
          </Field>
          <Field label="Biaya tetap event (Rp)">
            <input
              type="number"
              className={inputClass}
              value={settings["cost.fixed"] ?? ""}
              onChange={(e) => set("cost.fixed", e.target.value)}
            />
          </Field>
        </Group>

        <Group title={copy.operator.settings.security}>
          <Field label="PIN baru" hint="4–6 digit. Kosongkan bila tidak diubah.">
            <input
              className={inputClass}
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/[^\d]/g, ""))}
            />
          </Field>
        </Group>

        <Group title={copy.operator.settings.backup}>
          <p className="text-xs text-ink/70">
            Salinan konsisten database ke <span className="font-mono">storage/backups/</span>.
          </p>
          <Button size="xs" variant="primary" disabled={busy} onClick={backup}>
            {copy.operator.settings.backup}
          </Button>
        </Group>
      </div>
    </div>
  );
}
