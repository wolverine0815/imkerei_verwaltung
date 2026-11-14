import { prisma } from "@/lib/prisma";
import { anzeigeFarbe, koeniginZeile } from "@/lib/koeniginnen";
import {
  BEURTEILUNGS_KRITERIEN,
  FUETTERUNGS_ART_LABEL,
  GESAMTEINDRUCK_KRITERIUM,
  WIEGEMETHODE_LABEL,
  kriteriumEinstufung,
  stufeKurz,
} from "@/components/stockkarten-eintrag-felder";
import { FUETTERER_AKTION_LABEL, type FuettererAktion } from "@/lib/fuetterer";
import { VARROA_ZAEHLWEISE_LABEL, varroaAuswerten } from "@/lib/varroa";
import { wabenAenderungText } from "@/lib/waben";
import { gruppiertAufzaehlen, kgAnzeige } from "@/lib/honig";
import { mengeAnzeige } from "@/lib/behandlung";
import { verfahrenTitel } from "@/lib/bio-verfahren";
import { zuckerIstNaeherung, zuckerNaeherungKg, type FuetterungsEinheit } from "@/lib/fuetterung-zucker";

// Daten für den Export der Stockkarte als PDF (lib/stockkarte-pdf.tsx): lädt
// ein Volk mit seinem Verlauf und bereitet ihn als Zeilen einer Tabelle auf,
// gegliedert nach Saison (Kalenderjahr). Neuestes zuerst wie in einem
// Lebenslauf: die jüngste Saison oben, darin der jüngste Eintrag oben. Die
// Texte folgen der Volk-Seite.

export type Einstufung = "gruen" | "gelb" | "rot";

export type StockkarteZeile = {
  schluessel: string;
  datum: Date;
  /// "fuetterung": ein Eintrag, der nur eine Fütterung enthält (BeeInTouch
  /// führt Fütterungen als eigene Einträge).
  art: "durchsicht" | "fuetterung" | "behandlung" | "verfahren" | "wechsel";
  /// Nur bei Durchsichten: was im Brutraum gesehen wurde.
  sichtung: { koenigin: boolean; stifte: boolean; larven: boolean; brut: boolean; weiselzellen: boolean } | null;
  /// Besetzte Wabengassen und bebrütete Waben, z.B. "8 / 5".
  staerke: string | null;
  waben: string | null;
  varroa: { text: string; schwelle: boolean } | null;
  /// Gesamteindruck als Note.
  note: { text: string; einstufung: Einstufung | null } | null;
  fuetterung: string | null;
  bemerkungen: string[];
};

export type StockkarteSaison = {
  jahr: number;
  zeilen: StockkarteZeile[];
  kennzahlen: { titel: string; wert: string; zusatz?: string }[];
  /// Verlauf über die Saison, für kleine Diagramme (nur mit mindestens zwei Werten).
  diagramme: StockkarteDiagramm[];
  /// Ampel-Band der Bewertungen: eine Zeile je Kriterium, eine Spalte je
  /// bewerteter Durchsicht (älteste links). Null ohne Bewertung.
  bewertung: StockkarteBewertung | null;
};

export type StockkarteBewertung = {
  spalten: Date[];
  zeilen: { name: string; werte: ({ text: string; einstufung: Einstufung | null } | null)[] }[];
};

export type DiagrammPunkt = { datum: Date; wert: number };

/// "menge": y von 0 bis zum höchsten Wert. "note": Bewertung von 1 (oben,
/// beste Stufe) bis 6 (unten).
export type StockkarteDiagramm = {
  titel: string;
  einheit: string;
  art: "menge" | "note";
  linien: { name: string; farbe: string; punkte: DiagrammPunkt[] }[];
};

export type StockkarteVolk = {
  name: string;
  standName: string;
  status: string;
  steckbrief: { titel: string; wert: string }[];
  koenigin: { kennung: string; zeile: string; farbe: string | null } | null;
  notizen: string | null;
  saisons: StockkarteSaison[];
  anzahlEintraege: number;
};

const STATUS_TEXT: Record<string, string> = {
  AKTIV: "aktiv",
  AUFGELOEST: "aufgelöst",
  VERKAUFT: "verkauft",
  VERLOREN: "verloren",
};

