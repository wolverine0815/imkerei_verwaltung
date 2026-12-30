// Ertragsschätzung bei der Honigernte (lib/honig.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { laden } from "./load.mjs";

const honig = await laden("src/lib/honig.ts");

const zargen = [
  { id: "z1", name: "Flachzarge (2/3)", systemName: "Zander", systemId: "s1", wabenmassEignung: "HONIG", wabenAnzahl: 10, honigProZargeKg: 12.5 },
];
const wabenmasse = [{ id: "w1", name: "Flach", systemName: "Zander", honigProWabeKg: 1.25 }];

test("Schätzung summiert Zargen und Waben, unbekannte Größen zählen nicht", () => {
  const anteile = [
    { zeilenId: "a", istZarge: true, groesseId: "z1", anzahl: 2 },
    { zeilenId: "b", istZarge: false, groesseId: "w1", anzahl: 3 },
    { zeilenId: "c", istZarge: true, groesseId: "fehlt", anzahl: 5 },
  ];
  assert.equal(honig.schaetzungBerechnen(anteile, zargen, wabenmasse), 28.8);
  assert.equal(honig.gewichtProEinheit(anteile[2], zargen, wabenmasse), null);
  assert.equal(honig.schaetzungBerechnen([], zargen, wabenmasse), 0);
});

test("Runden auf 100 g und deutsche Anzeige", () => {
  assert.equal(honig.runden(3.14159), 3.1);
  assert.equal(honig.runden(2.05 + 0.01), 2.1);
  assert.equal(honig.kgAnzeige(24.46), "24,5");
  assert.equal(honig.kgAnzeige(3), "3,0");
});

test("Bezeichnungen für Zargen, Bruträume und Zeilen", () => {
  assert.equal(honig.zargeBezeichnung(zargen[0]), "Zander Flachzarge (2/3), 10 Waben");
  assert.equal(honig.brutraumBezeichnung({ systemName: "Zander", name: "ganz (1/1)", zargenAnzahl: 1 }), "Zander ganz (1/1)");
  assert.equal(honig.brutraumBezeichnung({ systemName: "Zander", name: "Flachzarge (2/3)", zargenAnzahl: 2 }), "2 × Zander Flachzarge (2/3)");
  assert.equal(honig.anteilBezeichnung({ zeilenId: "x", istZarge: false, groesseId: "w1", anzahl: 1 }, zargen, wabenmasse), "Zander Flach");
  assert.equal(honig.anteilBezeichnung({ zeilenId: "x", istZarge: true, groesseId: "?", anzahl: 1 }, zargen, wabenmasse), "Zarge");
  assert.equal(honig.anteilBezeichnung({ zeilenId: "x", istZarge: false, groesseId: "?", anzahl: 1 }, zargen, wabenmasse), "Waben");
});

test("Gleiche Einträge werden zusammengefasst", () => {
  assert.equal(honig.gruppiertAufzaehlen(["A", "B", "A"]), "2× A · B");
  assert.equal(honig.gruppiertAufzaehlen([]), "");
});

test("Kurzes Datum", () => {
  assert.equal(honig.kurzesDatum(new Date(2026, 4, 7)), "07.05.2026");
});
