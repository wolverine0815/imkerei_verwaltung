// Etikett: Bio oder konventionell kommt aus den Buchungen im Lager.
import assert from "node:assert/strict";
import { test } from "node:test";
import { laden } from "./load.mjs";

const e = await laden("src/lib/etikett.ts");

const posten = { sorteId: "raps", zustand: null, gebindeId: "eimer25", lagerortId: "keller" };
const buchung = (daten) => ({ ...posten, menge: 25, eimerId: null, kategorie: "BIO", ...daten });

test("Posten: alle Zugänge Bio", () => {
  assert.equal(e.etikettKategorie([buchung({}), buchung({})], posten, null), "Bio");
});

test("Posten: gemischt ist konventionell, fehlende Angabe bleibt leer", () => {
  assert.equal(e.etikettKategorie([buchung({}), buchung({ kategorie: "KONVENTIONELL" })], posten, null), "Konventionell");
  assert.equal(e.etikettKategorie([buchung({}), buchung({ kategorie: null })], posten, null), "");
  assert.equal(e.etikettKategorie([], posten, null), "");
});

test("Posten: andere Sorten, Orte und Abgänge zählen nicht", () => {
  const andere = [
    buchung({ sorteId: "sommer", kategorie: "KONVENTIONELL" }),
    buchung({ lagerortId: "schuppen", kategorie: "KONVENTIONELL" }),
    buchung({ menge: -25, kategorie: null }),
  ];
  assert.equal(e.etikettKategorie([buchung({}), ...andere], posten, null), "Bio");
});

test("Eimer: jeder für sich, auch nach dem Umlagern", () => {
  const buchungen = [
    buchung({ eimerId: "e1" }),
    buchung({ eimerId: "e1", lagerortId: "schuppen" }),
    buchung({ eimerId: "e2", kategorie: "KONVENTIONELL" }),
  ];
  assert.equal(e.etikettKategorie(buchungen, posten, "e1"), "Bio");
  assert.equal(e.etikettKategorie(buchungen, posten, "e2"), "Konventionell");
});