const WECHSEL_TEXT: Record<string, string> = {
  ZUGESETZT: "zugesetzt",
  ENTNOMMEN: "entnommen",
  VERSTORBEN: "verstorben",
  VERKAUFT: "verkauft",
};

function anzahlText(anzahl: number, einzahl: string, mehrzahl: string): string {
  return `${anzahl} ${anzahl === 1 ? einzahl : mehrzahl}`;
}

function noteText(wert: number): string {
  return String(wert).replace(".", ",");
}

type Fuetterung = {
  fuetterungArt: string | null;
  fuetterungMenge: number | null;
  fuetterungEinheit: FuetterungsEinheit | null;
};

// Die Fütterung als Text, z.B. "Zuckerwasser 1:1, 4,5 l (ca. 2,8 kg Zucker)".
// Bei Zuckerwasser in kg ist die Menge der Zucker selbst. "ca." statt "≈",
// das kann die eingebaute PDF-Schrift nicht.
function fuetterungText(eintrag: Fuetterung): string | null {
  if (!eintrag.fuetterungArt) return null;
  const art = FUETTERUNGS_ART_LABEL[eintrag.fuetterungArt] ?? eintrag.fuetterungArt;
  if (eintrag.fuetterungMenge === null) return art;
  const menge = `${kgAnzeige(eintrag.fuetterungMenge)} ${eintrag.fuetterungEinheit === "LITER" ? "l" : "kg"}`;
  if (!zuckerIstNaeherung(eintrag.fuetterungArt, eintrag.fuetterungEinheit)) return `${art}, ${menge} Zucker`;
  const zucker = zuckerNaeherungKg(eintrag.fuetterungArt, eintrag.fuetterungMenge, eintrag.fuetterungEinheit);
  return zucker === null ? `${art}, ${menge}` : `${art}, ${menge} (ca. ${kgAnzeige(zucker)} kg Zucker)`;
}

// Summe der Fütterungen einer Saison für die Kennzahlen: Zucker als Näherung,
// darunter die eingetragenen Mengen je Einheit.
function fuetterungSumme(eintraege: Fuetterung[]): { wert: string; zusatz?: string } | null {
  const gefuettert = eintraege.filter((eintrag) => eintrag.fuetterungArt && eintrag.fuetterungMenge !== null);
  if (gefuettert.length === 0) return null;
  const summe = (liste: number[]) => liste.reduce((gesamt, wert) => gesamt + wert, 0);
  const zucker = summe(
    gefuettert.map((eintrag) => zuckerNaeherungKg(eintrag.fuetterungArt, eintrag.fuetterungMenge, eintrag.fuetterungEinheit) ?? 0),
  );
  const liter = summe(gefuettert.filter((eintrag) => eintrag.fuetterungEinheit === "LITER").map((eintrag) => eintrag.fuetterungMenge as number));
  const kg = summe(gefuettert.filter((eintrag) => eintrag.fuetterungEinheit !== "LITER").map((eintrag) => eintrag.fuetterungMenge as number));
  const mengen = [liter > 0 && `${kgAnzeige(liter)} l`, kg > 0 && `${kgAnzeige(kg)} kg`].filter(Boolean).join(" + ");
  if (zucker <= 0) return { wert: mengen };
  return { wert: `ca. ${kgAnzeige(zucker)} kg Zucker`, zusatz: mengen };
}

async function volkLaden(volkId: string) {
  return prisma.volk.findUnique({
    where: { id: volkId },
    include: {
      bienenstand: { select: { name: true } },
      koenigin: {
        include: {
          belegstelle: { select: { name: true } },
          begattungsStand: { select: { name: true } },
        },
      },
      brutraumZarge: { select: { name: true } },
      eintraege: {
        orderBy: [{ datum: "asc" }, { createdAt: "asc" }],
        include: {
          massnahmen: { orderBy: { createdAt: "asc" }, select: { text: true, erledigt: true } },
          honigernteAnteile: true,
          aufgesetzteHonigraeume: true,
        },
      },
      behandlungen: {
        where: { behandlung: { storniertAm: null } },
        include: { behandlung: { include: { medikament: { select: { name: true, einheit: true } } } } },
      },
      bioVerfahren: { include: { verfahren: true } },
      koeniginEreignisse: {
        where: { art: { in: ["ZUGESETZT", "ENTNOMMEN", "VERSTORBEN", "VERKAUFT"] } },
        include: { koenigin: { select: { kennung: true } } },
      },
    },
  });
}

