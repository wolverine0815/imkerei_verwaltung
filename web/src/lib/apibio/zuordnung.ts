import { createHash } from "node:crypto";

// Zuordnung der Daten der Imkereiverwaltung auf die Schnittstelle der APIBIO
// Verwaltung (Vertrag Version 1, APIBIO_SCHNITTSTELLE.md). Reine Funktionen
// ohne Datenbank und ohne Next.js, damit sie sich außerhalb der App prüfen
// lassen (node --experimental-strip-types). Den Datenzugriff macht
// lib/apibio/daten.ts, das Senden lib/apibio/senden.ts.
//
// Gesendet wird nur, was hier steht: keine Völker, Königinnen, Behandlungen,
// Preise, Käufer, Notizen oder Fotos.

export type ApibioArt = "stand" | "lager" | "ernte" | "abfuellung";
export type Kategorie = "BIO" | "KONVENTIONELL";
export type Produkt = "HONEY" | "WAX" | "POLLEN" | "PROPOLIS" | "BEE_BREAD";

export type StandZeile = {
  sourceId: string;
  kind: "APIARY" | "STORAGE";
  name: string;
  street?: string;
  postalCode?: string;
  city?: string;
  latitude?: number;
  longitude?: number;
  isMigratory?: boolean;
  archived?: boolean;
};

export type ErnteZeile = {
  sourceId: string;
  date: string;
  product: Produkt;
  quantityKg: number;
  variety?: string;
  category?: "ORGANIC" | "CONVENTIONAL";
};

export type AbfuellZeile = {
  sourceId: string;
  date: string;
  product: Produkt;
  unitCount: number;
  unitSizeG: number;
  variety?: string;
  lossKg?: number;
  remark?: string;
  category?: "ORGANIC" | "CONVENTIONAL";
};

export type Zeile = StandZeile | ErnteZeile | AbfuellZeile;
export type Rueckzug = { sourceId: string; withdrawn: true };

/// Was nicht gesendet werden kann, mit Grund für die Seite "An APIBIO senden".
export type Uebersprungen = { art: ApibioArt; quelleId: string; text: string };

// --- Eingaben (aus der Datenbank, siehe lib/apibio/daten.ts) ---------------

export type StandQuelle = {
  id: string;
  name: string;
  strasse: string | null;
  ort: string | null;
  breitengrad: number | null;
  laengengrad: number | null;
  standtyp: string;
  archiviert: boolean;
};

export type LagerortQuelle = { id: string; name: string };

export type BuchungQuelle = {
  id: string;
  datum: Date;
  menge: number;
  grund: string | null;
  erzeugnis: string;
  einheit: string;
  sorte: string | null;
  zustand: string | null;
  gebindeId: string | null;
  gebindeInhalt: number | null;
  anzahl: number | null;
  kategorie: Kategorie | null;
};

// --- Hilfen ------------------------------------------------------------------

const TAG = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" });

/// Kalendertag in Europe/Berlin als "JJJJ-MM-TT".
export function berlinerTag(datum: Date): string {
  return TAG.format(datum);
}

function kuerzen(text: string | null | undefined, laenge: number): string | undefined {
  const sauber = text?.trim();
  return sauber ? sauber.slice(0, laenge) : undefined;
}

function aufGramm(wert: number): number {
  return Math.round(wert * 1000) / 1000;
}

/// "79199 Kirchzarten" → Postleitzahl und Ort, sonst alles als Ort.
export function ortAufteilen(ort: string | null): { postalCode?: string; city?: string } {
  const text = ort?.trim();
  if (!text) return {};
  const treffer = /^(\d{5})\s+(.+)$/.exec(text);
  if (treffer) return { postalCode: treffer[1], city: kuerzen(treffer[2], 80) };
  return { city: kuerzen(text, 80) };
}

const PRODUKTE: Record<string, Produkt> = {
  honig: "HONEY",
  wachs: "WAX",
  pollen: "POLLEN",
  propolis: "PROPOLIS",
  perga: "BEE_BREAD",
  bienenbrot: "BEE_BREAD",
};

/// Erzeugnis der Imkereiverwaltung → Produkt bei APIBIO, sonst null.
export function produktAus(erzeugnis: string): Produkt | null {
  return PRODUKTE[erzeugnis.trim().toLowerCase()] ?? null;
}

export function kategorieAnApibio(kategorie: Kategorie | null): "ORGANIC" | "CONVENTIONAL" | undefined {
  if (kategorie === "BIO") return "ORGANIC";
  if (kategorie === "KONVENTIONELL") return "CONVENTIONAL";
  return undefined;
}

// --- Kategorie ---------------------------------------------------------------

/// Vorbelegung der Kategorie einer Ernte aus den beteiligten Völkern: alle
/// Bio → Bio, ein Volk in Umstellung oder konventionell → konventionell (Ware
/// aus der Umstellung gilt nicht als Bio), kein Volk oder ein Status
/// unbekannt → leer.
export function kategorieAusVoelkern(bioStatus: (string | null)[]): Kategorie | null {
  if (bioStatus.length === 0) return null;
  if (bioStatus.some((status) => status === "UMSTELLUNG" || status === "KONVENTIONELL")) return "KONVENTIONELL";
  if (bioStatus.every((status) => status === "BIO")) return "BIO";
  return null;
}

