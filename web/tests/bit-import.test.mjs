// BeeInTouch-Import: Einlesen der Stockkarte (lib/bit-import/parser.ts) und
// Plan der anzulegenden Einträge (lib/bit-import/plan.ts).
//
// Eine echte Stockkarte als PDF liegt nicht im Repository. Wer eine hat, legt
// sie als tests/daten/Stockkarte.pdf ab (von Git ignoriert) oder nennt sie in
// BIT_STOCKKARTE; sonst wird dieser Test übersprungen.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { laden } from "./load.mjs";

const parser = await laden("src/lib/bit-import/parser.ts");
const plan = await laden("src/lib/bit-import/plan.ts");

// --- Kleine Helfer --------------------------------------------------------------

test("Datum, Zahl und Menge aus dem PDF-Text", () => {
  assert.equal(parser.datumAusText("13.08.2026"), "2026-08-13");
  assert.equal(parser.datumAusText(" 01.01.2025 "), "2025-01-01");
  assert.equal(parser.datumAusText("31.02.2026"), null);
  assert.equal(parser.datumAusText("13.13.2026"), null);
  assert.equal(parser.datumAusText("2026-08-13"), null);

  assert.equal(parser.zahlAusText("5,00"), 5);
  assert.equal(parser.zahlAusText("-1"), -1);
  assert.equal(parser.zahlAusText("−2"), -2);
  assert.equal(parser.zahlAusText("-"), null);
  assert.equal(parser.zahlAusText("ja"), null);

  assert.deepEqual(parser.mengeAusText("5,00 Liter"), { zahl: 5, einheit: "Liter" });
  assert.deepEqual(parser.mengeAusText("50 ml"), { zahl: 50, einheit: "ml" });
  assert.deepEqual(parser.mengeAusText("1.250,5 g"), { zahl: 1250.5, einheit: "g" });
  assert.deepEqual(parser.mengeAusText("1.250 g"), { zahl: 1250, einheit: "g" }, "Tausenderpunkt ohne Komma");
  assert.deepEqual(parser.mengeAusText("2.5 kg"), { zahl: 2.5, einheit: "kg" }, "Punkt als Dezimalzeichen");
  assert.deepEqual(parser.mengeAusText("0,7:1"), { zahl: 0.7, einheit: ":1" });
  assert.deepEqual(parser.mengeAusText("keine"), { zahl: null, einheit: "keine" });
});

// --- Einlesen aus Textstücken -----------------------------------------------------

const HOEHE = 800;
// Textstück, `oben` von der Oberkante der Seite gemessen.
function stueck(str, x, oben, w, h = 8) {
  return { str, x, y: HOEHE - oben, w, h, seite: 1, seitenHoehe: HOEHE };
}

function beispielKarte() {
  return [
    stueck("Datum: 17.11.2026", 50, 20, 80), // Kopfzeile der Seite, fällt weg
    stueck("Stocknummer:", 50, 60, 60),
    stueck("7 (Stand: Wiese am Bach)", 115, 60, 100),
    stueck("Volkart:", 50, 72, 40),
    stueck("Wirtschaftsvolk", 95, 72, 70),
    stueck("Königinnenfarbe:", 50, 84, 70),
    stueck("Blau", 125, 84, 20),
    stueck("Königin zugesetzt am:", 50, 96, 90),
    stueck("01.05.2026", 145, 96, 45),

    stueck("Durchschau", 50, 120, 70, 14),
    stueck("Königin", 50, 140, 30),
    stueck("gesehen", 50, 148, 30),
    stueck("Brutwaben", 120, 140, 40),
    stueck("Sanftmut", 200, 140, 35),
    stueck("Bemerkung", 280, 140, 45),
    stueck("Durchschaudatum", 400, 140, 70),
    stueck("Ja", 55, 165, 10),
    stueck("-2", 130, 165, 10),
    stueck("4", 210, 165, 5),
    stueck("Brut", 280, 165, 18),
    stueck("schön", 300, 165, 22),
    stueck("06.10.2026", 410, 165, 45),
    stueck("Nein", 55, 180, 18),
    stueck("27.09.2026", 410, 180, 45),

    stueck("Fütterung", 50, 220, 60, 14),
    stueck("Datum", 50, 240, 30),
    stueck("Art", 150, 240, 20),
    stueck("Fütterung", 300, 240, 40), // Spaltenüberschrift, kein neuer Abschnitt
    stueck("Menge", 420, 240, 30),
    stueck("12.10.2026", 50, 255, 45),
    stueck("Bio Zucker (3:2)", 150, 255, 70),
    stueck("3,00 Liter", 420, 255, 40),
    stueck("02.10.2026", 50, 270, 45),
    stueck("Futterteig", 150, 270, 45),
    stueck("2,5 kg", 420, 270, 30),
    stueck("Summe", 50, 285, 30),
    stueck("5,5", 420, 285, 15),

    stueck("Varroabehandlungen", 50, 320, 110, 14),
    stueck("Datum", 50, 340, 30),
    stueck("Mittel", 150, 340, 30),
    stueck("Methode", 300, 340, 40),
    stueck("Menge", 420, 340, 30),
    stueck("15.12.2025", 50, 355, 45),
    stueck("Oxuvar 5,7 %", 150, 355, 60),
    stueck("Träufeln", 300, 355, 40),
    stueck("50 ml", 420, 355, 25),
    stueck("Seite 1", 50, 780, 30), // Fußzeile, fällt weg
  ];
}

