// Test der Schnittstelle zur APIBIO Verwaltung gegen deren laufende lokale
// Demo, mit dem echten Code der Imkereiverwaltung (lib/apibio/) und der
// lokalen Datenbank. Spielt die Fälle des Vertrags durch:
// anlegen, zweimal senden ohne Doppeltes, ändern, löschen (withdrawn),
// abgelehnte Zeile, falscher Schlüssel (401, gesperrt).
//
//   APIBIO Verwaltung:   node scripts/start-local.mjs demo   (Port 3001)
//                        npm run api-test                     (legt den Testschlüssel ab)
//   hier:                node scripts/start-local.mjs dev    (Datenbank 5434)
//                        npm run apibio-test
//
// Der Schlüssel kommt aus ../../apibio_goods_flow/web/.local-db/api-test-key
// (oder APIBIO_SCHLUESSEL_DATEI) und wird nie ausgegeben. Setzt vorher die
// lokalen Testdaten neu (scripts/testdaten-lokal.mjs) und entfernt in der
// APIBIO-Demo alles mit sourceId "lokal-…" des Demo-Mitglieds. Nur lokal.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const APIBIO_ADRESSE = process.env.APIBIO_ADRESSE || "http://localhost:3001";
const APIBIO_DB = process.env.APIBIO_DATABASE_URL || "postgresql://postgres:local@127.0.0.1:5433/apibio_goods_flow_demo";
const SCHLUESSEL_DATEI = process.env.APIBIO_SCHLUESSEL_DATEI || path.join(WEB, "..", "..", "apibio_goods_flow", "web", ".local-db", "api-test-key");
const LOKAL_DB = "postgresql://postgres:lokal@127.0.0.1:5434/imkereiverwaltung";
const MITGLIED = "mitglied@demo.test";

if (!existsSync(SCHLUESSEL_DATEI)) {
  console.error(`Kein Testschlüssel in ${SCHLUESSEL_DATEI}. In der APIBIO Verwaltung erst "npm run api-test" ausführen.`);
  process.exit(2);
}
const schluessel = readFileSync(SCHLUESSEL_DATEI, "utf8").trim();
process.env.DATABASE_URL = `${LOKAL_DB}?schema=public`;
process.env.ANMELDUNG_GEHEIMNIS = readFileSync(path.join(WEB, ".local-db", "geheimnis"), "utf8").trim();

// Frische Testdaten in der lokalen Datenbank.
execFileSync(process.execPath, [path.join(WEB, "scripts", "testdaten-lokal.mjs")], { stdio: "inherit", env: process.env });

// In der APIBIO-Demo: alte Zeilen dieses Tests entfernen.
const apibio = new pg.Client({ connectionString: APIBIO_DB });
try {
  await apibio.connect();
} catch {
  console.error("Keine APIBIO-Demo-Datenbank auf Port 5433. Erst dort starten: node scripts/start-local.mjs demo");
  process.exit(2);
}
const mitglied = (await apibio.query('SELECT id FROM "User" WHERE email = $1', [MITGLIED])).rows[0]?.id;
if (!mitglied) {
  console.error(`${MITGLIED} fehlt: ist das die Demo-Datenbank der APIBIO Verwaltung?`);
  process.exit(2);
}
await apibio.query(`DELETE FROM "ReportProposal" WHERE "userId" = $1 AND "sourceId" LIKE 'lokal-%'`, [mitglied]);
await apibio.query(`DELETE FROM "Site" WHERE "userId" = $1 AND "sourceId" LIKE 'lokal-%'`, [mitglied]);
// Stockkarten dieses Tests samt Dateien (wie npm run api-test in der APIBIO Verwaltung).
const alteKarten = await apibio.query(`DELETE FROM "InspectionDocument" WHERE "submissionId" LIKE 'stockcard:lokal-%' RETURNING "fileName"`);
const APIBIO_UPLOADS = path.join(path.dirname(SCHLUESSEL_DATEI), "..", "uploads-demo", "inspection-documents");
for (const { fileName } of alteKarten.rows) await rm(path.join(APIBIO_UPLOADS, fileName), { force: true });