/// Kategorie beim Abfüllen aus den Zugängen der Quelle: alle gleich → diese,
/// Bio und konventionell gemischt → konventionell (`gemischt`), etwas
/// unbekannt (und nichts Konventionelles) → leer.
export function kategorieAusQuellen(kategorien: (Kategorie | null)[]): { kategorie: Kategorie | null; gemischt: boolean } {
  if (kategorien.length === 0) return { kategorie: null, gemischt: false };
  const bio = kategorien.includes("BIO");
  const konventionell = kategorien.includes("KONVENTIONELL");
  if (konventionell) return { kategorie: "KONVENTIONELL", gemischt: bio };
  if (kategorien.every((kategorie) => kategorie === "BIO")) return { kategorie: "BIO", gemischt: false };
  return { kategorie: null, gemischt: false };
}

// --- Stände und Lager ---------------------------------------------------------

export function standZeile(stand: StandQuelle): StandZeile {
  const mitKoordinaten = stand.breitengrad !== null && stand.laengengrad !== null;
  return {
    sourceId: stand.id,
    kind: "APIARY",
    name: kuerzen(stand.name, 80) ?? "",
    street: kuerzen(stand.strasse, 120),
    ...ortAufteilen(stand.ort),
    ...(mitKoordinaten ? { latitude: stand.breitengrad as number, longitude: stand.laengengrad as number } : {}),
    isMigratory: stand.standtyp === "WANDER",
    archived: stand.archiviert,
  };
}

export function lagerZeile(lagerort: LagerortQuelle): StandZeile {
  return { sourceId: lagerort.id, kind: "STORAGE", name: kuerzen(lagerort.name, 80) ?? "", archived: false };
}

// --- Ernten -----------------------------------------------------------------------

/// Ernten: Zugänge mit Grund "Ernte". Nur bekannte Erzeugnisse in kg.
export function ernteZeilen(buchungen: BuchungQuelle[]): { zeilen: ErnteZeile[]; uebersprungen: Uebersprungen[] } {
  const zeilen: ErnteZeile[] = [];
  const uebersprungen: Uebersprungen[] = [];
  for (const buchung of buchungen) {
    if (buchung.grund !== "Ernte" || buchung.menge <= 0) continue;
    const product = produktAus(buchung.erzeugnis);
    const tag = berlinerTag(buchung.datum);
    if (!product) {
      uebersprungen.push({ art: "ernte", quelleId: buchung.id, text: `Ernte ${tag}: „${buchung.erzeugnis}“ kennt APIBIO nicht.` });
      continue;
    }
    if (buchung.einheit.trim().toLowerCase() !== "kg") {
      uebersprungen.push({ art: "ernte", quelleId: buchung.id, text: `Ernte ${tag}: ${buchung.erzeugnis} wird in „${buchung.einheit}“ geführt, APIBIO braucht kg.` });
      continue;
    }
    const kategorie = kategorieAnApibio(buchung.kategorie);
    zeilen.push({
      sourceId: buchung.id,
      date: tag,
      product,
      quantityKg: aufGramm(buchung.menge),
      ...(buchung.sorte ? { variety: kuerzen(buchung.sorte, 120) } : {}),
      ...(kategorie ? { category: kategorie } : {}),
    });
  }
  return { zeilen, uebersprungen };
}

// --- Abfüllungen -------------------------------------------------------------

