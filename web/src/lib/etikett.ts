// Etiketten für Gebinde im Lager (Eimer, Hobbocks, ...): welche Felder es
// gibt, welche Größen sich drucken lassen und was der QR-Code trägt. Ohne
// Datenbankzugriff, damit das Fenster (Client) und das PDF (Server) dieselben
// Namen und Regeln nutzen.

import { KATEGORIE_LABEL, kategorieAusQuellen, type Kategorie } from "@/lib/bio-status";

export const ETIKETT_FELDER = [
  { schluessel: "sorte", name: "Sorte" },
  // Schlüssel "nummer" aus der ersten Fassung (gemerkte Wahl bleibt gültig).
  { schluessel: "nummer", name: "Kennung" },
  { schluessel: "zustand", name: "Zustand" },
  { schluessel: "gewicht", name: "Gewicht" },
  { schluessel: "datum", name: "Schleuderdatum" },
  { schluessel: "stand", name: "Stand" },
  { schluessel: "lagerort", name: "Lagerort" },
  { schluessel: "imkerei", name: "Imkerei" },
  { schluessel: "notiz", name: "Notiz" },
  { schluessel: "qr", name: "QR-Code" },
] as const;

export type EtikettFeld = (typeof ETIKETT_FELDER)[number]["schluessel"];

/// Vorgabe, solange noch nichts gemerkt ist.
export const ETIKETT_FELDER_STANDARD: EtikettFeld[] = ["sorte", "zustand", "gewicht", "datum", "stand", "nummer", "qr"];

export function istEtikettFeld(wert: unknown): wert is EtikettFeld {
  return ETIKETT_FELDER.some((feld) => feld.schluessel === wert);
}

/// Gemerkte Wahl aus der Datenbank (Komma-Liste) lesen. Leer = Standard.
export function etikettFelderLesen(text: string | null | undefined): EtikettFeld[] {
  if (text === null || text === undefined) return ETIKETT_FELDER_STANDARD;
  return text.split(",").filter(istEtikettFeld);
}

// Größen in Millimetern. "bogen" ist ein A4-Bogen mit 2 x 4 Etiketten
// (105 x 74 mm, z.B. Zweckform 3427), die anderen ein Etikett je Seite für
// Etikettendrucker oder zum Ausschneiden.
export const ETIKETT_FORMATE = [
  { schluessel: "100x50", name: "100 × 50 mm", hinweis: "Etikettendrucker", breite: 100, hoehe: 50 },
  { schluessel: "bogen", name: "A4-Bogen, 8 Stück", hinweis: "je 105 × 74 mm", breite: 105, hoehe: 74 },
  { schluessel: "a6", name: "A6", hinweis: "105 × 148 mm", breite: 105, hoehe: 148 },
] as const;

export type EtikettFormat = (typeof ETIKETT_FORMATE)[number]["schluessel"];

export const ETIKETT_FORMAT_STANDARD: EtikettFormat = "100x50";

export function etikettFormatLesen(text: string | null | undefined): EtikettFormat {
  return ETIKETT_FORMATE.find((format) => format.schluessel === text)?.schluessel ?? ETIKETT_FORMAT_STANDARD;
}

/// Plätze auf dem A4-Bogen (2 Spalten x 4 Zeilen).
export const BOGEN_PLAETZE = 8;

/// Belegte Plätze aus dem Formular ("0,3,4") lesen.
export function belegtLesen(text: string | null | undefined): number[] {
  return [...new Set((text ?? "").split(",").map(Number))].filter(
    (platz) => Number.isInteger(platz) && platz >= 0 && platz < BOGEN_PLAETZE
  );
}

/// Höchstens so viele Etiketten auf einmal (wie beim QR-Bogen).
export const ETIKETT_MAX = 48;

// Ein fertiges Etikett, wie es das Fenster an den Server schickt: Überschrift,
// Zeilen und optional die Kennung für den QR-Code.
export type EtikettInhalt = {
  titel: string;
  /// Gebinde in Kurzform für die Ablage, z.B. "Eimer 12,5 kg".
  gebinde?: string | null;
  zeilen: { name: string; wert: string }[];
  code: string | null;
};

