// Startet die App auf diesem Rechner mit eigener PostgreSQL, ohne dass außer
// Node etwas installiert sein muss. Für die Knöpfe in .vscode/commandbar.json:
//
//   node scripts/start-local.mjs dev     Entwickeln, http://localhost:3002 (Änderungen erscheinen sofort)
//   node scripts/start-local.mjs prod    Bauen und starten wie auf dem Server, ebenfalls 3002
//   node scripts/start-local.mjs demo    öffentliche Demo (DEMO_MODUS) mit eigener Datenbank, http://localhost:3003
//   node scripts/start-local.mjs reset   Testdaten neu anlegen, dann wie dev
//   node scripts/start-local.mjs db      nur die Datenbank, z.B. für `npx prisma migrate dev`
//   node scripts/start-local.mjs stop    eine noch laufende Datenbank beenden (vor `npm ci`)
//
// Die Datenbank ist ein echtes PostgreSQL aus dem npm-Paket embedded-postgres
// (nur Entwicklung, der Server hat sein eigenes). Daten liegen in
// web/.local-db/ und bleiben über Neustarts erhalten. Beim ersten Start legt
// das Skript ein zufälliges ANMELDUNG_GEHEIMNIS daneben ab und füllt die
// Datenbank mit Testdaten (scripts/testdaten-lokal.mjs).
//
// Ports neben der APIBIO Verwaltung (Datenbank 5433, App 3000/3001): hier
// Datenbank 5434, App 3002, Demo 3003. So laufen beide gleichzeitig.
//
// Anmeldung lokal: Benutzer "imker", Passwort "lokal". Werte aus diesem Skript
// gehen vor web/.env, denn Next.js und dotenv überschreiben gesetzte Variablen
// nicht.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOKAL = path.join(WEB, ".local-db");
const DATEN = path.join(LOKAL, "data");
const GEHEIMNIS_DATEI = path.join(LOKAL, "geheimnis");
const DB_PORT = 5434;
const BENUTZER = "postgres";
const PASSWORT = "lokal";
const DATENBANK = "imkereiverwaltung";
const DEMO_DATENBANK = "imkereiverwaltung_demo";
const APP_PORT = "3002";
const DEMO_PORT = "3003";

const ARTEN = ["dev", "prod", "demo", "reset", "db", "stop"];
const art = ARTEN.includes(process.argv[2]) ? process.argv[2] : "dev";
const istDemo = art === "demo";

function ausfuehren(befehl, argumente, env) {
  return new Promise((erfuellt, abgelehnt) => {
    // shell: true, weil npx und npm unter Windows .cmd-Dateien sind.
    const kind = spawn(befehl, argumente, { cwd: WEB, env, stdio: "inherit", shell: true });
    kind.on("exit", (code) => (code === 0 ? erfuellt() : abgelehnt(new Error(`${befehl} ${argumente.join(" ")} endete mit ${code}`))));
  });
}

function geheimnis() {
  if (existsSync(GEHEIMNIS_DATEI)) return readFileSync(GEHEIMNIS_DATEI, "utf8").trim();
  const wert = randomBytes(32).toString("hex");
  writeFileSync(GEHEIMNIS_DATEI, wert);
  return wert;
}

const verbindung = (datenbank = "postgres", wartenMs) =>
  new pg.Client({ host: "127.0.0.1", port: DB_PORT, user: BENUTZER, password: PASSWORT, database: datenbank, connectionTimeoutMillis: wartenMs });

async function laeuft() {
  const client = verbindung("postgres", 1500);
  try {
    await client.connect();
    await client.end();
    return true;
  } catch {
    return false;
  }
}

/// Legt eine Datenbank an, falls es sie nicht gibt. true = neu angelegt.
async function datenbankSicherstellen(name, { neu = false } = {}) {
  const client = verbindung();
  await client.connect();
  try {
    // Name ist eine Konstante dieses Skripts, keine Eingabe.
    if (neu) await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    const da = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
    if (da.rowCount > 0) return false;
    await client.query(`CREATE DATABASE "${name}"`);
    return true;
  } finally {
    await client.end();
  }
}

/// Seit 1.3.0 verlangt die App nach der Anmeldung einen getesteten
/// E-Mail-Versand und eine bestätigte Konto-E-Mail. Lokal gilt beides als
/// erledigt. Der Mailserver zeigt ins Leere (127.0.0.1:1025), es geht also
/// keine Mail hinaus. Bei jedem Start, damit auch eine ältere lokale Datenbank
/// passt; schon Eingetragenes bleibt.
async function emailVorbereiten(name) {
  const client = verbindung(name);
  await client.connect();
  try {
    await client.query(
      `INSERT INTO "MailEinstellung" (id, host, port, absender, "getestetAm", "updatedAt")
       VALUES ('standard', '127.0.0.1', 1025, 'imker@example.org', now(), now()) ON CONFLICT (id) DO NOTHING`,
    );
    await client.query(
      `INSERT INTO "Hauptzugang" (id, benutzername, "passwortHash", email, "emailBestaetigtAm")
       VALUES ('standard', 'imker', '', 'imker@example.org', now())
       ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, "emailBestaetigtAm" = EXCLUDED."emailBestaetigtAm"
       WHERE "Hauptzugang".email IS NULL`,
    );
  } finally {
    await client.end();
  }
}

