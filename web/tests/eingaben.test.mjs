// Eingabegrenzen (lib/eingabe-grenzen.ts) und Telefonnummern (lib/telefon.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { laden } from "./load.mjs";

const grenzen = await laden("src/lib/eingabe-grenzen.ts");
const telefon = await laden("src/lib/telefon.ts");

test("Feldgrenze je Name und Art", () => {
  assert.equal(grenzen.feldGrenze("name", undefined), 40);
  assert.equal(grenzen.feldGrenze("name", "text"), 40);
  assert.equal(grenzen.feldGrenze("unbekannt", "text"), grenzen.STANDARD_ZEILE);
  assert.equal(grenzen.feldGrenze(undefined, "email"), grenzen.STANDARD_ZEILE);
  assert.equal(grenzen.feldGrenze("notizen", "textarea"), 5000);
  assert.equal(grenzen.feldGrenze("text", "textarea"), 120);
  assert.equal(grenzen.feldGrenze("name", "number"), undefined);
  assert.equal(grenzen.feldGrenze("datum", "date"), undefined);
});

test("Zu lange Spalte vor dem Speichern finden", () => {
  assert.equal(grenzen.zuLangeSpalte("Volk", { name: "x".repeat(40) }), null);
  assert.deepEqual(grenzen.zuLangeSpalte("Volk", { name: "x".repeat(41) }), { spalte: "name", grenze: 40 });
  // Prisma-Schreibweise { set: wert }
  assert.deepEqual(grenzen.zuLangeSpalte("Volk", { notizen: { set: "x".repeat(5001) } }), { spalte: "notizen", grenze: 5000 });
  // Spalten ohne Grenze und unbekannte Modelle bleiben frei, Zahlen nicht.
  assert.equal(grenzen.zuLangeSpalte("Volk", { id: "x".repeat(500) }), null);
  assert.equal(grenzen.zuLangeSpalte("Unbekannt", { name: "x".repeat(500) }), null);
  assert.deepEqual(grenzen.zuLangeSpalte("Unbekannt", { anzahl: 3_000_000_000 }), { spalte: "anzahl", grenze: grenzen.ZAHL_GRENZE_DATENBANK });
  assert.equal(grenzen.zuLangeSpalte("Volk", undefined), null);
});

test("Jede Feldgrenze ist eine positive Zahl", () => {
  for (const [feld, wert] of Object.entries(grenzen.FELD_GRENZEN)) assert.ok(wert > 0, feld);
  for (const [modell, spalten] of Object.entries(grenzen.SPALTEN_GRENZEN)) {
    for (const [spalte, wert] of Object.entries(spalten)) assert.ok(wert > 0, `${modell}.${spalte}`);
  }
});

test("Telefonnummern: übliche Schreibweisen ja, Buchstaben nein", () => {
  for (const nummer of ["07032/1234", "+49 (0) 7032 1234", "0171-1234567", ""]) assert.equal(telefon.telefonGueltig(nummer), true, nummer);
  for (const nummer of ["0171 abc", "07032.1234", "#123"]) assert.equal(telefon.telefonGueltig(nummer), false, nummer);
  // Mehrfach hintereinander aufgerufen bleibt das Ergebnis gleich (kein lastIndex aus dem g-Flag).
  assert.equal(telefon.telefonGueltig("x"), false);
  assert.equal(telefon.telefonGueltig("x"), false);
  // Das HTML-Muster prüft dasselbe.
  const muster = new RegExp(`^(?:${telefon.TELEFON_MUSTER})$`, "v");
  assert.equal(muster.test("+49 (0) 7032/1234-5"), true);
  assert.equal(muster.test("0171 abc"), false);
});
