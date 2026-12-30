// Testdaten für die lokale Datenbank (scripts/start-local.mjs legt sie beim
// ersten Start und bei "reset" an): zwei Bienenstände, ein Lager, drei Völker
// mit Bio-Status, Erzeugnisse, Ernten und eine Abfüllung mit Schwund. Genug,
// um die Seiten und die Schnittstelle zu APIBIO durchzuspielen, auch den
// Fall "wird nicht gesendet" (Erzeugnis, das APIBIO nicht kennt).
//
//   DATABASE_URL=... node scripts/testdaten-lokal.mjs
//
// Nur gegen die lokale Datenbank (Port 5434), alle Kennungen beginnen mit
// "lokal-". Vorhandene Testdaten werden vorher entfernt, alles andere bleibt.
// Direkt mit pg, weil der Prisma-Client TypeScript ist.
import pg from "pg";

const url = process.env.DATABASE_URL ?? "";
if (!/@127\.0\.0\.1:5434\//.test(url)) {
  console.error("testdaten-lokal: nur gegen die lokale Datenbank auf Port 5434 (scripts/start-local.mjs).");
  process.exit(2);
}

const db = new pg.Client({ connectionString: url.replace(/\?schema=public$/, "") });
await db.connect();

// Spalten mit @updatedAt haben in der Datenbank keinen Vorgabewert.
const mitUpdatedAt = new Set(
  (await db.query(`SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'updatedAt'`)).rows.map(
    (zeile) => zeile.table_name,
  ),
);

async function einfuegen(tabelle, zeile) {
  const daten = mitUpdatedAt.has(tabelle) ? { ...zeile, updatedAt: new Date() } : zeile;
  const spalten = Object.keys(daten);
  const sql = `INSERT INTO "${tabelle}" (${spalten.map((spalte) => `"${spalte}"`).join(", ")}) VALUES (${spalten.map((_, i) => `$${i + 1}`).join(", ")})`;
  await db.query(sql, Object.values(daten));
}

// Die letzte Saison: ab August im laufenden Jahr, davor im Vorjahr.
const heute = new Date();
const jahr = heute.getMonth() >= 7 ? heute.getFullYear() : heute.getFullYear() - 1;
const am = (monat, tag) => new Date(jahr, monat - 1, tag, 10, 0);

