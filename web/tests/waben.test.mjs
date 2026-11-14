// Wabenbestand (lib/waben.ts): Summen und Text für "gegeben" und "entnommen".
// Zugleich Beispiel für Unit-Tests ohne Datenbank, siehe tests/load.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { laden } from "./load.mjs";

const waben = await laden("src/lib/waben.ts");

test("Summen beim Anlegen und in der Durchsicht", () => {
  assert.equal(waben.startSumme({ wabenBrut: 3, wabenFutter: 1, wabenLeer: null, wabenMittelwaende: 2 }), 6);
  assert.equal(waben.aenderungSumme({ brutwaben: 2, mittelwaende: -1 }), 1);
});

test("Platz im Brutraum: Waben je Zarge mal Anzahl", () => {
  assert.equal(waben.wabenPlatz({ wabenAnzahl: 10 }, 2), 20);
});

test("Text trennt gegebene und entnommene Waben", () => {
  const text = waben.wabenAenderungText({ mittelwaende: 2, brutwaben: -1 });
  assert.match(text.gegeben ?? "", /2 Mittelwände/);
  assert.match(text.entnommen ?? "", /1 Brutwabe/);
  assert.deepEqual(waben.wabenAenderungText({}), { gegeben: null, entnommen: null });
});