type GeladenesVolk = NonNullable<Awaited<ReturnType<typeof volkLaden>>>;
type Eintrag = GeladenesVolk["eintraege"][number];

// Ein Eintrag, der nur eine Fütterung enthält (Notiz erlaubt): zählt nicht als
// Durchsicht und bekommt keine Sichtungspunkte.
function nurFuetterung(eintrag: Eintrag): boolean {
  if (!eintrag.fuetterungArt) return false;
  const waben = wabenAenderungText(eintrag);
  const durchgesehen =
    [
      eintrag.koeniginGesehen,
      eintrag.stifteGesehen,
      eintrag.larvenGesehen,
      eintrag.verdeckelteBrutGesehen,
      eintrag.weiselzellenGesehen,
      eintrag.drohnenbruetig,
      eintrag.drohnenbrutGeschnitten,
      eintrag.abgeschwaermt,
      eintrag.bienenAngeflogen,
      eintrag.honigGeerntet,
      eintrag.biotechnischeMassnahmen,
      eintrag.honigart,
      eintrag.umzugVonStandName,
      waben.gegeben,
      waben.entnommen,
    ].some(Boolean) ||
    [eintrag.volksstaerke, eintrag.bebrueteteWaben, eintrag.varroaAnzahl, eintrag.gewichtKg, eintrag.honigertragKg].some(
      (wert) => wert !== null && wert !== 0,
    ) ||
    BEURTEILUNGS_KRITERIEN.some((kriterium) => eintrag[kriterium.feld] !== null) ||
    eintrag.aufgesetzteHonigraeume.length > 0 ||
    eintrag.massnahmen.length > 0;
  return !durchgesehen;
}


function durchsichtZeile(eintrag: Eintrag): StockkarteZeile {
  const fuetterungAllein = nurFuetterung(eintrag);
  const varroa = varroaAuswerten({
    zaehlweise: eintrag.varroaZaehlweise,
    anzahl: eintrag.varroaAnzahl,
    gemuellTage: eintrag.varroaGemuellTage,
    bienenprobeGramm: eintrag.varroaBienenprobeGramm,
    datum: eintrag.datum,
  });
  const varroaZaehlung = [
    eintrag.varroaAnzahl !== null && `${eintrag.varroaAnzahl} Milben`,
    eintrag.varroaZaehlweise && VARROA_ZAEHLWEISE_LABEL[eintrag.varroaZaehlweise],
  ]
    .filter(Boolean)
    .join(", ");
  const waben = wabenAenderungText(eintrag);
  const staerke =
    eintrag.volksstaerke || eintrag.bebrueteteWaben
      ? `${eintrag.volksstaerke || "–"} / ${eintrag.bebrueteteWaben || "–"}`
      : null;

  const bewertungen = BEURTEILUNGS_KRITERIEN.flatMap((kriterium) => {
    const wert = eintrag[kriterium.feld];
    if (kriterium.feld === "gesamteindruck" || wert === null) return [];
    return [`${kriterium.label}: ${stufeKurz(kriterium, wert)}`];
  });
  const honigGeerntet = eintrag.honigGeerntet || eintrag.honigertragKg !== null || !!eintrag.honigart;

  const bemerkungen = [
    eintrag.umzugVonStandName && `Umzug von ${eintrag.umzugVonStandName}`,
    eintrag.drohnenbruetig && "drohnenbrütig",
    eintrag.abgeschwaermt && "abgeschwärmt",
    honigGeerntet &&
      `Honigernte: ${
        [
          eintrag.honigRaehmchenAnzahl !== null && `${eintrag.honigRaehmchenAnzahl} Rähmchen`,
          eintrag.honigertragKg !== null && `${kgAnzeige(eintrag.honigertragKg)} kg`,
          eintrag.honigart,
        ]
          .filter(Boolean)
          .join(", ") || "ja"
      }`,
    eintrag.aufgesetzteHonigraeume.length > 0 &&
      `Honigraum aufgesetzt: ${gruppiertAufzaehlen(eintrag.aufgesetzteHonigraeume.map((aufsatz) => aufsatz.bezeichnung))}`,
    eintrag.fuettererAktion &&
      `Fütterer ${(FUETTERER_AKTION_LABEL[eintrag.fuettererAktion as FuettererAktion] ?? eintrag.fuettererAktion).toLowerCase()}`,
    eintrag.gewichtKg !== null &&
      `Gewicht ${kgAnzeige(eintrag.gewichtKg)} kg${eintrag.wiegemethode ? ` (${WIEGEMETHODE_LABEL[eintrag.wiegemethode]})` : ""}`,
    (eintrag.drohnenbrutGeschnitten || eintrag.biotechnischeMassnahmen) &&
      [eintrag.drohnenbrutGeschnitten && "Drohnenbrut geschnitten", eintrag.biotechnischeMassnahmen].filter(Boolean).join(", "),
    bewertungen.length > 0 && bewertungen.join(" · "),
    eintrag.bienenAngeflogen && "Bienen haben angeflogen",
    ...eintrag.massnahmen.map((massnahme) => `Maßnahme: ${massnahme.text}${massnahme.erledigt ? " (erledigt)" : ""}`),
    eintrag.notizen,
  ].filter((text): text is string => typeof text === "string" && text.trim() !== "");

  return {
    schluessel: `e-${eintrag.id}`,
    datum: eintrag.datum,
    art: fuetterungAllein ? "fuetterung" : "durchsicht",
    sichtung: fuetterungAllein
      ? null
      : {
          koenigin: !!eintrag.koeniginGesehen,
          stifte: !!eintrag.stifteGesehen,
          larven: !!eintrag.larvenGesehen,
          brut: !!eintrag.verdeckelteBrutGesehen,
          weiselzellen: !!eintrag.weiselzellenGesehen,
        },
    staerke,
    waben: [waben.gegeben && `+ ${waben.gegeben}`, waben.entnommen && `– ${waben.entnommen}`].filter(Boolean).join("\n") || null,
    varroa: varroa
      ? { text: varroa.anzeige.replace(" (Milben je 100 Bienen)", ""), schwelle: varroa.schwelleErreicht }
      : varroaZaehlung
        ? { text: varroaZaehlung, schwelle: false }
        : null,
    note:
      eintrag.gesamteindruck !== null
        ? {
            text: noteText(eintrag.gesamteindruck),
            einstufung: kriteriumEinstufung(GESAMTEINDRUCK_KRITERIUM, eintrag.gesamteindruck),
          }
        : null,
    fuetterung: fuetterungText(eintrag),
    bemerkungen,
  };
}