await db.query("BEGIN");
try {
  for (const tabelle of ["ApibioUebertragung", "ErzeugnisBuchung", "StockkartenEintrag", "Gebinde", "Sorte", "Erzeugnistyp", "Volk", "Lagerort", "Bienenstand"]) {
    const spalte = tabelle === "ApibioUebertragung" ? "quelleId" : "id";
    await db.query(`DELETE FROM "${tabelle}" WHERE "${spalte}" LIKE 'lokal-%'`);
  }

  await einfuegen("Bienenstand", {
    id: "lokal-stand-1",
    name: "Hausstand",
    strasse: "Am Lindenberg 7",
    ort: "79199 Kirchzarten",
    breitengrad: 47.967,
    laengengrad: 7.954,
    notizen: "Testdaten für die lokale Entwicklung.",
  });
  await einfuegen("Bienenstand", { id: "lokal-stand-2", name: "Rapsfeld", ort: "Kirchzarten", standtyp: "WANDER" });
  await einfuegen("Lagerort", { id: "lokal-lager-1", name: "Schleuderraum" });

  await einfuegen("Volk", { id: "lokal-volk-1", bienenstandId: "lokal-stand-1", name: "Volk 1", rasse: "Carnica", bioStatus: "BIO" });
  await einfuegen("Volk", { id: "lokal-volk-2", bienenstandId: "lokal-stand-1", name: "Volk 2", rasse: "Carnica", bioStatus: "BIO" });
  await einfuegen("Volk", { id: "lokal-volk-3", bienenstandId: "lokal-stand-2", name: "Ableger 1", bioStatus: "UMSTELLUNG" });

  // Durchsichten, damit es Stockkarten gibt (z.B. für die Kontrolle bei APIBIO).
  const durchsicht = (id, volkId, datum, daten) => einfuegen("StockkartenEintrag", { id, volkId, datum, ...daten });
  await durchsicht("lokal-eintrag-1", "lokal-volk-1", am(4, 12), { koeniginGesehen: true, stifteGesehen: true, volksstaerkeEinschaetzung: 2, sanftmut: 1, notizen: "Gut ausgewintert." });
  await durchsicht("lokal-eintrag-2", "lokal-volk-1", am(5, 18), { stifteGesehen: true, larvenGesehen: true, volksstaerkeEinschaetzung: 1, schwarmtrieb: 3 });
  await durchsicht("lokal-eintrag-3", "lokal-volk-2", am(5, 18), { stifteGesehen: true, volksstaerkeEinschaetzung: 3 });
  await durchsicht("lokal-eintrag-4", "lokal-volk-3", am(7, 2), { notizen: "Ableger gebildet." });

  // Erzeugnisse: "Honig" und "Wachs" kennt APIBIO, "Met" nicht. Die App legt
  // Honig, Wachs und andere beim ersten Öffnen des Lagers selbst an, dann
  // werden die vorhandenen genommen.
  const erzeugnisse = [
    ["lokal-honig", "Honig", "kg"],
    ["lokal-wachs", "Wachs", "kg"],
    ["lokal-met", "Met", "kg"],
  ];
  for (const [id, name, einheit] of erzeugnisse) {
    const vorhanden = await db.query(`SELECT id FROM "Erzeugnistyp" WHERE name = $1`, [name]);
    if (vorhanden.rowCount === 0) await einfuegen("Erzeugnistyp", { id, name, einheit });
  }
  const typ = async (name) => (await db.query(`SELECT id FROM "Erzeugnistyp" WHERE name = $1`, [name])).rows[0].id;
  const honig = await typ("Honig");

  await einfuegen("Sorte", { id: "lokal-raps", erzeugnistypId: honig, name: "Rapshonig (Test)" });
  await einfuegen("Sorte", { id: "lokal-frueh", erzeugnistypId: honig, name: "Frühtracht (Test)" });
  await einfuegen("Gebinde", { id: "lokal-glas500", erzeugnistypId: honig, name: "Glas 500 g (Test)", inhalt: 0.5 });
  await einfuegen("Gebinde", { id: "lokal-glas250", erzeugnistypId: honig, name: "Glas 250 g (Test)", inhalt: 0.25 });

  const buchung = (id, daten) => einfuegen("ErzeugnisBuchung", { id, lagerortId: "lokal-lager-1", ...daten });
  // Ernten
  await buchung("lokal-ernte-1", { erzeugnistypId: honig, menge: 18.4, datum: am(5, 20), grund: "Ernte", sorteId: "lokal-raps", kategorie: "BIO", volkId: "lokal-volk-1" });
  await buchung("lokal-ernte-2", { erzeugnistypId: honig, menge: 12, datum: am(6, 15), grund: "Ernte", sorteId: "lokal-frueh", kategorie: "KONVENTIONELL", volkId: "lokal-volk-3" });
  await buchung("lokal-ernte-3", { erzeugnistypId: await typ("Wachs"), menge: 1.2, datum: am(8, 1), grund: "Ernte" });
  await buchung("lokal-ernte-4", { erzeugnistypId: await typ("Met"), menge: 5, datum: am(8, 2), grund: "Ernte" });
  // Abfüllen aus der losen Menge: Abgang, Zugang in Gläser, Schwund
  await buchung("lokal-abf-quelle", { erzeugnistypId: honig, menge: -10.2, datum: am(6, 1), grund: "Abfüllen", sorteId: "lokal-raps", kategorie: "BIO" });
  await buchung("lokal-abf-glas500", {
    erzeugnistypId: honig, menge: 10, datum: am(6, 1), grund: "Abfüllen", sorteId: "lokal-raps", gebindeId: "lokal-glas500", anzahl: 20, zustand: "GERUEHRT", kategorie: "BIO",
  });
  await buchung("lokal-abf-schwund", { erzeugnistypId: honig, menge: -0.2, datum: am(6, 1), grund: "Schwund", sorteId: "lokal-raps", kategorie: "BIO" });

  await db.query("COMMIT");
  console.log(`Testdaten angelegt (Saison ${jahr}): 2 Bienenstände, 1 Lager, 3 Völker, 4 Ernten, 1 Abfüllung.`);
} catch (fehler) {
  await db.query("ROLLBACK");
  throw fehler;
} finally {
  await db.end();
}
