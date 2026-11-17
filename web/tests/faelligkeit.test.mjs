// Fälligkeit von Maßnahmen (lib/faelligkeit.ts) und Bündeln von Serien (lib/massnahmen-buendeln.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { laden } from "./load.mjs";

const { faelligkeitBestimmen, faelligkeitText, plakettenText } = await laden("src/lib/faelligkeit.ts");
const { massnahmenBuendeln } = await laden("src/lib/massnahmen-buendeln.ts");

const heute = new Date(2026, 10, 17, 15, 30);

test("Fälligkeit nach Tagen bis zum Termin, Uhrzeit egal", () => {
  assert.equal(faelligkeitBestimmen(null, heute), "ohne");
  assert.equal(faelligkeitBestimmen(new Date(2026, 10, 16, 23, 59), heute), "ueberfaellig");
  assert.equal(faelligkeitBestimmen(new Date(2026, 10, 17, 0, 0), heute), "heute");
  assert.equal(faelligkeitBestimmen(new Date(2026, 10, 18), heute), "bald");
  assert.equal(faelligkeitBestimmen(new Date(2026, 10, 24), heute), "bald");
  assert.equal(faelligkeitBestimmen(new Date(2026, 10, 25), heute), "spaeter");
});

test("Text der Datumszeile", () => {
  assert.equal(faelligkeitText("ueberfaellig", "16.11.2026"), "Überfällig seit 16.11.2026");
  assert.equal(faelligkeitText("heute", "17.11.2026"), "Heute fällig");
  assert.equal(faelligkeitText("bald", "20.11.2026"), "Fällig: 20.11.2026");
});

test("Plakette: Wochentag, Jahr nur außerhalb des laufenden", () => {
  // Termine liegen als UTC-Mitternacht in der Datenbank.
  const freitag = new Date(Date.UTC(2026, 10, 20));
  assert.equal(plakettenText("bald", freitag, heute), "Fr 20.11.");
  assert.equal(plakettenText("ueberfaellig", new Date(Date.UTC(2026, 9, 16)), heute), "Überfällig · 16.10.");
  assert.equal(plakettenText("heute", new Date(Date.UTC(2026, 10, 17)), heute), "Heute");
  assert.equal(plakettenText("ohne", null, heute), "ohne Termin");
  assert.match(plakettenText("spaeter", new Date(Date.UTC(2027, 0, 8)), heute), /^Fr 08\.01\.2027$/);
});

test("Zuchtserie zählt einmal, Verfahren mit allen Schritten am nächsten Termin", () => {
  const tag = (d) => new Date(Date.UTC(2026, 5, d));
  const liste = [
    { id: 1, zuchtserieId: "z", faelligAm: tag(1) },
    { id: 2, zuchtserieId: null, faelligAm: tag(2) },
    { id: 3, zuchtserieId: "z", faelligAm: tag(3) },
    { id: 4, zuchtserieId: null, bioVerfahrenId: "v", faelligAm: tag(4) },
    { id: 5, zuchtserieId: null, bioVerfahrenId: "v", faelligAm: tag(4) },
    { id: 6, zuchtserieId: null, bioVerfahrenId: "v", faelligAm: tag(9) },
    { id: 7, zuchtserieId: null, bioVerfahrenId: "w", faelligAm: null },
    { id: 8, zuchtserieId: null, bioVerfahrenId: "w", faelligAm: null },
  ];
  assert.deepEqual(massnahmenBuendeln(liste).map((m) => m.id), [1, 2, 4, 5, 7, 8]);
});