function leereZeile(schluessel: string, datum: Date, art: StockkarteZeile["art"], bemerkungen: string[]): StockkarteZeile {
  return { schluessel, datum, art, sichtung: null, staerke: null, waben: null, varroa: null, note: null, fuetterung: null, bemerkungen };
}

function saisonAufbereiten(jahr: number, volk: GeladenesVolk, zeilen: StockkarteZeile[]): StockkarteSaison {
  const imJahr = <T extends { datum: Date }>(liste: T[]) => liste.filter((eintrag) => eintrag.datum.getFullYear() === jahr);
  const eintraege = imJahr(volk.eintraege);
  const durchsichten = eintraege.filter((eintrag) => !eintrag.umzugVonStandName && !nurFuetterung(eintrag));
  const behandlungen = volk.behandlungen.filter((eintrag) => eintrag.behandlung.datum.getFullYear() === jahr);
  const honigKg = eintraege.reduce((summe, eintrag) => summe + (eintrag.honigertragKg ?? 0), 0);
  const fuetterung = fuetterungSumme(eintraege);
  const varroaMax = eintraege
    .map((eintrag) =>
      varroaAuswerten({
        zaehlweise: eintrag.varroaZaehlweise,
        anzahl: eintrag.varroaAnzahl,
        gemuellTage: eintrag.varroaGemuellTage,
        bienenprobeGramm: eintrag.varroaBienenprobeGramm,
        datum: eintrag.datum,
      }),
    )
    .filter((auswertung) => auswertung !== null)
    .sort((a, b) => Number(b.schwelleErreicht) - Number(a.schwelleErreicht) || b.wert - a.wert)[0];
  const bewertet = [...durchsichten].reverse().find((eintrag) => eintrag.gesamteindruck !== null);

  const kennzahlen = [
    { titel: "Durchsichten", wert: String(durchsichten.length) },
    fuetterung && { titel: "Fütterung", ...fuetterung },
    honigKg > 0 && { titel: "Honig", wert: `${kgAnzeige(honigKg)} kg` },
    behandlungen.length > 0 && {
      titel: "Behandlungen",
      wert: String(behandlungen.length),
      zusatz: [...new Set(behandlungen.map((eintrag) => eintrag.behandlung.medikament.name))].join(", "),
    },
    varroaMax && {
      titel: "Varroa höchster Wert",
      wert: varroaMax.anzeige.replace(" (Milben je 100 Bienen)", ""),
      zusatz: varroaMax.schwelleErreicht ? "Schwelle erreicht" : undefined,
    },
    bewertet && {
      titel: "Letzter Gesamteindruck",
      wert: stufeKurz(GESAMTEINDRUCK_KRITERIUM, bewertet.gesamteindruck as number),
    },
  ].filter((kennzahl): kennzahl is StockkarteSaison["kennzahlen"][number] => !!kennzahl);

  const punkte = (wert: (eintrag: Eintrag) => number | null | undefined): DiagrammPunkt[] =>
    eintraege.flatMap((eintrag) => {
      const zahl = wert(eintrag);
      return zahl ? [{ datum: eintrag.datum, wert: zahl }] : [];
    });
  const volksstaerke = BEURTEILUNGS_KRITERIEN.find((kriterium) => kriterium.feld === "volksstaerkeEinschaetzung");
  const diagramme: StockkarteDiagramm[] = [
    {
      titel: volksstaerke?.label ?? "Volksstärke",
      einheit: "Bewertung",
      art: "note" as const,
      linien: [{ name: "Volksstärke", farbe: "#2f6f4f", punkte: punkte((eintrag) => eintrag.volksstaerkeEinschaetzung) }],
    },
  ]
    .map((diagramm) => ({ ...diagramm, linien: diagramm.linien.filter((linie) => linie.punkte.length > 0) }))
    .filter((diagramm) => diagramm.linien.reduce((summe, linie) => summe + linie.punkte.length, 0) >= 2);

  // Ampel-Band: die Volksstärke hat ihr eigenes Diagramm, die übrigen
  // Kriterien stehen hier. Gleiche Werte überdecken sich so nicht.
  const kriterien = BEURTEILUNGS_KRITERIEN.filter(
    (kriterium) =>
      kriterium.feld !== "volksstaerkeEinschaetzung" && eintraege.some((eintrag) => eintrag[kriterium.feld] !== null),
  );
  const bewertete = eintraege
    .filter((eintrag) => kriterien.some((kriterium) => eintrag[kriterium.feld] !== null))
    .sort((a, b) => a.datum.getTime() - b.datum.getTime());
  const bewertung: StockkarteBewertung | null =
    bewertete.length > 0
      ? {
          spalten: bewertete.map((eintrag) => eintrag.datum),
          zeilen: kriterien.map((kriterium) => ({
            name: kriterium.label,
            werte: bewertete.map((eintrag) => {
              const wert = eintrag[kriterium.feld];
              return wert === null ? null : { text: noteText(wert), einstufung: kriteriumEinstufung(kriterium, wert) };
            }),
          })),
        }
      : null;

  return { jahr, zeilen, kennzahlen, diagramme, bewertung };
}

