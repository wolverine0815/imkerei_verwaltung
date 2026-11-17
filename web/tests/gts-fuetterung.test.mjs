// Grünlandtemperatursumme (lib/gts.ts) und Zucker-Näherung der Fütterung (lib/fuetterung-zucker.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { laden } from "./load.mjs";

const gts = await laden("src/lib/gts.ts");
const zucker = await laden("src/lib/fuetterung-zucker.ts");

// Alle Tage von `von` bis einschließlich `bis` (JJJJ-MM-TT) mit demselben Mittel.
function tage(von, bis, mittelC) {
  const liste = [];
  for (let d = new Date(`${von}T00:00:00Z`); d <= new Date(`${bis}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    liste.push({ tag: d.toISOString().slice(0, 10), mittelC });
  }
  return liste;
}

test("GTS gewichtet Januar halb, Februar zu drei Vierteln, danach voll", () => {
  const jahr = tage("2026-01-01", "2026-03-31", 2);
  const ergebnis = gts.gtsBerechnen(jahr, 2026, "2026-04-01");
  // 31·2·0,5 + 28·2·0,75 + 31·2 = 31 + 42 + 62
  assert.equal(ergebnis.summe, 135);
  assert.equal(ergebnis.fehlendeTage, 0);
  assert.equal(ergebnis.letzterTag, "2026-03-31");
  assert.equal(ergebnis.erreichtAm, null);
});

test("Negative Mittel zählen nicht, fehlende Tage werden gezählt", () => {
  const liste = [
    { tag: "2026-03-01", mittelC: -4 },
    { tag: "2026-03-02", mittelC: 5 },
    { tag: "2026-03-03", mittelC: null },
  ];
  const ergebnis = gts.gtsBerechnen(liste, 2026, "2026-03-04");
  assert.equal(ergebnis.summe, 5);
  // Januar und Februar fehlen ganz (31 + 28) und dazu der 3. März.
  assert.equal(ergebnis.fehlendeTage, 60);
  assert.equal(ergebnis.letzterTag, "2026-03-02");
});

test("Der laufende Tag zählt nicht, die Marke wird mit Tag erkannt", () => {
  const liste = tage("2026-03-01", "2026-04-30", 10);
  const ergebnis = gts.gtsBerechnen(liste, 2026, "2026-04-10");
  // 31 Tage März + 9 Tage April = 400
  assert.equal(ergebnis.summe, 400);
  // Am 35. Tag ab 1. März sind 350 erreicht.
  assert.equal(ergebnis.erreichtAm, "2026-04-04");
  assert.equal(gts.GTS_MARKE, 350);
});

test("Waage geht vor Wetter, Wetter füllt nur Lücken", () => {
  const waage = [
    { tag: "2026-03-02", mittelC: 8 },
    { tag: "2026-03-03", mittelC: null },
  ];
  const wetter = [
    { tag: "2026-03-01", mittelC: 1 },
    { tag: "2026-03-02", mittelC: 99 },
    { tag: "2026-03-03", mittelC: 3 },
    { tag: "2026-03-04", mittelC: 4 },
  ];
  const gemischt = gts.gtsTageMischen(waage, wetter, "2026-03-04");
  assert.deepEqual(
    gemischt.tage.map((t) => [t.tag, t.mittelC]).sort(),
    [["2026-03-01", 1], ["2026-03-02", 8], ["2026-03-03", 3], ["2026-03-04", 4]]
  );
  assert.equal(gemischt.tageWaage, 1);
  // Der 4. März liegt nicht mehr vor `bisTag`.
  assert.equal(gemischt.tageWetter, 2);
});

test("Zucker-Näherung je Futterart und Einheit", () => {
  assert.equal(zucker.zuckerNaeherungKg("ZUCKERWASSER_1_1", 4.5, "LITER"), 4.5 * 0.62);
  assert.equal(zucker.zuckerNaeherungKg("ZUCKERWASSER_3_2", 3, "LITER"), 3 * 0.77);
  // In kg ist bei Zuckerwasser die Zuckermenge selbst gemeint.
  assert.equal(zucker.zuckerNaeherungKg("ZUCKERWASSER_2_1", 10, "KG"), 10);
  assert.ok(Math.abs(zucker.zuckerNaeherungKg("INVERTZUCKERSIRUP", 10, "KG") - 7.2) < 1e-9);
  // Ohne Einheit gilt kg.
  assert.ok(Math.abs(zucker.zuckerNaeherungKg("FUTTERTEIG", 2, null) - 1.8) < 1e-9);
});

test("Keine Näherung, wo sich nichts sagen lässt", () => {
  assert.equal(zucker.zuckerNaeherungKg("FUTTERTEIG", 2, "LITER"), null);
  assert.equal(zucker.zuckerNaeherungKg("EIWEISSFUTTERTEIG", 1, "KG"), null);
  assert.equal(zucker.zuckerNaeherungKg("SONSTIGE", 1, "KG"), null);
  assert.equal(zucker.zuckerNaeherungKg(null, 1, "KG"), null);
  assert.equal(zucker.zuckerNaeherungKg("ZUCKERWASSER_1_1", 0, "LITER"), null);
  assert.equal(zucker.zuckerNaeherungKg("ZUCKERWASSER_1_1", null, "LITER"), null);
});

test("Näherung oder genaue Zuckermenge", () => {
  assert.equal(zucker.zuckerIstNaeherung("ZUCKERWASSER_1_1", "KG"), false);
  assert.equal(zucker.zuckerIstNaeherung("ZUCKERWASSER_1_1", null), false);
  assert.equal(zucker.zuckerIstNaeherung("ZUCKERWASSER_1_1", "LITER"), true);
  assert.equal(zucker.zuckerIstNaeherung("INVERTZUCKERSIRUP", "KG"), true);
});
