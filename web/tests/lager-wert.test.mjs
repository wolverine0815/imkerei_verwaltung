// Eimer beim Abfüllen (lib/eimer.ts) und Warenwert im Lager (lib/warenwert.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { laden } from "./load.mjs";

const eimer = await laden("src/lib/eimer.ts");
const wert = await laden("src/lib/warenwert.ts");

// Intl setzt vor "€" ein geschütztes Leerzeichen.
const ohneNbsp = (text) => text.replace(/ /g, " ");

test("Eimer und Hobbocks erkennen, Gläser nie", () => {
  assert.equal(eimer.istEimerGebinde("Eimer 12,5 kg"), true);
  assert.equal(eimer.istEimerGebinde("Hobbock 40 kg"), true);
  assert.equal(eimer.istEimerGebinde("Glaseimer"), false);
  assert.equal(eimer.istEimerGebinde("Glas 500 g"), false);
  assert.equal(eimer.istEimerGebinde(null), false);
});

test("Abfüllen leert die Eimer der Reihe nach", () => {
  const einheiten = [
    { eimerId: "a", nummer: 1, gewicht: 12.5 },
    { eimerId: "b", nummer: 2, gewicht: 12.5 },
    { eimerId: "c", nummer: 3, gewicht: 12.5 },
  ];
  const { anteile, fehlt } = eimer.abfuellenAufteilen(einheiten, 20);
  assert.equal(fehlt, 0);
  assert.deepEqual(anteile.map((a) => [a.eimerId, a.entnommen, a.rest]), [["a", 12.5, 0], ["b", 7.5, 5]]);

  const zuViel = eimer.abfuellenAufteilen(einheiten.slice(0, 1), 13.25);
  assert.equal(zuViel.fehlt, 0.75);

  // Keine Rundungsreste aus Gleitkomma.
  const krumm = eimer.abfuellenAufteilen([{ eimerId: null, nummer: null, gewicht: 0.3 }, { eimerId: null, nummer: null, gewicht: 1 }], 0.7);
  assert.deepEqual(krumm.anteile.map((a) => a.entnommen), [0.3, 0.4]);
  assert.equal(krumm.anteile[1].rest, 0.6);
});

test("Gläservorschlag mit der größten Glasgröße", () => {
  assert.deepEqual(eimer.glaeserVorschlag(12.5, [{ id: "g250", inhalt: 0.25 }, { id: "g500", inhalt: 0.5 }]), { g500: 25 });
  assert.deepEqual(eimer.glaeserVorschlag(0.7, [{ id: "g500", inhalt: 0.5 }]), { g500: 1 });
  assert.deepEqual(eimer.glaeserVorschlag(5, []), {});
});

const honig = {
  einheit: "kg",
  preis: 10,
  gebinde: [
    { id: "glas", name: "Glas 500 g", preis: 7 },
    { id: "eimer", name: "Eimer 12,5 kg", preis: 99 },
  ],
  sorten: [{ id: "wald", preis: 14, gebindePreise: [{ gebindeId: "glas", preis: 9 }] }],
};

test("Preis: Sorte vor Gebinde, Eimer je kg", () => {
  assert.deepEqual(wert.preisFuer(honig, "wald", "glas"), { preis: 9, je: "stueck" });
  assert.deepEqual(wert.preisFuer(honig, null, "glas"), { preis: 7, je: "stueck" });
  assert.deepEqual(wert.preisFuer(honig, "wald", "eimer"), { preis: 14, je: "einheit" });
  assert.deepEqual(wert.preisFuer(honig, null, null), { preis: 10, je: "einheit" });
  assert.equal(wert.preisFuer({ ...honig, preis: null }, null, null), null);
});

test("Postenwert, Rechnung und Summe", () => {
  const glas = wert.postenWert({ sorteId: "wald", gebindeId: "glas", anzahl: 12, menge: 6 }, honig);
  assert.equal(glas.wert, 108);
  assert.equal(ohneNbsp(glas.rechnung), "12 × 9,00 €");

  const lose = wert.postenWert({ sorteId: null, gebindeId: null, anzahl: null, menge: 2.345 }, honig);
  assert.equal(lose.wert, 23.45);
  assert.equal(ohneNbsp(lose.rechnung), "2,345 kg × 10,00 €");
  assert.equal(ohneNbsp(wert.preisText(honig, { sorteId: "wald", gebindeId: "eimer", anzahl: 1, menge: 12.5 })), "14,00 €/kg");

  const ohnePreis = { ...honig, preis: null, gebinde: [], sorten: [] };
  assert.deepEqual(wert.wertSumme([{ sorteId: null, gebindeId: null, anzahl: null, menge: 1 }], ohnePreis), { wert: 0, ohnePreis: 1 });
  assert.deepEqual(
    wert.wertSumme(
      [
        { sorteId: "wald", gebindeId: "glas", anzahl: 1, menge: 0.5 },
        { sorteId: null, gebindeId: null, anzahl: null, menge: 0.1 },
      ],
      honig
    ),
    { wert: 10, ohnePreis: 0 }
  );
});

test("Preisfeld", () => {
  assert.equal(wert.preisFeld(4.5), "4,50");
  assert.equal(wert.preisFeld(null), "");
});