// Nur was ab `ab` geschah, z.B. für die Kontrolle bei APIBIO ("Stockkarten
// ab dem 20.08.2025"). Gefiltert wird gleich nach dem Laden, damit auch die
// Kennzahlen und Diagramme nur diesen Zeitraum zeigen.
function abDatum(volk: GeladenesVolk, ab: Date): GeladenesVolk {
  return {
    ...volk,
    eintraege: volk.eintraege.filter((eintrag) => eintrag.datum >= ab),
    behandlungen: volk.behandlungen.filter((eintrag) => eintrag.behandlung.datum >= ab),
    bioVerfahren: volk.bioVerfahren.filter((eintrag) => eintrag.verfahren.beginn >= ab),
    koeniginEreignisse: volk.koeniginEreignisse.filter((ereignis) => ereignis.datum >= ab),
  };
}

/// Lädt ein Volk und bereitet seine Stockkarte auf. `jahr` begrenzt auf eine
/// Saison, ohne Angabe kommt der ganze Verlauf; `ab` lässt alles davor weg.
/// Ohne Volk: null.
export async function stockkarteLaden(volkId: string, jahr: number | null, ab: Date | null = null): Promise<StockkarteVolk | null> {
  const geladen = await volkLaden(volkId);
  if (!geladen) return null;
  const volk = ab ? abDatum(geladen, ab) : geladen;

  const zeilen: StockkarteZeile[] = [
    ...volk.eintraege.map(durchsichtZeile),
    ...volk.behandlungen.map(({ behandlung }) =>
      leereZeile(`b-${behandlung.id}`, behandlung.datum, "behandlung", [
        `Behandlung: ${behandlung.medikament.name}, ${mengeAnzeige(behandlung.mengeJeVolk, behandlung.medikament.einheit)} je Volk` +
          (behandlung.indikation ? ` (${behandlung.indikation})` : ""),
        ...(behandlung.bemerkung ? [behandlung.bemerkung] : []),
      ]),
    ),
    ...volk.bioVerfahren.map(({ verfahren }) =>
      leereZeile(`v-${verfahren.id}`, verfahren.beginn, "verfahren", [
        `Verfahren: ${verfahrenTitel(verfahren.art, verfahren.bezeichnung)}`,
        ...(verfahren.bemerkung ? [verfahren.bemerkung] : []),
      ]),
    ),
    ...volk.koeniginEreignisse.map((ereignis) =>
      leereZeile(`k-${ereignis.id}`, ereignis.datum, "wechsel", [
        `Königin ${ereignis.koenigin.kennung} ${WECHSEL_TEXT[ereignis.art] ?? ereignis.art.toLowerCase()}`,
        ...(ereignis.notiz ? [ereignis.notiz] : []),
      ]),
    ),
    // Jüngster Eintrag zuerst.
  ].sort((a, b) => b.datum.getTime() - a.datum.getTime());

  const jahre = [...new Set(zeilen.map((zeile) => zeile.datum.getFullYear()))]
    .filter((wert) => jahr === null || wert === jahr)
    // Neueste Saison zuerst.
    .sort((a, b) => b - a);
  const saisons = jahre.map((wert) =>
    saisonAufbereiten(
      wert,
      volk,
      zeilen.filter((zeile) => zeile.datum.getFullYear() === wert),
    ),
  );

  const zarge = volk.brutraumZarge
    ? `${volk.brutraumZargenAnzahl > 1 ? `${volk.brutraumZargenAnzahl} × ` : ""}${volk.brutraumZarge.name}`
    : null;
  const farbe = volk.koenigin ? anzeigeFarbe(volk.koenigin.jahrgang, volk.koenigin.zeichenFarbe) : null;

  return {
    name: volk.name,
    standName: volk.bienenstand.name,
    status: STATUS_TEXT[volk.status] ?? volk.status,
    steckbrief: [
      { titel: "Stand", wert: volk.bienenstand.name },
      { titel: "Status", wert: STATUS_TEXT[volk.status] ?? volk.status },
      ...(volk.rasse ? [{ titel: "Rasse", wert: volk.rasse }] : []),
      ...(zarge ? [{ titel: "Brutraum", wert: zarge }] : []),
      { titel: "Einträge", wert: anzahlText(saisons.reduce((summe, saison) => summe + saison.zeilen.length, 0), "Eintrag", "Einträge") },
    ],
    koenigin: volk.koenigin
      ? { kennung: volk.koenigin.kennung, zeile: koeniginZeile(volk.koenigin), farbe: farbe?.hex ?? null }
      : null,
    notizen: volk.notizen?.trim() || null,
    saisons,
    anzahlEintraege: saisons.reduce((summe, saison) => summe + saison.zeilen.length, 0),
  };
}

/// Jahre, für die ein Volk Einträge hat - Auswahl beim Export, neueste zuerst.
export async function stockkarteJahre(volkIds: string[]): Promise<number[]> {
  const [eintraege, behandlungen] = await Promise.all([
    prisma.stockkartenEintrag.findMany({ where: { volkId: { in: volkIds } }, select: { datum: true } }),
    prisma.behandlungVolk.findMany({
      where: { volkId: { in: volkIds } },
      select: { behandlung: { select: { datum: true } } },
    }),
  ]);
  const jahre = new Set([
    ...eintraege.map((eintrag) => eintrag.datum.getFullYear()),
    ...behandlungen.map((eintrag) => eintrag.behandlung.datum.getFullYear()),
  ]);
  return [...jahre].sort((a, b) => b - a);
}