test("Stockkarte aus Textstücken: Kopf und Durchschau", () => {
  const karte = parser.stockkarteLesen(beispielKarte(), "stock-7.pdf");
  assert.deepEqual(karte.warnungen, []);
  assert.equal(karte.quelle, "stock-7.pdf");
  assert.equal(karte.stocknummer, "7");
  assert.equal(karte.stand, "Wiese am Bach");
  assert.equal(karte.volkart, "Wirtschaftsvolk");
  assert.equal(karte.koeniginFarbe, "Blau");
  assert.equal(karte.koeniginZugesetzt, "2026-05-01");

  assert.equal(karte.durchschauen.length, 2);
  const [erste, zweite] = karte.durchschauen;
  assert.equal(erste.datum, "2026-10-06");
  assert.equal(erste.koeniginGesehen, true);
  assert.equal(erste.brutwaben, -2);
  assert.equal(erste.sanftmut, 4);
  assert.equal(erste.bemerkung, "Brut schön");
  assert.equal(zweite.datum, "2026-09-27");
  assert.equal(zweite.koeniginGesehen, false);
  assert.equal(zweite.brutwaben, null);
});

test("Stockkarte aus Textstücken: Tabellen, Summenzeile zählt nicht", () => {
  const karte = parser.stockkarteLesen(beispielKarte(), "stock-7.pdf");
  assert.deepEqual(karte.fuetterungen, [
    { datum: "2026-10-12", art: "Bio Zucker (3:2)", menge: 3, einheit: "Liter" },
    { datum: "2026-10-02", art: "Futterteig", menge: 2.5, einheit: "kg" },
  ]);
  assert.deepEqual(karte.behandlungen, [
    { datum: "2025-12-15", mittel: "Oxuvar 5,7 %", methode: "Träufeln", menge: 50, einheit: "ml", totenfall: null },
  ]);
  assert.deepEqual(karte.honigernten, []);
  assert.deepEqual(karte.varroakontrollen, []);
});

test("Keine Stockkarte: Warnung statt Fehler", () => {
  const karte = parser.stockkarteLesen([stueck("Rechnung Nr. 4711", 50, 100, 80)], "falsch.pdf");
  assert.match(karte.warnungen.join(" "), /Keine Stocknummer/);
  assert.equal(karte.durchschauen.length, 0);
});

// --- Plan ---------------------------------------------------------------------------

function leereKarte(teile = {}) {
  return {
    quelle: "x.pdf",
    stocknummer: "7",
    stand: "",
    volkart: "",
    koeniginFarbe: "",
    koeniginZeichen: "",
    zuchtbuchnummer: "",
    koeniginZugesetzt: "",
    durchschauen: [],
    honigernten: [],
    fuetterungen: [],
    varroakontrollen: [],
    behandlungen: [],
    warnungen: [],
    ...teile,
  };
}