/// Beendet eine PostgreSQL aus einem früheren Start. Unter Windows sperrt
/// eine laufende postgres.exe ihre Dateien in node_modules, `npm ci` löscht
/// das Paket dann nur halb. Fragt den Port, nicht postmaster.pid (bleibt nach
/// einem harten Abbruch liegen).
async function beenden() {
  if (!(await laeuft())) {
    console.log("Lokale Datenbank läuft nicht.");
    return;
  }
  const plattform = process.platform === "win32" ? "windows" : process.platform;
  const pgCtl = path.join(WEB, "node_modules", "@embedded-postgres", `${plattform}-${process.arch}`, "native", "bin", process.platform === "win32" ? "pg_ctl.exe" : "pg_ctl");
  if (!existsSync(pgCtl)) {
    console.error(`pg_ctl nicht gefunden (${pgCtl}). Bitte postgres im Task-Manager beenden.`);
    process.exit(1);
  }
  const ergebnis = spawnSync(pgCtl, ["stop", "-D", DATEN, "-m", "fast"], { stdio: "inherit" });
  if (ergebnis.status !== 0) process.exit(ergebnis.status ?? 1);
  console.log("Lokale Datenbank beendet.");
}

async function main() {
  if (art === "stop") return beenden();
  mkdirSync(LOKAL, { recursive: true });
  // Erst hier laden: "stop" muss auch ohne dieses Paket gehen.
  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  const ersterStart = !existsSync(path.join(DATEN, "PG_VERSION"));
  const datenbank = new EmbeddedPostgres({
    databaseDir: DATEN,
    port: DB_PORT,
    user: BENUTZER,
    password: PASSWORT,
    persistent: true,
    // UTF8 unabhängig von der Windows-Codepage, Locale "C" unabhängig davon,
    // welche Sprachen Windows installiert hat.
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => {},
  });

  if (ersterStart) {
    console.log("Lokale Datenbank wird eingerichtet ...");
    await datenbank.initialise();
  }
  // Unter Windows beendet das Schließen des Terminals die PostgreSQL nicht.
  // Eine schon laufende wird deshalb weiterbenutzt und am Ende nicht beendet.
  const schonDa = !ersterStart && (await laeuft());
  if (schonDa) console.log("Lokale Datenbank läuft schon, sie wird weiterbenutzt.");
  else await datenbank.start();
  let beendet = schonDa;
  const stopp = async () => {
    if (beendet) return;
    beendet = true;
    await datenbank.stop().catch(() => {});
  };
  for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK"]) process.on(signal, () => stopp().then(() => process.exit(0)));

  const name = istDemo ? DEMO_DATENBANK : DATENBANK;
  const neu = await datenbankSicherstellen(name, { neu: art === "reset" });

  const env = {
    ...process.env,
    DATABASE_URL: `postgresql://${BENUTZER}:${PASSWORT}@127.0.0.1:${DB_PORT}/${name}?schema=public`,
    ANMELDUNG_GEHEIMNIS: process.env.ANMELDUNG_GEHEIMNIS || geheimnis(),
    TZ: "Europe/Berlin",
    UPLOAD_DIR: process.env.UPLOAD_DIR || (istDemo ? "uploads-demo" : "uploads"),
    // Keine Abrufe nach außen beim Entwickeln.
    VELUTINA_ABRUF: "aus",
    UPDATE_PRUEFUNG: "aus",
    ...(istDemo
      ? { DEMO_MODUS: "1", NEXT_DIST_DIR: ".next-demo" }
      : { ANMELDUNG_BENUTZERNAME: "imker", ANMELDUNG_PASSWORT: "lokal" }),
  };

  if (art === "db") {
    console.log(`Lokale Datenbank läuft: DATABASE_URL="${env.DATABASE_URL}" (Strg+C beendet)`);
    await new Promise(() => {});
  }

  try {
    await ausfuehren("npx", ["prisma", "generate"], env);
    await ausfuehren("npx", ["prisma", "migrate", "deploy"], env);
    if (!istDemo) await emailVorbereiten(name);
    if (neu && !istDemo) await ausfuehren("node", ["scripts/testdaten-lokal.mjs"], env);
    if (istDemo) {
      console.log(`Demo: http://localhost:${DEMO_PORT}`);
      await ausfuehren("npx", ["next", "dev", "-p", DEMO_PORT], env);
    } else if (art === "prod") {
      await ausfuehren("npx", ["next", "build"], env);
      console.log(`App: http://localhost:${APP_PORT}  (Anmeldung: imker / lokal)`);
      await ausfuehren("npx", ["next", "start", "-p", APP_PORT], env);
    } else {
      console.log(`App: http://localhost:${APP_PORT}  (Anmeldung: imker / lokal)`);
      await ausfuehren("npx", ["next", "dev", "-p", APP_PORT], env);
    }
  } finally {
    await stopp();
  }
}

main().catch((fehler) => {
  console.error(fehler instanceof Error ? fehler.message : fehler);
  process.exit(1);
});
