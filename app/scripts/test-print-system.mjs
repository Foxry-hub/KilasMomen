import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPrintHtml,
  defaultPrintSheets,
  printPageRule,
} from "../src/features/print/printProfile.ts";
import { suggestFramePrintProfile } from "../src/features/frames/frame.config.ts";
import { resolveQueuePackageName } from "../src/lib/operator-package.ts";

test("chooses default sheets for named OTS and PO packages", () => {
  assert.equal(defaultPrintSheets("Strip Paket 1 (1–2 orang)", "STRIP"), 1);
  assert.equal(defaultPrintSheets("Strip Paket 2 (3–6 orang)", "STRIP"), 3);
  assert.equal(defaultPrintSheets("Koran Paket 1 (1–3 orang)", "KORAN"), 1);
  assert.equal(defaultPrintSheets("Koran Paket 2 — Desain Sendiri", "KORAN"), 3);
  assert.equal(defaultPrintSheets("Koran Paket 3 (Sekampung)", "KORAN"), 5);
  assert.equal(defaultPrintSheets("Paket custom", "KORAN"), 1);
  assert.equal(defaultPrintSheets(null, "STRIP"), 1);
});

test("creates one 4R print page per selected sheet with two strips", () => {
  const html = buildPrintHtml("/final.jpg", "STRIP", 3);
  assert.equal((html.match(/class="print-page strip-sheet"/g) ?? []).length, 3);
  assert.equal((html.match(/class="strip-slot"/g) ?? []).length, 6);
  assert.match(html, /@page \{ size: 4in 6in; margin: 0 !important; \}/);
  assert.match(html, /width: auto !important;/);
  assert.match(html, /height: auto !important;/);
  assert.match(html, /overflow: visible !important;/);
  assert.match(html, /\.print-page \{\s*display: flex;/);
  assert.match(html, /object-fit: contain;/);
  assert.match(html, /\.print-page:last-child/);
});

test("builds exact dynamic page rules for local print dialogs", () => {
  assert.equal(printPageRule("STRIP"), "@page { size: 4in 6in; margin: 0 !important; }");
  assert.equal(printPageRule("KORAN"), "@page { size: A4 portrait; margin: 0 !important; }");
});

test("creates one A4 page per selected Koran sheet", () => {
  const html = buildPrintHtml("/final.jpg", "KORAN", 2);
  assert.equal((html.match(/class="print-page koran-sheet"/g) ?? []).length, 2);
  assert.match(html, /@page \{ size: A4 portrait; margin: 0 !important; \}/);
  assert.match(html, /width: 210mm;/);
  assert.match(html, /height: 297mm;/);
});

test("frame type fixes the saved paper metadata regardless of image ratio", () => {
  const koran = suggestFramePrintProfile(1200, 1800, "KORAN");
  assert.equal(koran.paper, "A4");
  assert.deepEqual([koran.widthIn, koran.heightIn], [8.27, 11.69]);

  const strip = suggestFramePrintProfile(1200, 1800, "STRIP");
  assert.equal(strip.paper, "4R");
  assert.deepEqual([strip.widthIn, strip.heightIn], [4, 6]);
});

test("resolves queue package names by saved ID, PO label, or active price", () => {
  const packages = [
    {
      id: "strip-2",
      frameType: "STRIP",
      name: "Strip Paket 2 (3–6 orang)",
      priceOTS: 60000,
      pricePOCustomOwn: 55000,
      pricePOCustomTeam: 65000,
    },
    {
      id: "koran-1",
      frameType: "KORAN",
      name: "Koran Paket 1 (1–3 orang)",
      priceOTS: 50000,
      pricePOCustomOwn: 45000,
      pricePOCustomTeam: 55000,
    },
  ];

  assert.equal(
    resolveQueuePackageName("OTS", "STRIP", "strip-2", null, 60000, packages),
    "Strip Paket 2 (3–6 orang)"
  );
  assert.equal(
    resolveQueuePackageName("PO", "KORAN", null, "Legacy PO", 45000, packages),
    "Koran Paket 1 (1–3 orang)"
  );
  assert.equal(
    resolveQueuePackageName("PO", "KORAN", null, "Koran Paket 2 — Desain Sendiri", 0, packages),
    "Koran Paket 2 — Desain Sendiri"
  );
});