const durchschau = {
  datum: "2026-10-06",
  koeniginGesehen: true,
  ausgebauteWaben: 2,
  futterwaben: -1,
  brutwaben: -3,
  mittelwaende: 1,
  schwarmstimmung: 5,
  sanftmut: 4,
  wabensitz: 1,
  volksstaerke: 3,
  brut: null,
  wirrbau: 3,
  totaleBrutentnahme: true,
  bemerkung: "Alles ruhig",
};

test("Bewertung 1–5 wird zur Note 6 − Wert", () => {
  assert.equal(plan.noteAusBeeInTouch(5), 1);
  assert.equal(plan.noteAusBeeInTouch(1), 5);
  assert.equal(plan.noteAusBeeInTouch(2.5), 3.5);
  assert.equal(plan.noteAusBeeInTouch(0), undefined);
  assert.equal(plan.noteAusBeeInTouch(6), undefined);
  assert.equal(plan.noteAusBeeInTouch(null), undefined);
});

test("Durchschau: Noten, gegebene Waben und Entnommenes in der Notiz", () => {
  const { eintraege } = plan.planErstellen(leereKarte({ durchschauen: [durchschau] }), plan.STANDARD_OPTIONEN);
  assert.equal(eintraege.length, 1);
  const [eintrag] = eintraege;
  assert.equal(eintrag.art, "durchschau");
  assert.equal(eintrag.uhrzeit, "12:00");
  assert.match(eintrag.sendungId, /^bit-durchschau-2026-10-06-[0-9a-z]+$/);
  assert.equal(eintrag.kurz, "Durchschau: Alles ruhig");
  assert.deepEqual(eintrag.felder, {
    koeniginGesehen: true,
    leerwaben: 2,
    mittelwaende: 1,
    volksstaerkeEinschaetzung: 3,
    sanftmut: 2,
    schwarmtrieb: 1,
    wabensitz: 5,
    notizen: "Alles ruhig\nTotale Brutentnahme.\nEntnommen: 1 Futterwabe, 3 Brutwaben.\nWirrbau: Wertung 3 von 5 (5 = kein Wirrbau).",
  });
});

test("Futterart aus dem Namen", () => {
  assert.equal(plan.fuetterungsArtAus("Bio Zucker (3:2)"), "ZUCKERWASSER_3_2");
  assert.equal(plan.fuetterungsArtAus("Zucker (2 : 1)"), "ZUCKERWASSER_2_1");
  assert.equal(plan.fuetterungsArtAus("Zuckerwasser (1:1)"), "ZUCKERWASSER_1_1");
  assert.equal(plan.fuetterungsArtAus("Zucker (0,7:1)"), "ZUCKERWASSER_07_1");
  assert.equal(plan.fuetterungsArtAus("Apiinvert"), "INVERTZUCKERSIRUP");
  assert.equal(plan.fuetterungsArtAus("Weizenstärkesirup"), "WEIZENSIRUP");
  assert.equal(plan.fuetterungsArtAus("Eiweiß-Futterteig"), "EIWEISSFUTTERTEIG");
  assert.equal(plan.fuetterungsArtAus("Apifonda Futterteig"), "FUTTERTEIG");
  assert.equal(plan.fuetterungsArtAus("Honig"), "SONSTIGE");
});

