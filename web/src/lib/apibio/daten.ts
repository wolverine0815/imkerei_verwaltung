import { prisma } from "@/lib/prisma";
import {
  abfuellZeilen,
  ernteZeilen,
  lagerZeile,
  planen,
  standZeile,
  type AbfuellZeile,
  type ApibioArt,
  type BuchungQuelle,
  type ErnteZeile,
  type Kategorie,
  type Plan,
  type StandZeile,
  type Uebersprungen,
  type Zeile,
} from "@/lib/apibio/zuordnung";

// Lädt aus der Datenbank, was an APIBIO gehen kann, und vergleicht es mit dem
// Protokoll (ApibioUebertragung). Ergebnis ist je Art ein Plan: was neu oder
// geändert ist, was zurückgezogen wird. Die Zuordnung selbst steht in
// lib/apibio/zuordnung.ts.

export type ApibioPlaene = {
  stand: Plan<StandZeile>;
  lager: Plan<StandZeile>;
  ernte: Plan<ErnteZeile>;
  abfuellung: Plan<AbfuellZeile>;
};

export type ApibioHinweis = { art: ApibioArt; quelleId: string; beschriftung: string; ergebnis: string; fehler: string | null };

export type ApibioLage = {
  plaene: ApibioPlaene;
  uebersprungen: Uebersprungen[];
  /// Zeilen, die APIBIO abgelehnt oder gesperrt (bestätigt) hat.
  hinweise: ApibioHinweis[];
  beschriftungen: Map<string, string>;
};

const PRODUKT_TEXT: Record<string, string> = {
  HONEY: "Honig",
  WAX: "Wachs",
  POLLEN: "Pollen",
  PROPOLIS: "Propolis",
  BEE_BREAD: "Perga",
};

function tagAnzeige(tag: string): string {
  const [jahr, monat, t] = tag.split("-");
  return `${t}.${monat}.${jahr}`;
}

/// Kurze Beschreibung einer Zeile für die Seite "An APIBIO senden".
export function beschriftung(art: ApibioArt, zeile: Zeile): string {
  if (art === "stand") return `Bienenstand ${(zeile as StandZeile).name}`;
  if (art === "lager") return `Lager ${(zeile as StandZeile).name}`;
  if (art === "ernte") {
    const ernte = zeile as ErnteZeile;
    return `Ernte ${tagAnzeige(ernte.date)}: ${ernte.quantityKg.toLocaleString("de-DE")} kg ${PRODUKT_TEXT[ernte.product]}${ernte.variety ? ` (${ernte.variety})` : ""}`;
  }
  const abfuellung = zeile as AbfuellZeile;
  return `Abfüllung ${tagAnzeige(abfuellung.date)}: ${abfuellung.unitCount} × ${abfuellung.unitSizeG} g ${PRODUKT_TEXT[abfuellung.product]}${abfuellung.variety ? ` (${abfuellung.variety})` : ""}`;
}

const GELOESCHT: Record<ApibioArt, string> = {
  stand: "Gelöschter Bienenstand",
  lager: "Gelöschter Lagerort",
  ernte: "Gelöschte Ernte",
  abfuellung: "Gelöschte Abfüllung",
};

export async function apibioLageLaden(): Promise<ApibioLage> {
  const [staende, lagerorte, buchungen, gemerkt] = await Promise.all([
    prisma.bienenstand.findMany({
      select: { id: true, name: true, strasse: true, ort: true, breitengrad: true, laengengrad: true, standtyp: true, archiviert: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.lagerort.findMany({ select: { id: true, name: true }, orderBy: { createdAt: "asc" } }),
    prisma.erzeugnisBuchung.findMany({
      where: { grund: { in: ["Ernte", "Abfüllen", "Schwund"] } },
      select: {
        id: true,
        datum: true,
        menge: true,
        grund: true,
        zustand: true,
        gebindeId: true,
        anzahl: true,
        kategorie: true,
        erzeugnistyp: { select: { name: true, einheit: true } },
        sorte: { select: { name: true } },
        gebinde: { select: { inhalt: true } },
      },
      orderBy: { datum: "asc" },
    }),
    prisma.apibioUebertragung.findMany(),
  ]);

  const quellen: BuchungQuelle[] = buchungen.map((buchung) => ({
    id: buchung.id,
    datum: buchung.datum,
    menge: buchung.menge,
    grund: buchung.grund,
    erzeugnis: buchung.erzeugnistyp.name,
    einheit: buchung.erzeugnistyp.einheit,
    sorte: buchung.sorte?.name ?? null,
    zustand: buchung.zustand,
    gebindeId: buchung.gebindeId,
    gebindeInhalt: buchung.gebinde?.inhalt ?? null,
    anzahl: buchung.anzahl,
    kategorie: (buchung.kategorie as Kategorie | null) ?? null,
  }));

  const ernten = ernteZeilen(quellen);
  const abfuellungen = abfuellZeilen(quellen);
  const aktuell: Record<ApibioArt, Zeile[]> = {
    stand: staende.map(standZeile),
    lager: lagerorte.map(lagerZeile),
    ernte: ernten.zeilen,
    abfuellung: abfuellungen.zeilen,
  };
  const nachArt = (art: ApibioArt) => gemerkt.filter((eintrag) => eintrag.art === art);

  const beschriftungen = new Map<string, string>();
  for (const [art, zeilen] of Object.entries(aktuell) as [ApibioArt, Zeile[]][]) {
    for (const zeile of zeilen) beschriftungen.set(`${art}|${zeile.sourceId}`, beschriftung(art, zeile));
  }

  const hinweise = gemerkt
    // Stockkarten haben ihren eigenen Abschnitt (lib/apibio/stockkarten.ts).
    .filter((eintrag) => eintrag.art in GELOESCHT && (eintrag.ergebnis === "locked" || eintrag.ergebnis === "rejected"))
    .map((eintrag) => ({
      art: eintrag.art as ApibioArt,
      quelleId: eintrag.quelleId,
      beschriftung: beschriftungen.get(`${eintrag.art}|${eintrag.quelleId}`) ?? GELOESCHT[eintrag.art as ApibioArt] ?? eintrag.art,
      ergebnis: eintrag.ergebnis,
      fehler: eintrag.fehler,
    }));

  return {
    plaene: {
      stand: planen(aktuell.stand as StandZeile[], nachArt("stand"), false),
      lager: planen(aktuell.lager as StandZeile[], nachArt("lager"), false),
      ernte: planen(ernten.zeilen, nachArt("ernte"), true),
      abfuellung: planen(abfuellungen.zeilen, nachArt("abfuellung"), true),
    },
    uebersprungen: [...ernten.uebersprungen, ...abfuellungen.uebersprungen],
    hinweise,
    beschriftungen,
  };
}
