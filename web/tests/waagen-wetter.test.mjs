// Wolf-Waagen (lib/wolf-waagen.ts) und Open-Meteo (lib/wetter.ts). Netzwerk wird
// durch ein eigenes fetch ersetzt, es geht keine Anfrage nach außen.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { laden } from "./load.mjs";

const wolf = await laden("src/lib/wolf-waagen.ts");
const wetter = await laden("src/lib/wetter.ts");

const echtesFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = echtesFetch;
});

// Ersetzt fetch durch eine Liste von Antworten und merkt sich die Anfragen.
function fetchErsetzen(antworten) {
  const anfragen = [];
  globalThis.fetch = async (adresse, optionen = {}) => {
    anfragen.push({ adresse: String(adresse), optionen });
    const naechste = antworten.shift();
    if (!naechste) throw new Error(`Unerwartete Anfrage: ${adresse}`);
    return naechste;
  };
  return anfragen;
}

function antwort(text, { status = 200, typ = "application/json", cookies = [] } = {}) {
  const kopf = new Headers({ "content-type": typ });
  for (const cookie of cookies) kopf.append("set-cookie", cookie);
  return new Response(text, { status, headers: kopf });
}

const STUNDE = 3_600_000;
const START = Date.UTC(2026, 10, 16, 0, 0, 0);

test("Wolf-Reihen: Punkte je Index, kleine Gewichte und leere Zeilen fallen weg", () => {
  const daten = {
    pointStart: START,
    pointInterval: STUNDE,
    series: [
      { id: "weight", values: [42.5, 0.3, null, 43] },
      { id: "temperature", values: [5.5, 6, null, "x"] },
      { id: "temperature_range", values: [[3, 8], null, null, [1, 2]] },
      { id: "yield", values: [0.2, -0.1, null, 0] },
      { id: "humidity", values: [80] },
      { id: "rain", values: [0] },
    ],
  };
  const punkte = wolf.wolfReihenLesen(daten);
  assert.equal(punkte.length, 3);
  assert.deepEqual(punkte[0], {
    index: 0,
    zeitpunkt: new Date(START),
    gewichtKg: 42.5,
    ertragKg: 0.2,
    temperaturC: 5.5,
    temperaturMinC: 3,
    temperaturMaxC: 8,
    feuchteProzent: 80,
    regenMm: 0,
    windKmh: null,
  });
  // 0,3 kg ist keine Gewichtsmessung, die Temperatur bleibt.
  assert.equal(punkte[1].gewichtKg, null);
  assert.equal(punkte[1].temperaturC, 6);
  assert.equal(punkte[2].index, 3);
  assert.deepEqual(punkte[2].zeitpunkt, new Date(START + 3 * STUNDE));
  assert.equal(punkte[2].temperaturC, null);
});

test("Wolf: leere Zeiträume und unerwartete Antworten", () => {
  assert.equal(wolf.wolfHatDaten({ pointStart: START, series: [{ id: "weight", values: [] }] }), true);
  assert.equal(wolf.wolfHatDaten({ series: [] }), false);
  assert.equal(wolf.wolfHatDaten(null), false);
  assert.throws(() => wolf.wolfReihenLesen({ pointStart: START, pointInterval: 0, series: [] }), /unerwartete Daten/);
  assert.throws(() => wolf.wolfReihenLesen({ pointStart: START, pointInterval: STUNDE, series: [{ id: "temperature", values: [] }] }), /keine Gewichtsdaten/);
});

test("Wolf: Messadresse und Token aus der Login-Seite", () => {
  const adresse = new URL(wolf.wolfMessAdresse("G2/MJ 0V", "hour", new Date(START), new Date(START + STUNDE)));
  assert.equal(adresse.origin + adresse.pathname, `${wolf.WOLF_BASIS}/graph/stock/G2%2FMJ%200V`);
  assert.equal(adresse.searchParams.get("interval"), "hour");
  assert.equal(adresse.searchParams.get("start"), String(START));
  assert.equal(adresse.searchParams.get("end"), String(START + STUNDE));

  assert.equal(wolf.tokenAusSeite('<meta name="csrf-token" content="abc123">'), "abc123");
  assert.equal(wolf.tokenAusSeite("<meta content='xyz' name='csrf-token'>"), "xyz");
  assert.equal(wolf.tokenAusSeite('<div data-page="{&quot;csrf&quot;:&quot;Tok+en/=&quot;}">'), "Tok+en/=");
  assert.equal(wolf.tokenAusSeite("<html></html>"), null);
});

