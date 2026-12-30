import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { stockkarteLaden, type StockkarteVolk } from "@/lib/stockkarte-export";
import { stockkartePdfErzeugen } from "@/lib/stockkarte-pdf";
import { apibioAnfrage, type DokumentErgebnis } from "@/lib/apibio/abruf";
import { apibioStatusAbrufen, verbindungLaden } from "@/lib/apibio/senden";

// Stockkarten an die laufende Kontrolle bei APIBIO (POST
// /api/v1/inspection-documents): je Volk ein PDF mit allem ab dem Tag, den
// APIBIO nennt (status.inspection.since). Nur auf ausdrücklichen Knopfdruck,
// nie automatisch: Stockkarten zeigen Völker und Behandlungen.
//
// Gemerkt wird je Volk (ApibioUebertragung, art "stockkarte") ein Prüfwert
// über den Inhalt der Stockkarte, nicht über die Datei: das PDF trägt das
// Erstelldatum und wäre jedes Mal anders. So geht nur ein Volk erneut raus,
// dessen Stockkarte sich geändert hat.

const ART = "stockkarte";
const MAX_BYTES = 10 * 1024 * 1024;

export type StockkartenEintrag = {
  volkId: string;
  name: string;
  standName: string;
  anzahlEintraege: number;
  pruefwert: string;
  karte: StockkarteVolk;
  zuletzt: { ergebnis: string; fehler: string | null; gesendetAm: Date } | null;
  /// Neu, geändert oder zuletzt abgelehnt: geht beim nächsten Knopfdruck raus.
  zuSenden: boolean;
};

export type StockkartenBericht = {
  ergebnisse: { volkId: string; name: string; ergebnis: string; fehler: string | null }[];
  fehler: string | null;
};

/// "2025-08-20" → Beginn dieses Tages in der Zeitzone des Servers (Europe/Berlin).
export function seitDatum(seit: string): Date | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(seit) ? new Date(`${seit}T00:00:00`) : null;
}

export function seitAnzeige(seit: string): string {
  const [jahr, monat, tag] = seit.split("-");
  return `${tag}.${monat}.${jahr}`;
}

export function stockkartenPruefwert(karte: StockkarteVolk, seit: string): string {
  return createHash("sha256").update(JSON.stringify({ seit, karte })).digest("hex").slice(0, 32);
}

function dateiname(name: string): string {
  const sauber = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ß/g, "ss")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `Stockkarte-${sauber || "Volk"}.pdf`;
}

/// Alle Völker mit Einträgen ab `seit`, mit dem Stand der letzten Sendung.
export async function stockkartenLage(seit: string): Promise<StockkartenEintrag[]> {
  const ab = seitDatum(seit);
  if (!ab) return [];
  const [voelker, gemerkt] = await Promise.all([
    prisma.volk.findMany({ select: { id: true }, orderBy: { createdAt: "asc" } }),
    prisma.apibioUebertragung.findMany({ where: { art: ART } }),
  ]);
  const nachVolk = new Map(gemerkt.map((eintrag) => [eintrag.quelleId, eintrag]));

  const ergebnis: StockkartenEintrag[] = [];
  for (const { id } of voelker) {
    const karte = await stockkarteLaden(id, null, ab);
    if (!karte || karte.anzahlEintraege === 0) continue;
    const pruefwert = stockkartenPruefwert(karte, seit);
    const alt = nachVolk.get(id);
    ergebnis.push({
      volkId: id,
      name: karte.name,
      standName: karte.standName,
      anzahlEintraege: karte.anzahlEintraege,
      pruefwert,
      karte,
      zuletzt: alt ? { ergebnis: alt.ergebnis, fehler: alt.fehler, gesendetAm: alt.gesendetAm } : null,
      zuSenden: !alt || alt.pruefwert !== pruefwert || alt.ergebnis === "rejected",
    });
  }
  return ergebnis;
}

/// Schickt die Stockkarten, die neu oder geändert sind. Prüft vorher bei
/// APIBIO, ob die Kontrolle gerade Unterlagen annimmt und ab wann.
export async function stockkartenSenden(): Promise<StockkartenBericht> {
  const verbindung = await verbindungLaden();
  if ("fehler" in verbindung) return { ergebnisse: [], fehler: verbindung.fehler };
  const geprueft = await apibioStatusAbrufen();
  if ("fehler" in geprueft) return { ergebnisse: [], fehler: geprueft.fehler };
  const kontrolle = geprueft.status.inspection;
  if (!kontrolle?.acceptsDocuments) {
    return { ergebnisse: [], fehler: "Bei APIBIO läuft gerade keine Kontrolle, die Unterlagen annimmt." };
  }

  const betrieb = await prisma.betrieb.findUnique({ where: { id: "standard" }, select: { halterName: true } });
  const halter = betrieb?.halterName?.trim() || null;
  const bericht: StockkartenBericht = { ergebnisse: [], fehler: null };

  for (const eintrag of (await stockkartenLage(kontrolle.since)).filter((eintrag) => eintrag.zuSenden)) {
    const pdf = await stockkartePdfErzeugen({
      voelker: [eintrag.karte],
      zeitraum: `seit ${seitAnzeige(kontrolle.since)}`,
      titel: `Stockkarte ${eintrag.name}`,
      halter,
      erstelltAm: new Date(),
    });

    let ergebnis: DokumentErgebnis;
    if (pdf.byteLength > MAX_BYTES) {
      ergebnis = { result: "rejected", error: "Die Stockkarte ist größer als 10 MB." };
    } else {
      const formular = new FormData();
      formular.append("file", new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), dateiname(eintrag.name));
      formular.append("sourceId", eintrag.volkId);
      formular.append("note", `${eintrag.name} · ${eintrag.standName}, seit ${seitAnzeige(kontrolle.since)}`.slice(0, 200));
      const antwort = await apibioAnfrage<DokumentErgebnis>(verbindung.adresse, verbindung.schluessel, "POST", "inspection-documents", formular);
      if (!antwort.ok) {
        if (antwort.folge === "aufhoeren") {
          await prisma.apibioEinstellung.update({ where: { id: "standard" }, data: { gesperrt: true, letzterFehler: antwort.text } });
        }
        bericht.fehler = antwort.text;
        break;
      }
      ergebnis = antwort.daten;
    }

    const fehler = ergebnis.error?.slice(0, 500) ?? null;
    await prisma.apibioUebertragung.upsert({
      where: { art_quelleId: { art: ART, quelleId: eintrag.volkId } },
      create: { art: ART, quelleId: eintrag.volkId, pruefwert: eintrag.pruefwert, ergebnis: ergebnis.result, fehler },
      update: { pruefwert: eintrag.pruefwert, ergebnis: ergebnis.result, fehler, gesendetAm: new Date() },
    });
    bericht.ergebnisse.push({ volkId: eintrag.volkId, name: eintrag.name, ergebnis: ergebnis.result, fehler });
  }

  // Zahl der Stockkarten bei APIBIO auffrischen.
  if (bericht.ergebnisse.length > 0) await apibioStatusAbrufen();
  return bericht;
}