// Den echten Code der App laden (wie tests/load.mjs).
const { createJiti } = await import("jiti");
const jiti = createJiti(import.meta.url, { fsCache: false, jsx: { runtime: "automatic" }, alias: { "@": path.join(WEB, "src") } });
const laden = (datei) => jiti.import(path.join(WEB, datei));
const { verschluesseln } = await laden("src/lib/geheim.ts");
const { mitSchema, basisPrisma } = await laden("src/lib/prisma.ts");
const { apibioSenden, apibioStatusAbrufen } = await laden("src/lib/apibio/senden.ts");
const { stockkartenSenden } = await laden("src/lib/apibio/stockkarten.ts");
const imSchema = (ablauf) => mitSchema("public", ablauf);

let fehler = 0;
function pruefe(text, ok, detail = "") {
  console.log(`${ok ? "ok    " : "FEHLER"} ${text}${ok || !detail ? "" : `  -> ${detail}`}`);
  if (!ok) fehler += 1;
}
const ergebnisVon = (bericht, quelleId) => bericht.ergebnisse.find((zeile) => zeile.quelleId === quelleId)?.ergebnis;

async function verbindungSetzen(wert) {
  const daten = { adresse: APIBIO_ADRESSE, schluesselVerschluesselt: verschluesseln(wert), schluesselEnde: wert.slice(-4), automatisch: false, gesperrt: false, letzterFehler: null };
  await basisPrisma.apibioEinstellung.upsert({ where: { id: "standard" }, create: { id: "standard", ...daten }, update: daten });
}

// Läuft der Test der APIBIO Verwaltung direkt davor, ist die Grenze von 60
// Anfragen je Minute erreicht: warten, bis APIBIO wieder annimmt.
for (let versuch = 0; versuch < 3; versuch++) {
  const antwort = await fetch(`${APIBIO_ADRESSE}/api/v1/status`, { headers: { authorization: `Bearer ${schluessel}` } });
  if (antwort.status !== 429) break;
  const sekunden = Number(antwort.headers.get("retry-after")) || 60;
  console.log(`APIBIO nimmt gerade keine Anfragen an (429), warte ${sekunden} s ...`);
  await new Promise((weiter) => setTimeout(weiter, (sekunden + 1) * 1000));
}

await basisPrisma.apibioUebertragung.deleteMany({});
await verbindungSetzen(schluessel);

// 1. Verbindung
const status = await imSchema(apibioStatusAbrufen);
pruefe("Status: Verbindung steht", "status" in status, status.fehler);
const organisch = "status" in status && status.status.organic.status === "ORGANIC";

// 2. Erstes Senden
const erster = await imSchema(apibioSenden);
pruefe("Erstes Senden ohne Fehler", !erster.fehler, erster.fehler ?? "");
pruefe("Bienenstand angelegt", ["created", "updated"].includes(ergebnisVon(erster, "lokal-stand-1")), ergebnisVon(erster, "lokal-stand-1"));
pruefe("Wanderstand angelegt", ["created", "updated"].includes(ergebnisVon(erster, "lokal-stand-2")), ergebnisVon(erster, "lokal-stand-2"));
pruefe("Lager angelegt", ["created", "updated"].includes(ergebnisVon(erster, "lokal-lager-1")), ergebnisVon(erster, "lokal-lager-1"));
pruefe("Bio-Ernte als Vorschlag", ergebnisVon(erster, "lokal-ernte-1") === "proposed", ergebnisVon(erster, "lokal-ernte-1"));
pruefe("Wachs-Ernte als Vorschlag", ergebnisVon(erster, "lokal-ernte-3") === "proposed", ergebnisVon(erster, "lokal-ernte-3"));
pruefe(
  `Konventionelle Ernte ${organisch ? "abgelehnt (Bio-Imker)" : "als Vorschlag"}`,
  ergebnisVon(erster, "lokal-ernte-2") === (organisch ? "rejected" : "proposed"),
  ergebnisVon(erster, "lokal-ernte-2"),
);
pruefe("Met (kennt APIBIO nicht) nicht gesendet", !ergebnisVon(erster, "lokal-ernte-4"), ergebnisVon(erster, "lokal-ernte-4"));
pruefe("Abfüllung als Vorschlag", ergebnisVon(erster, "lokal-abf-glas500") === "proposed", ergebnisVon(erster, "lokal-abf-glas500"));
const vorschlag = (await apibio.query(`SELECT data FROM "ReportProposal" WHERE "userId" = $1 AND "sourceId" = 'lokal-abf-glas500'`, [mitglied])).rows[0];
pruefe("Schwund kommt als lossKg an", JSON.stringify(vorschlag?.data ?? {}).includes("0.2"), JSON.stringify(vorschlag?.data ?? null));