// Was ein QR-Code auf einem Etikett trägt. Er läuft über dieselbe Adresse
// wie die Codes der Völker (/qr/<kennung>), damit auch die normale
// Kamera-App des Handys direkt in die Verwaltung führt. Das Vorzeichen
// "lager-" unterscheidet ihn von den Völker-Codes (UUIDs).
//  - lager-e.<eimerId>: ein einzeln geführter Eimer (bleibt auch nach
//    Umlagern gültig, der Eimer behält seine Kennung)
//  - lager-p.<erzeugnis>.<sorte>.<zustand>.<gebinde>.<lagerort>: ein Posten
const VORZEICHEN = "lager-";

export function istLagerCode(code: string): boolean {
  return code.startsWith(VORZEICHEN);
}

export function eimerCode(eimerId: string): string {
  return `${VORZEICHEN}e.${eimerId}`;
}

export type PostenAngabe = {
  erzeugnistypId: string;
  sorteId: string | null;
  zustand: string | null;
  gebindeId: string | null;
  lagerortId: string | null;
};

export function postenCode(posten: PostenAngabe): string {
  return `${VORZEICHEN}p.${[posten.erzeugnistypId, posten.sorteId, posten.zustand, posten.gebindeId, posten.lagerortId]
    .map((teil) => teil ?? "")
    .join(".")}`;
}

/// Kennung eines Postens innerhalb eines Erzeugnisses (Liste, Fenster und
/// die Suche nach einem gescannten Etikett nutzen dieselbe).
export function postenSchluessel(posten: Omit<PostenAngabe, "erzeugnistypId">): string {
  return [posten.sorteId, posten.zustand, posten.gebindeId, posten.lagerortId].map((teil) => teil ?? "").join("|");
}

/// Bio oder konventionell fürs Etikett, aus den Zugängen im Lager (Regel in
/// lib/bio-status.ts, gemischt = konventionell). Ein Eimer zählt für sich,
/// egal wo er steht, ein Posten mit allem, was an diesem Lagerort dazukam.
/// Leer, wenn die Angabe irgendwo fehlt: dann steht nichts auf dem Etikett.
export function etikettKategorie(
  buchungen: (Omit<PostenAngabe, "erzeugnistypId"> & { menge: number; eimerId: string | null; kategorie: string | null })[],
  posten: Omit<PostenAngabe, "erzeugnistypId">,
  eimerId: string | null,
): string {
  const zugaenge = buchungen.filter(
    (buchung) =>
      buchung.menge > 0 &&
      (eimerId !== null ? buchung.eimerId === eimerId : postenSchluessel(buchung) === postenSchluessel(posten)),
  );
  const { kategorie } = kategorieAusQuellen(zugaenge.map((buchung) => buchung.kategorie as Kategorie | null));
  return kategorie ? KATEGORIE_LABEL[kategorie] : "";
}

export type LagerCode = { art: "eimer"; eimerId: string } | ({ art: "posten" } & PostenAngabe);

export function lagerCodeLesen(code: string): LagerCode | null {
  if (!istLagerCode(code)) return null;
  const rest = code.slice(VORZEICHEN.length);
  const teile = rest.split(".");
  if (teile[0] === "e" && teile.length === 2 && teile[1]) return { art: "eimer", eimerId: teile[1] };
  if (teile[0] === "p" && teile.length === 6 && teile[1]) {
    const leerAlsNull = (teil: string) => (teil === "" ? null : teil);
    return {
      art: "posten",
      erzeugnistypId: teile[1],
      sorteId: leerAlsNull(teile[2]),
      zustand: leerAlsNull(teile[3]),
      gebindeId: leerAlsNull(teile[4]),
      lagerortId: leerAlsNull(teile[5]),
    };
  }
  return null;
}
