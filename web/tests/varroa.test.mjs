// Varroa-Schadschwellen (lib/varroa.ts): Zeitraum je Monat, Zählweise und Befallsgrad.
import assert from "node:assert/strict";
import { test } from "node:test";
import { laden } from "./load.mjs";

const varroa = await laden("src/lib/varroa.ts");

test("Jeder Monat gehört zu genau einem Zeitraum", () => {
  for (let monat = 1; monat <= 12; monat++) {
    const treffer = varroa.VARROA_ZEITRAEUME.filter((zeitraum) => zeitraum.monate.includes(monat));
    assert.equal(treffer.length, 1, `Monat ${monat}`);
  }
  assert.equal(varroa.varroaZeitraumFuer(new Date(2026, 6, 15)).gemuellProTag, 5);
  assert.equal(varroa.varroaZeitraumFuer(new Date(2026, 0, 10)).gemuellProTag, 0.5);
  assert.equal(varroa.varroaZeitraumFuer(new Date(2026, 3, 1)).label, "Frühjahr (März–Mai)");
});

test("Zählweise bestimmt die Methode", () => {
  assert.equal(varroa.varroaMethode("GEMUELLDIAGNOSE"), "gemuell");
  assert.equal(varroa.varroaMethode("PUDERZUCKER"), "bienenprobe");
  assert.equal(varroa.varroaMethode("AUSWASCHUNG"), "bienenprobe");
  assert.equal(varroa.varroaMethode("SONSTIGE"), "keine");
  assert.equal(varroa.varroaMethode(null), "keine");
});

test("Gemülldiagnose: Milben je Tag gegen die Schwelle des Monats", () => {
  const august = new Date(2026, 7, 10);
  const unten = varroa.varroaAuswerten({ zaehlweise: "GEMUELLDIAGNOSE", anzahl: 10, gemuellTage: 3, bienenprobeGramm: null, datum: august });
  assert.equal(unten.anzeige, "3,3 Milben/Tag");
  assert.equal(unten.schwelleAnzeige, "5 Milben/Tag");
  assert.equal(unten.schwelleErreicht, false);

  // Genau auf der Schwelle zählt als erreicht.
  const genau = varroa.varroaAuswerten({ zaehlweise: "GEMUELLDIAGNOSE", anzahl: 35, gemuellTage: 7, bienenprobeGramm: null, datum: august });
  assert.equal(genau.schwelleErreicht, true);

  const eine = varroa.varroaAuswerten({ zaehlweise: "GEMUELLDIAGNOSE", anzahl: 7, gemuellTage: 7, bienenprobeGramm: null, datum: august });
  assert.equal(eine.anzeige, "1 Milbe/Tag");

  // Dieselbe Zahl im November ist über der Winterschwelle.
  const november = varroa.varroaAuswerten({ zaehlweise: "GEMUELLDIAGNOSE", anzahl: 7, gemuellTage: 7, bienenprobeGramm: null, datum: new Date(2026, 10, 5) });
  assert.equal(november.schwelleErreicht, true);
  assert.equal(november.schwelleAnzeige, "0,5 Milben/Tag");
});

test("Bienenprobe: Prozent mit Standardgewicht 50 g", () => {
  const juli = new Date(2026, 6, 20);
  const standard = varroa.varroaAuswerten({ zaehlweise: "PUDERZUCKER", anzahl: 5, gemuellTage: null, bienenprobeGramm: null, datum: juli });
  assert.equal(standard.wert, 1);
  assert.equal(standard.anzeige, "1 % (Milben je 100 Bienen)");
  assert.equal(standard.schwelleErreicht, true);

  const schwer = varroa.varroaAuswerten({ zaehlweise: "AUSWASCHUNG", anzahl: 7, gemuellTage: null, bienenprobeGramm: 100, datum: juli });
  assert.equal(schwer.anzeige, "0,7 % (Milben je 100 Bienen)");
  assert.equal(schwer.schwelleErreicht, false);
});

test("Ohne brauchbare Angaben keine Auswertung", () => {
  const datum = new Date(2026, 7, 1);
  const basis = { zaehlweise: "GEMUELLDIAGNOSE", anzahl: 5, gemuellTage: 2, bienenprobeGramm: null, datum };
  assert.equal(varroa.varroaAuswerten({ ...basis, anzahl: null }), null);
  assert.equal(varroa.varroaAuswerten({ ...basis, anzahl: -1 }), null);
  assert.equal(varroa.varroaAuswerten({ ...basis, gemuellTage: 0 }), null);
  assert.equal(varroa.varroaAuswerten({ ...basis, zaehlweise: "SONSTIGE" }), null);
  assert.equal(varroa.varroaAuswerten({ ...basis, zaehlweise: "PUDERZUCKER", bienenprobeGramm: 0 }), null);
});