test("Wolf-Anmeldung schickt Token und Cookies und merkt sich die Sitzung", async () => {
  const anfragen = fetchErsetzen([
    antwort('<meta name="csrf-token" content="tok">', { typ: "text/html", cookies: ["wolf_session=s1; path=/; HttpOnly", "XSRF-TOKEN=x%3D1; path=/"] }),
    antwort("", { status: 302, cookies: ["wolf_session=s2; path=/"] }),
  ]);
  const sitzung = await wolf.wolfAnmelden("imker@example.org", "geheim");
  assert.equal(anfragen[0].adresse, `${wolf.WOLF_BASIS}/login`);
  assert.equal(anfragen[1].adresse, `${wolf.WOLF_BASIS}/public/login`);
  assert.equal(anfragen[1].optionen.method, "POST");
  assert.equal(anfragen[1].optionen.headers["X-CSRF-TOKEN"], "tok");
  assert.match(anfragen[1].optionen.headers.Cookie, /wolf_session=s1/);
  assert.deepEqual(JSON.parse(anfragen[1].optionen.body), { email: "imker@example.org", password: "geheim", remember: false });
  assert.equal(sitzung.cookies.get("wolf_session"), "s2");
});

test("Wolf-Anmeldung: Ablehnung und fehlendes Token, ohne das Passwort zu nennen", async () => {
  fetchErsetzen([antwort("<html></html>", { typ: "text/html" })]);
  await assert.rejects(wolf.wolfAnmelden("a@b.de", "geheim"), /Token nicht erhalten/);

  fetchErsetzen([antwort("", { typ: "text/html", cookies: ["XSRF-TOKEN=abc%3D"] }), antwort("{}", { status: 422 })]);
  await assert.rejects(wolf.wolfAnmelden("a@b.de", "geheim"), (fehler) => {
    assert.match(fehler.message, /lehnt die Zugangsdaten ab/);
    assert.doesNotMatch(fehler.message, /geheim/);
    return true;
  });
});

test("Wolf-Abruf erkennt eine abgelaufene Sitzung", async () => {
  const sitzung = { cookies: new Map([["wolf_session", "s"]]) };
  fetchErsetzen([antwort('{"ok":1}')]);
  assert.deepEqual(await wolf.wolfDatenHolen(sitzung, "https://example.invalid/a"), { ok: 1 });

  for (const fall of [{ status: 401 }, { status: 419 }, { status: 302 }, { status: 200, typ: "text/html" }]) {
    fetchErsetzen([antwort("", fall)]);
    await assert.rejects(wolf.wolfDatenHolen(sitzung, "https://example.invalid/a"), wolf.WolfSitzungAbgelaufen, JSON.stringify(fall));
  }
  fetchErsetzen([antwort("", { status: 500 })]);
  await assert.rejects(wolf.wolfDatenHolen(sitzung, "https://example.invalid/a"), /HTTP 500/);
});

test("Open-Meteo: Tagesmittel lesen, Lücken überspringen", () => {
  const tage = wetter.wetterLesen({ daily: { time: ["2026-03-01", "2026-03-02", "2026-03-03"], temperature_2m_mean: [4.2, null, -1] } });
  assert.deepEqual(tage, [
    { tag: "2026-03-01", mittelC: 4.2 },
    { tag: "2026-03-03", mittelC: -1 },
  ]);
  assert.throws(() => wetter.wetterLesen({}), /unerwartete Daten/);
  assert.throws(() => wetter.wetterLesen({ daily: { time: [] } }), /unerwartete Daten/);
});

test("Open-Meteo: Anfrage mit Koordinaten und Zeitraum", async () => {
  const anfragen = fetchErsetzen([antwort(JSON.stringify({ daily: { time: ["2026-01-01"], temperature_2m_mean: [1.5] } }))]);
  assert.deepEqual(await wetter.wetterHolen(50.1, 9.2, "2026-01-01", "2026-01-31"), [{ tag: "2026-01-01", mittelC: 1.5 }]);
  const adresse = new URL(anfragen[0].adresse);
  assert.equal(adresse.hostname, "archive-api.open-meteo.com");
  assert.equal(adresse.searchParams.get("latitude"), "50.1");
  assert.equal(adresse.searchParams.get("longitude"), "9.2");
  assert.equal(adresse.searchParams.get("start_date"), "2026-01-01");
  assert.equal(adresse.searchParams.get("end_date"), "2026-01-31");
  assert.equal(adresse.searchParams.get("daily"), "temperature_2m_mean");

  fetchErsetzen([antwort("", { status: 429 })]);
  await assert.rejects(wetter.wetterHolen(50, 9, "2026-01-01", "2026-01-02"), /HTTP 429/);
});