test("Fütterung: Menge und Einheit in die Felder, Futtername als Notiz", () => {
  const fuetterungen = [
    { datum: "2026-10-12", art: "Bio Zucker (3:2)", menge: 3, einheit: "Liter" },
    { datum: "2026-10-11", art: "Futterteig", menge: 500, einheit: "g" },
    { datum: "2026-10-10", art: "Apiinvert", menge: 2, einheit: "Eimer" },
    { datum: "2026-10-09", art: "Honig", menge: 1, einheit: "kg" },
  ];
  const { eintraege } = plan.planErstellen(leereKarte({ fuetterungen }), plan.STANDARD_OPTIONEN);
  const felder = Object.fromEntries(eintraege.map((e) => [e.datum, e.felder]));
  assert.deepEqual(felder["2026-10-12"], { fuetterungArt: "ZUCKERWASSER_3_2", fuetterungMenge: 3, fuetterungEinheit: "LITER", notizen: "Futter: Bio Zucker (3:2)." });
  assert.deepEqual(felder["2026-10-11"], { fuetterungArt: "FUTTERTEIG", fuetterungMenge: 0.5, fuetterungEinheit: "KG", notizen: "Futter: Futterteig." });
  // Unbekannte Einheit: Menge bleibt in der Notiz.
  assert.deepEqual(felder["2026-10-10"], { fuetterungArt: "INVERTZUCKERSIRUP", notizen: "Fütterung: Apiinvert, 2 Eimer." });
  // Sonstiges Futter: Name und Menge in der Notiz, damit nichts verloren geht.
  assert.equal(felder["2026-10-09"].notizen, "Fütterung: Honig, 1 kg.");
  assert.equal(felder["2026-10-09"].fuetterungEinheit, "KG");
});

test("Gleiche Zeilen am selben Tag bekommen eigene Kennung und Uhrzeit", () => {
  const zeile = { datum: "2026-10-12", art: "Bio Zucker (1:1)", menge: 4.5, einheit: "Liter" };
  const karte = leereKarte({ fuetterungen: [zeile, { ...zeile }] });
  const { eintraege } = plan.planErstellen(karte, plan.STANDARD_OPTIONEN);
  const ids = eintraege.map((e) => e.sendungId);
  assert.equal(new Set(ids).size, 2);
  assert.ok(ids.some((id) => id.endsWith("-1")));
  assert.deepEqual(eintraege.map((e) => e.uhrzeit), ["12:41", "12:40"]);

  // Ein zweiter Import derselben Karte ergibt dieselben Kennungen.
  assert.deepEqual(plan.planErstellen(karte, plan.STANDARD_OPTIONEN).eintraege.map((e) => e.sendungId), ids);
});

test("Honigernte ohne Menge wird übersprungen, Varroakontrolle als Gemülldiagnose", () => {
  const karte = leereKarte({
    honigernten: [
      { datum: "2026-07-16", wassergehalt: 0, sorte: "Sommerhonig", mengeKg: 0 },
      { datum: "2026-05-23", wassergehalt: 17.5, sorte: "Frühlingshonig aus dem Garten", mengeKg: 12 },
    ],
    varroakontrollen: [{ datum: "2026-08-01", milbenfall: "", anzahl: 21, kontrolltage: 7, proTag: 3 }],
  });
  const ergebnis = plan.planErstellen(karte, plan.STANDARD_OPTIONEN);
  assert.deepEqual(ergebnis.uebersprungen, ["Honigernte 16.07.2026 (Sommerhonig): keine Menge eingetragen"]);
  const honig = ergebnis.eintraege.find((e) => e.art === "honigernte");
  assert.deepEqual(honig.felder, { honigGeerntet: true, honigart: "Frühlingshonig aus d", honigertragKg: 12, notizen: "Wassergehalt: 17,5 %." });
  const kontrolle = ergebnis.eintraege.find((e) => e.art === "varroakontrolle");
  assert.equal(kontrolle.felder.varroaZaehlweise, "GEMUELLDIAGNOSE");
  assert.equal(kontrolle.felder.varroaAnzahl, 21);
  assert.equal(kontrolle.felder.varroaGemuellTage, 7);
  // Neueste zuerst.
  assert.deepEqual(ergebnis.eintraege.map((e) => e.datum), ["2026-08-01", "2026-05-23"]);
});