/// Abfüllungen: je Zugang ins Gebinde (Grund "Abfüllen", mit Gebinde, Menge
/// größer 0) eine Zeile. Der Schwund desselben Vorgangs (gleicher Tag, gleiches
/// Erzeugnis, gleiche Sorte) hängt an der ersten Abfüllung dieses Vorgangs.
export function abfuellZeilen(buchungen: BuchungQuelle[]): { zeilen: AbfuellZeile[]; uebersprungen: Uebersprungen[] } {
  const zeilen: AbfuellZeile[] = [];
  const uebersprungen: Uebersprungen[] = [];
  const vorgang = (buchung: BuchungQuelle) => `${berlinerTag(buchung.datum)}|${buchung.erzeugnis}|${buchung.sorte ?? ""}`;

  const schwund = new Map<string, number>();
  for (const buchung of buchungen) {
    if (buchung.grund !== "Schwund" || buchung.menge >= 0) continue;
    schwund.set(vorgang(buchung), (schwund.get(vorgang(buchung)) ?? 0) - buchung.menge);
  }

  const sortiert = [...buchungen].sort((a, b) => a.datum.getTime() - b.datum.getTime() || a.id.localeCompare(b.id));
  const schwundVergeben = new Set<string>();
  for (const buchung of sortiert) {
    if (buchung.grund !== "Abfüllen" || !buchung.gebindeId || buchung.menge <= 0) continue;
    const tag = berlinerTag(buchung.datum);
    const product = produktAus(buchung.erzeugnis);
    if (!product) {
      uebersprungen.push({ art: "abfuellung", quelleId: buchung.id, text: `Abfüllung ${tag}: „${buchung.erzeugnis}“ kennt APIBIO nicht.` });
      continue;
    }
    if (buchung.einheit.trim().toLowerCase() !== "kg" || !buchung.gebindeInhalt || !buchung.anzahl || buchung.anzahl <= 0) {
      uebersprungen.push({ art: "abfuellung", quelleId: buchung.id, text: `Abfüllung ${tag}: Gebindegröße in Gramm nicht bekannt.` });
      continue;
    }
    const schluessel = vorgang(buchung);
    const verlust = !schwundVergeben.has(schluessel) ? schwund.get(schluessel) : undefined;
    schwundVergeben.add(schluessel);
    const kategorie = kategorieAnApibio(buchung.kategorie);
    zeilen.push({
      sourceId: buchung.id,
      date: tag,
      product,
      unitCount: buchung.anzahl,
      unitSizeG: Math.round(buchung.gebindeInhalt * 1000),
      ...(buchung.sorte ? { variety: kuerzen(buchung.sorte, 120) } : {}),
      ...(verlust ? { lossKg: aufGramm(verlust) } : {}),
      ...(buchung.zustand === "GERUEHRT" ? { remark: "gerührt" } : {}),
      ...(kategorie ? { category: kategorie } : {}),
    });
  }
  return { zeilen, uebersprungen };
}

// --- Was ist zu senden? --------------------------------------------------------

/// Stabiler Prüfwert einer Zeile (Schlüssel sortiert).
export function pruefwert(zeile: Zeile): string {
  const geordnet = Object.fromEntries(Object.entries(zeile).sort(([a], [b]) => a.localeCompare(b)));
  return createHash("sha256").update(JSON.stringify(geordnet)).digest("hex").slice(0, 32);
}

export type Gemerkt = { quelleId: string; pruefwert: string; ergebnis: string };

/// Prüfwert, unter dem ein gesendeter Rückzug (withdrawn) gemerkt wird.
export const RUECKZUG_PRUEFWERT = "zurueckgezogen";

/// Ergebnisse, nach denen dieselbe Zeile nicht noch einmal gesendet wird.
const ERLEDIGT = new Set(["created", "updated", "unchanged", "proposed", "locked", "rejected"]);

export type Plan<T extends Zeile> = {
  senden: T[];
  zurueckziehen: Rueckzug[];
  /// Gemerkte Zeilen, die aus dem Protokoll fallen (nie angenommen, jetzt weg).
  vergessen: string[];
  unveraendert: number;
};

/// Vergleicht die aktuellen Zeilen mit dem, was zuletzt gesendet wurde.
/// Gesendet wird, was neu ist oder sich geändert hat. Eine Zeile mit gleichem
/// Inhalt nicht noch einmal, auch nicht nach "locked" oder "rejected": erst
/// eine Änderung schickt sie wieder. `mitRueckzug` (Ernten, Abfüllungen):
/// was gesendet war und jetzt fehlt, geht als withdrawn raus. Stände und
/// Lager, die fehlen, bleiben bei APIBIO unverändert.
export function planen<T extends Zeile>(aktuell: T[], gemerkt: Gemerkt[], mitRueckzug: boolean): Plan<T> {
  const nachId = new Map(gemerkt.map((eintrag) => [eintrag.quelleId, eintrag]));
  const senden: T[] = [];
  let unveraendert = 0;
  for (const zeile of aktuell) {
    const alt = nachId.get(zeile.sourceId);
    if (alt && alt.pruefwert === pruefwert(zeile) && ERLEDIGT.has(alt.ergebnis)) unveraendert += 1;
    else senden.push(zeile);
  }
  const vorhanden = new Set(aktuell.map((zeile) => zeile.sourceId));
  const zurueckziehen: Rueckzug[] = [];
  const vergessen: string[] = [];
  for (const eintrag of gemerkt) {
    if (vorhanden.has(eintrag.quelleId)) continue;
    if (!mitRueckzug) continue;
    if (eintrag.ergebnis === "withdrawn" || eintrag.ergebnis === "rejected") vergessen.push(eintrag.quelleId);
    // Rückzug schon versucht, aber bei APIBIO bestätigt (locked): nicht
    // immer wieder schicken, der Hinweis steht auf der Seite.
    else if (eintrag.pruefwert === RUECKZUG_PRUEFWERT) continue;
    else zurueckziehen.push({ sourceId: eintrag.quelleId, withdrawn: true });
  }
  return { senden, zurueckziehen, vergessen, unveraendert };
}

/// Teilt eine Liste in Pakete von höchstens `groesse` Zeilen.
export function pakete<T>(liste: T[], groesse = 200): T[][] {
  const ergebnis: T[][] = [];
  for (let start = 0; start < liste.length; start += groesse) ergebnis.push(liste.slice(start, start + groesse));
  return ergebnis;
}
