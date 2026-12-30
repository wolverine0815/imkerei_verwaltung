// Zuordnung der Daten auf die Schnittstelle zur APIBIO Verwaltung
// (lib/apibio/zuordnung.ts), ohne Datenbank. Gegen eine laufende APIBIO:
// npm run apibio-test.
import assert from "node:assert/strict";
import { test } from "node:test";
import { laden } from "./load.mjs";

const z = await laden("src/lib/apibio/zuordnung.ts");

const buchung = (teil) => ({
  id: "b1",
  datum: new Date("2026-07-12T10:00:00Z"),
  menge: 18.4,
  grund: "Ernte",
  erzeugnis: "Honig",
  einheit: "kg",
  sorte: "Rapshonig",
  zustand: null,
  gebindeId: null,
  gebindeInhalt: null,
  anzahl: null,
  kategorie: "BIO",
  ...teil,
});

test("Ort wird in Postleitzahl und Ort geteilt", () => {
  assert.deepEqual(z.ortAufteilen("79199 Kirchzarten"), { postalCode: "79199", city: "Kirchzarten" });
  assert.deepEqual(z.ortAufteilen("Kirchzarten"), { city: "Kirchzarten" });
  assert.deepEqual(z.ortAufteilen("  "), {});
  assert.deepEqual(z.ortAufteilen(null), {});
});

test("Datum ist der Kalendertag in Berlin", () => {
  assert.equal(z.berlinerTag(new Date("2026-07-12T23:30:00Z")), "2026-07-13");
  assert.equal(z.berlinerTag(new Date("2026-01-01T22:59:00Z")), "2026-01-01");
});

test("Bienenstand: Wanderstand, Koordinaten nur zu zweit, keine Notizen", () => {
  const stand = z.standZeile({ id: "s1", name: "Hausstand", strasse: "Am Lindenberg 7", ort: "79199 Kirchzarten", breitengrad: 47.967, laengengrad: 7.954, standtyp: "WANDER", archiviert: false });
  assert.deepEqual(stand, {
    sourceId: "s1", kind: "APIARY", name: "Hausstand", street: "Am Lindenberg 7", postalCode: "79199", city: "Kirchzarten",
    latitude: 47.967, longitude: 7.954, isMigratory: true, archived: false,
  });
  const halb = z.standZeile({ id: "s2", name: "X", strasse: null, ort: null, breitengrad: 47.9, laengengrad: null, standtyp: "FEST", archiviert: true });
  assert.equal("latitude" in halb, false);
  assert.equal(halb.archived, true);
  assert.deepEqual(z.lagerZeile({ id: "l1", name: "Schleuderraum" }), { sourceId: "l1", kind: "STORAGE", name: "Schleuderraum", archived: false });
});

test("Ernten: nur bekannte Erzeugnisse in kg, Kategorie übersetzt", () => {
  const { zeilen, uebersprungen } = z.ernteZeilen([
    buchung({}),
    buchung({ id: "b2", erzeugnis: "Met" }),
    buchung({ id: "b3", erzeugnis: "Pollen", einheit: "Gläser" }),
    buchung({ id: "b4", grund: "Zukauf" }),
    buchung({ id: "b5", kategorie: null, sorte: null, erzeugnis: "Perga" }),
    buchung({ id: "b6", menge: -1 }),
  ]);
  assert.deepEqual(zeilen, [
    { sourceId: "b1", date: "2026-07-12", product: "HONEY", quantityKg: 18.4, variety: "Rapshonig", category: "ORGANIC" },
    { sourceId: "b5", date: "2026-07-12", product: "BEE_BREAD", quantityKg: 18.4 },
  ]);
  assert.deepEqual(uebersprungen.map((eintrag) => eintrag.quelleId), ["b2", "b3"]);
  assert.match(uebersprungen[1].text, /kg/);
});