test("Behandlungen: TBE wird Verfahren, ohne Mittel übersprungen, fehlende Menge markiert", () => {
  const karte = leereKarte({
    behandlungen: [
      { datum: "2026-07-20", mittel: "", methode: "TBE", menge: null, einheit: "", totenfall: null },
      { datum: "2026-07-21", mittel: "", methode: "Träufeln", menge: 50, einheit: "ml", totenfall: null },
      { datum: "2025-12-15", mittel: "Oxuvar", methode: "Träufeln", menge: null, einheit: "", totenfall: null },
    ],
  });
  const ergebnis = plan.planErstellen(karte, plan.STANDARD_OPTIONEN);
  assert.equal(ergebnis.verfahren.length, 1);
  assert.match(ergebnis.verfahren[0].schluessel, /^bit-tbe-2026-07-20-/);
  assert.deepEqual(ergebnis.uebersprungen, ["Behandlung 21.07.2026: kein Mittel angegeben"]);
  assert.equal(ergebnis.behandlungen.length, 1);
  assert.equal(ergebnis.behandlungen[0].menge, 0);
  assert.equal(ergebnis.behandlungen[0].einheit, "ml");
  assert.equal(ergebnis.behandlungen[0].mengeFehlt, true);
  assert.equal(plan.istBrutentnahme({ methode: "Totale Brutentnahme" }), true);
  assert.equal(plan.istBrutentnahme({ methode: "Teilbrutentnahme" }), false);
  assert.equal(plan.mittelSchluessel("  Varroxal   ad us. vet "), "varroxal ad us. vet");
});

test("Königin und abgewählte Teile", () => {
  const karte = leereKarte({ koeniginFarbe: "Weiß", zuchtbuchnummer: "", koeniginZugesetzt: "2026-09-27", durchschauen: [durchschau] });
  assert.deepEqual(plan.planErstellen(karte, plan.STANDARD_OPTIONEN).koenigin, {
    kennung: "Stock 7",
    zuchtbuchnummer: "",
    zeichenFarbe: "weiß",
    zugesetzt: "2026-09-27",
  });
  const nichts = Object.fromEntries(Object.keys(plan.STANDARD_OPTIONEN).map((name) => [name, false]));
  const leer = plan.planErstellen(karte, nichts);
  assert.deepEqual(leer, { eintraege: [], behandlungen: [], verfahren: [], koenigin: null, uebersprungen: [] });
});

// --- Echte PDF (optional) ---------------------------------------------------------------

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PDF = process.env.BIT_STOCKKARTE || path.join(WEB, "tests/daten/Stockkarte.pdf");

test("Echte Stockkarte aus BeeInTouch", { skip: existsSync(PDF) ? false : `keine PDF unter ${PDF}` }, async () => {
  const { pdfTextStuecke } = await import("./pdf-text.mjs");
  const karte = parser.stockkarteLesen(await pdfTextStuecke(PDF), path.basename(PDF));
  assert.deepEqual(karte.warnungen, []);
  assert.ok(karte.stocknummer);
  const alle = [...karte.durchschauen, ...karte.honigernten, ...karte.fuetterungen, ...karte.varroakontrollen, ...karte.behandlungen];
  assert.ok(alle.length > 0);
  for (const zeile of alle) assert.match(zeile.datum, /^\d{4}-\d{2}-\d{2}$/);
  for (const d of karte.durchschauen) {
    for (const wert of [d.schwarmstimmung, d.sanftmut, d.wabensitz, d.volksstaerke, d.brut, d.wirrbau]) {
      assert.ok(wert === null || (wert >= 1 && wert <= 5), `Bewertung ${wert} am ${d.datum}`);
    }
  }

  const ergebnis = plan.planErstellen(karte, plan.STANDARD_OPTIONEN);
  const ids = [...ergebnis.eintraege.map((e) => e.sendungId), ...ergebnis.behandlungen.map((b) => b.schluessel), ...ergebnis.verfahren.map((v) => v.schluessel)];
  assert.equal(new Set(ids).size, ids.length, "Kennungen sind eindeutig");
  assert.deepEqual(plan.planErstellen(karte, plan.STANDARD_OPTIONEN), ergebnis, "zweiter Lauf ergibt denselben Plan");
  // Was nicht übernommen wird, steht in der Liste der übersprungenen Zeilen.
  const behandelt = ergebnis.behandlungen.length + ergebnis.verfahren.length;
  const ohneMittel = ergebnis.uebersprungen.filter((zeile) => zeile.startsWith("Behandlung")).length;
  assert.equal(behandelt + ohneMittel, karte.behandlungen.length);
});