// 3. Zweites Senden: nichts Neues
const zweiter = await imSchema(apibioSenden);
pruefe("Zweites Senden schickt nichts", !zweiter.fehler && zweiter.ergebnisse.length === 0, `${zweiter.ergebnisse.length} Zeilen`);

// 4. Ändern und Löschen
await basisPrisma.erzeugnisBuchung.update({ where: { id: "lokal-ernte-1" }, data: { menge: 19.5 } });
await basisPrisma.erzeugnisBuchung.delete({ where: { id: "lokal-ernte-3" } });
const dritter = await imSchema(apibioSenden);
pruefe("Geänderte Ernte: offener Vorschlag geändert", ergebnisVon(dritter, "lokal-ernte-1") === "updated", ergebnisVon(dritter, "lokal-ernte-1"));
pruefe("Gelöschte Ernte zurückgezogen", ergebnisVon(dritter, "lokal-ernte-3") === "withdrawn", ergebnisVon(dritter, "lokal-ernte-3"));
pruefe("Sonst nichts gesendet", dritter.ergebnisse.length === 2, `${dritter.ergebnisse.length} Zeilen`);

// 5. Stockkarten an die Kontrolle
const kontrolle = "status" in status ? status.status.inspection : null;
pruefe("Status: laufende Kontrolle nimmt Unterlagen an", kontrolle?.acceptsDocuments === true, JSON.stringify(kontrolle));
const karten = await imSchema(stockkartenSenden);
const karteVon = (bericht, volkId) => bericht.ergebnisse.find((zeile) => zeile.volkId === volkId)?.ergebnis;
pruefe("Stockkarten ohne Fehler geschickt", !karten.fehler, karten.fehler ?? "");
pruefe("Stockkarte Volk 1 angekommen", karteVon(karten, "lokal-volk-1") === "created", karteVon(karten, "lokal-volk-1"));
pruefe("Stockkarte Volk 2 und Ableger angekommen", karteVon(karten, "lokal-volk-2") === "created" && karteVon(karten, "lokal-volk-3") === "created");
const gespeichert = await apibio.query(`SELECT "contentType", note FROM "InspectionDocument" WHERE "submissionId" LIKE 'stockcard:lokal-%' ORDER BY note`);
pruefe("Bei APIBIO als PDF mit Notiz", gespeichert.rowCount === 3 && gespeichert.rows.every((zeile) => zeile.contentType === "application/pdf" && / · .*seit /.test(zeile.note ?? "")), JSON.stringify(gespeichert.rows));
const nochmal = await imSchema(stockkartenSenden);
pruefe("Zweites Schicken ohne Änderung schickt nichts", !nochmal.fehler && nochmal.ergebnisse.length === 0, `${nochmal.ergebnisse.length} Stockkarten`);
await basisPrisma.stockkartenEintrag.update({ where: { id: "lokal-eintrag-3" }, data: { notizen: "Nachgetragen." } });
const geaendert = await imSchema(stockkartenSenden);
pruefe("Geänderte Stockkarte ersetzt die ungeprüfte", karteVon(geaendert, "lokal-volk-2") === "replaced" && geaendert.ergebnisse.length === 1, JSON.stringify(geaendert.ergebnisse));

// 6. Falscher Schlüssel
await verbindungSetzen(`apibio_${"x".repeat(43)}`);
await basisPrisma.erzeugnisBuchung.update({ where: { id: "lokal-ernte-1" }, data: { menge: 19.6 } });
const falsch = await imSchema(apibioSenden);
const nachher = await basisPrisma.apibioEinstellung.findUnique({ where: { id: "standard" } });
pruefe("Falscher Schlüssel: Hinweis auf neuen Schlüssel", /neuen erstellen/.test(falsch.fehler ?? ""), falsch.fehler ?? "");
pruefe("Falscher Schlüssel: nicht mehr automatisch", nachher?.gesperrt === true);
pruefe("Schlüssel steht in keiner Meldung", !(falsch.fehler ?? "").includes("apibio_"));

// Aufräumen: richtiger Schlüssel wieder eintragen, damit die Seite in der App weiter funktioniert.
await verbindungSetzen(schluessel);
await apibio.end();
await basisPrisma.$disconnect();
console.log(fehler ? `\n${fehler} Prüfung(en) fehlgeschlagen.` : "\nAlle Prüfungen bestanden.");
process.exit(fehler ? 1 : 0);