test("Abfüllungen: je Gebinde eine Zeile, Schwund an der ersten des Vorgangs", () => {
  const { zeilen } = z.abfuellZeilen([
    buchung({ id: "a0", grund: "Abfüllen", menge: -15.3 }),
    buchung({ id: "a1", grund: "Abfüllen", menge: 10, gebindeId: "g500", gebindeInhalt: 0.5, anzahl: 20, zustand: "GERUEHRT" }),
    buchung({ id: "a2", grund: "Abfüllen", menge: 5, gebindeId: "g250", gebindeInhalt: 0.25, anzahl: 20, kategorie: "KONVENTIONELL" }),
    buchung({ id: "a3", grund: "Schwund", menge: -0.3 }),
  ]);
  assert.deepEqual(zeilen, [
    { sourceId: "a1", date: "2026-07-12", product: "HONEY", unitCount: 20, unitSizeG: 500, variety: "Rapshonig", lossKg: 0.3, remark: "gerührt", category: "ORGANIC" },
    { sourceId: "a2", date: "2026-07-12", product: "HONEY", unitCount: 20, unitSizeG: 250, variety: "Rapshonig", category: "CONVENTIONAL" },
  ]);
});

test("Kategorie aus Völkern: Umstellung zählt als konventionell", () => {
  assert.equal(z.kategorieAusVoelkern(["BIO", "BIO"]), "BIO");
  assert.equal(z.kategorieAusVoelkern(["BIO", "UMSTELLUNG"]), "KONVENTIONELL");
  assert.equal(z.kategorieAusVoelkern(["KONVENTIONELL"]), "KONVENTIONELL");
  assert.equal(z.kategorieAusVoelkern(["BIO", null]), null);
  assert.equal(z.kategorieAusVoelkern([]), null);
});

test("Kategorie beim Abfüllen aus den Quellen", () => {
  assert.deepEqual(z.kategorieAusQuellen(["BIO", "BIO"]), { kategorie: "BIO", gemischt: false });
  assert.deepEqual(z.kategorieAusQuellen(["BIO", "KONVENTIONELL"]), { kategorie: "KONVENTIONELL", gemischt: true });
  assert.deepEqual(z.kategorieAusQuellen(["BIO", null]), { kategorie: null, gemischt: false });
  assert.deepEqual(z.kategorieAusQuellen([]), { kategorie: null, gemischt: false });
});

test("Planen: neu, unverändert, geändert, zurückgezogen, gesperrt", () => {
  const zeile = z.ernteZeilen([buchung({})]).zeilen[0];
  const wert = z.pruefwert(zeile);
  assert.equal(wert, z.pruefwert({ ...zeile }), "Prüfwert hängt nicht an der Reihenfolge");

  assert.equal(z.planen([zeile], [], true).senden.length, 1);
  const gleich = z.planen([zeile], [{ quelleId: "b1", pruefwert: wert, ergebnis: "proposed" }], true);
  assert.equal(gleich.senden.length, 0);
  assert.equal(gleich.unveraendert, 1);
  assert.equal(z.planen([zeile], [{ quelleId: "b1", pruefwert: wert, ergebnis: "rejected" }], true).senden.length, 0, "abgelehnt und unverändert: nicht nochmal");
  assert.equal(z.planen([{ ...zeile, quantityKg: 19 }], [{ quelleId: "b1", pruefwert: wert, ergebnis: "locked" }], true).senden.length, 1);

  assert.deepEqual(z.planen([], [{ quelleId: "b1", pruefwert: wert, ergebnis: "proposed" }], true).zurueckziehen, [{ sourceId: "b1", withdrawn: true }]);
  assert.equal(z.planen([], [{ quelleId: "b1", pruefwert: z.RUECKZUG_PRUEFWERT, ergebnis: "locked" }], true).zurueckziehen.length, 0);
  assert.deepEqual(z.planen([], [{ quelleId: "b1", pruefwert: z.RUECKZUG_PRUEFWERT, ergebnis: "withdrawn" }], true).vergessen, ["b1"]);
  assert.equal(z.planen([], [{ quelleId: "s1", pruefwert: "x", ergebnis: "created" }], false).zurueckziehen.length, 0, "Stände werden nie zurückgezogen");
});

test("Pakete zu höchstens 200 Zeilen", () => {
  assert.deepEqual(z.pakete([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.equal(z.pakete(Array.from({ length: 401 }, (_, i) => i)).length, 3);
});
