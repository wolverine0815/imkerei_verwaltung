// Smoke-Test gegen die laufende lokale App: ruft jede Seite als Hauptzugang
// und ohne Anmeldung auf und meldet, was nicht mit 200 antwortet oder die
// Fehlerseite von Next.js zeigt. Vor jedem Update auf den Server:
//
//   node scripts/start-local.mjs dev      (anderes Terminal, Port 3002)
//   npm run smoke
//
// Die Seiten kommen aus src/app (page.tsx). Seiten mit [id] bekommen eine
// passende Kennung aus der Datenbank, fehlt eine, wird die Seite übersprungen.
// Angemeldet wird mit einem Sitzungs-Cookie, signiert mit dem lokalen
// ANMELDUNG_GEHEIMNIS (.local-db/geheimnis), nur gegen die lokale App. Das
// Cookie wird nie ausgegeben. Gleiches Vorgehen wie in der APIBIO Verwaltung.
import { createHmac } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASIS = process.env.SMOKE_BASIS || "http://localhost:3002";
const DATABASE_URL = process.env.DATABASE_URL || "postgresql://postgres:lokal@127.0.0.1:5434/imkereiverwaltung";

const db = new pg.Client({ connectionString: DATABASE_URL.replace(/\?schema=public$/, "") });
try {
  await db.connect();
} catch {
  console.error("Keine lokale Datenbank auf Port 5434. Erst starten: node scripts/start-local.mjs dev");
  process.exit(2);
}
const geheimnis = readFileSync(path.join(WEB, ".local-db", "geheimnis"), "utf8").trim();
const erste = async (sql) => (await db.query(sql)).rows[0]?.id ?? null;

// Kennungen für Seiten mit [id], je Ordner davor.
const kennungen = {
  bienenstaende: await erste(`SELECT id FROM "Bienenstand" ORDER BY "createdAt" LIMIT 1`),
  voelker: await erste(`SELECT id FROM "Volk" ORDER BY "createdAt" LIMIT 1`),
  koeniginnen: await erste(`SELECT id FROM "Koenigin" ORDER BY "createdAt" LIMIT 1`),
  zucht: await erste(`SELECT id FROM "Zuchtserie" ORDER BY "createdAt" LIMIT 1`),
  medikamente: await erste(`SELECT id FROM "Medikament" ORDER BY "createdAt" LIMIT 1`),
  verfahren: await erste(`SELECT id FROM "BioVerfahren" ORDER BY "createdAt" LIMIT 1`),
  nestsuche: await erste(`SELECT id FROM "Nestsuche" ORDER BY "createdAt" LIMIT 1`).catch(() => null),
};
await db.end();

// Ohne Anmeldung erreichbar. Impressum und Datenschutz gibt es nur in der Demo.
const OHNE_ANMELDUNG = ["/login", "/robots.txt", "/api/gesund", "/manifest.webmanifest"];
const AUSGELASSEN = new Set(["/login", "/demo", "/einrichtung", "/einrichtung/email", "/passwort-vergessen", "/einstellungen/passwort", "/impressum", "/datenschutz"]);

function seiten(ordner = path.join(WEB, "src", "app"), pfad = "") {
  const ergebnis = [];
  for (const name of readdirSync(ordner)) {
    const voll = path.join(ordner, name);
    if (statSync(voll).isDirectory()) ergebnis.push(...seiten(voll, `${pfad}/${name}`));
    else if (name === "page.tsx") ergebnis.push(pfad || "/");
  }
  return ergebnis.sort();
}

/// Setzt Kennungen ein. null = keine passende Kennung, Seite überspringen.
function aufloesen(muster) {
  const teile = muster.split("/");
  for (let i = 0; i < teile.length; i++) {
    if (!teile[i].startsWith("[")) continue;
    if (teile[i] !== "[id]") return null;
    const kennung = kennungen[teile[i - 1]];
    if (!kennung) return null;
    teile[i] = kennung;
  }
  return teile.join("/");
}

function cookie() {
  const ablauf = Date.now() + 10 * 60_000;
  return `imkerei_sitzung=admin.${ablauf}.${createHmac("sha256", geheimnis).update(`admin.${ablauf}`).digest("hex")}`;
}

/// Kaputt: anderer Status als 200 oder die Fehlerseite von Next.js im Text.
async function pruefen(bezeichnung, ziel, kopf) {
  try {
    const antwort = await fetch(`${BASIS}${ziel}`, { headers: kopf ? { cookie: kopf } : {}, redirect: "manual" });
    const text = await antwort.text();
    const kaputt = antwort.status !== 200 || /Application error|Unhandled Runtime Error|__next_error__/.test(text);
    console.log(`${kaputt ? "KAPUTT" : "ok    "} ${antwort.status} ${bezeichnung.padEnd(6)} ${ziel}`);
    return kaputt;
  } catch (fehler) {
    console.log(`KAPUTT ---  ${bezeichnung.padEnd(6)} ${ziel} (${fehler.message})`);
    return true;
  }
}

let kaputt = 0;
let uebersprungen = 0;
const anmeldung = cookie();
for (const muster of seiten()) {
  if (AUSGELASSEN.has(muster) || muster.startsWith("/einladung") || muster.startsWith("/passwort-vergessen/") || muster.startsWith("/qr/")) continue;
  const ziel = aufloesen(muster);
  if (!ziel) {
    uebersprungen += 1;
    continue;
  }
  kaputt += (await pruefen("admin", ziel, anmeldung)) ? 1 : 0;
}
for (const ziel of OHNE_ANMELDUNG) kaputt += (await pruefen("ohne", ziel, null)) ? 1 : 0;

console.log(uebersprungen ? `\n${uebersprungen} Seite(n) ohne passende Daten übersprungen.` : "");
console.log(kaputt ? `${kaputt} Seite(n) kaputt.` : "Alle Seiten antworten.");
process.exit(kaputt ? 1 : 0);
