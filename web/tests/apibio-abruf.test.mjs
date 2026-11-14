// Anfragen an APIBIO (lib/apibio/abruf.ts) mit nachgebautem fetch: Adresse,
// Schlüssel und jede Fehlerantwort aus dem Vertrag.
import assert from "node:assert/strict";
import { test } from "node:test";
import { laden } from "./load.mjs";

const abruf = await laden("src/lib/apibio/abruf.ts");
const SCHLUESSEL = `apibio_${"a".repeat(43)}`;

function antwort(status, inhalt, kopf = {}) {
  return async () => new Response(inhalt === undefined ? null : JSON.stringify(inhalt), { status, headers: { "content-type": "application/json", ...kopf } });
}

test("Adresse: nur HTTPS, außer localhost", () => {
  assert.deepEqual(abruf.adressePruefen("https://apibio.example.de/"), { adresse: "https://apibio.example.de" });
  assert.deepEqual(abruf.adressePruefen("http://localhost:3001"), { adresse: "http://localhost:3001" });
  assert.deepEqual(abruf.adressePruefen("http://127.0.0.1:3001/"), { adresse: "http://127.0.0.1:3001" });
  assert.ok("fehler" in abruf.adressePruefen("http://apibio.example.de"));
  assert.ok("fehler" in abruf.adressePruefen("apibio.example.de"));
  assert.ok("fehler" in abruf.adressePruefen("https://nutzer:pw@apibio.example.de"));
});

test("Schlüssel: apibio_ und 43 Zeichen", () => {
  assert.equal(abruf.schluesselPruefen(SCHLUESSEL), true);
  assert.equal(abruf.schluesselPruefen(` ${SCHLUESSEL} `), true);
  assert.equal(abruf.schluesselPruefen("apibio_kurz"), false);
  assert.equal(abruf.schluesselPruefen(`falsch_${"a".repeat(43)}`), false);
});

test("Anfrage: Kopf, Methode, keine Weiterleitung", async () => {
  let gesehen;
  const holen = async (url, optionen) => {
    gesehen = { url, optionen };
    return new Response(JSON.stringify({ results: [] }), { status: 200 });
  };
  const ergebnis = await abruf.apibioAnfrage("https://apibio.example.de", SCHLUESSEL, "POST", "sites", { sites: [] }, holen);
  assert.equal(ergebnis.ok, true);
  assert.equal(gesehen.url, "https://apibio.example.de/api/v1/sites");
  assert.equal(gesehen.optionen.method, "POST");
  assert.equal(gesehen.optionen.redirect, "manual");
  assert.equal(gesehen.optionen.headers.authorization, `Bearer ${SCHLUESSEL}`);
  assert.equal(gesehen.optionen.body, JSON.stringify({ sites: [] }));
});

test("Datei: multipart ohne eigenen Content-Type", async () => {
  let gesehen;
  const holen = async (url, optionen) => {
    gesehen = optionen;
    return new Response(JSON.stringify({ result: "created", documentId: "d1" }), { status: 200 });
  };
  const formular = new FormData();
  formular.append("file", new Blob(["%PDF-1.4"], { type: "application/pdf" }), "Stockkarte.pdf");
  formular.append("sourceId", "volk-1");
  const ergebnis = await abruf.apibioAnfrage("https://x.de", SCHLUESSEL, "POST", "inspection-documents", formular, holen);
  assert.deepEqual(ergebnis, { ok: true, daten: { result: "created", documentId: "d1" } });
  assert.equal(gesehen.body, formular);
  assert.equal("content-type" in gesehen.headers, false, "fetch setzt den Content-Type samt Trennzeichen selbst");
  assert.equal(gesehen.headers.authorization, `Bearer ${SCHLUESSEL}`);
});

test("401 und 403: aufhören, Schlüssel nie im Text", async () => {
  const ungueltig = await abruf.apibioAnfrage("https://x.de", SCHLUESSEL, "GET", "status", undefined, antwort(401, { error: "Schlüssel unbekannt." }));
  assert.equal(ungueltig.folge, "aufhoeren");
  assert.match(ungueltig.text, /neuen erstellen/);
  assert.equal(ungueltig.text.includes(SCHLUESSEL), false);
  const gesperrt = await abruf.apibioAnfrage("https://x.de", SCHLUESSEL, "GET", "status", undefined, antwort(403, { error: "Der Zugang ist gesperrt." }));
  assert.equal(gesperrt.folge, "aufhoeren");
  assert.equal(gesperrt.text, "Der Zugang ist gesperrt.");
});

test("413 teilen, 422 Programmfehler, 429 mit Wartezeit, 5xx und ohne Netz später", async () => {
  assert.equal((await abruf.apibioAnfrage("https://x.de", SCHLUESSEL, "POST", "sites", {}, antwort(413))).folge, "teilen");
  const kaputt = await abruf.apibioAnfrage("https://x.de", SCHLUESSEL, "POST", "sites", {}, antwort(422, { error: "Kein JSON." }));
  assert.equal(kaputt.folge, "fehler");
  assert.equal(kaputt.text, "Kein JSON.");
  const zuViel = await abruf.apibioAnfrage("https://x.de", SCHLUESSEL, "POST", "sites", {}, antwort(429, { error: "…" }, { "retry-after": "17" }));
  assert.equal(zuViel.folge, "nochmal");
  assert.equal(zuViel.wartenSekunden, 17);
  assert.equal((await abruf.apibioAnfrage("https://x.de", SCHLUESSEL, "POST", "sites", {}, antwort(503))).folge, "nochmal");
  const ohneNetz = await abruf.apibioAnfrage("https://x.de", SCHLUESSEL, "GET", "status", undefined, async () => {
    throw new TypeError("fetch failed");
  });
  assert.equal(ohneNetz.folge, "nochmal");
  assert.equal(ohneNetz.status, null);
});

test("Weiterleitung wird nicht verfolgt", async () => {
  const umgeleitet = await abruf.apibioAnfrage("https://x.de", SCHLUESSEL, "GET", "status", undefined, antwort(302, undefined, { location: "https://anders.de" }));
  assert.equal(umgeleitet.ok, false);
  assert.match(umgeleitet.text, /umgeleitet/);
});
