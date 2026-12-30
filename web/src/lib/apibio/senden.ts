import { prisma } from "@/lib/prisma";
import { entschluesseln } from "@/lib/geheim";
import { apibioAnfrage, type ApibioStatus, type ZeilenErgebnis } from "@/lib/apibio/abruf";
import { apibioLageLaden, beschriftung } from "@/lib/apibio/daten";
import { pakete, pruefwert, RUECKZUG_PRUEFWERT, type ApibioArt, type Rueckzug, type Zeile } from "@/lib/apibio/zuordnung";

// Senden an die APIBIO Verwaltung: erst Bienenstände und Lager, dann Ernten,
// dann Abfüllungen, je in Paketen bis 200 Zeilen. Nach jeder Antwort wird je
// Zeile gemerkt, was APIBIO gesagt hat (ApibioUebertragung). Läuft immer auf
// dem Server, der Schlüssel verlässt ihn nur im Kopf der Anfrage.
//
// Aufrufer legen den Lauf in mitSchema(BASIS_SCHEMA, ...): die Verbindung
// gehört zum Hauptzugang, und die Protokollzeilen sollen nicht in der Historie
// landen.

export type SendeErgebnis = { art: ApibioArt; quelleId: string; beschriftung: string; ergebnis: string; fehler: string | null };

export type SendeBericht = {
  ergebnisse: SendeErgebnis[];
  /// Gesetzt, wenn der Lauf abgebrochen ist (Schlüssel, Netz, APIBIO).
  fehler: string | null;
};

const PAKET = 200;
const STUNDE_MS = 60 * 60 * 1000;

export type Verbindung = { adresse: string; schluessel: string };

export async function verbindungLaden(): Promise<Verbindung | { fehler: string }> {
  const einstellung = await prisma.apibioEinstellung.findUnique({ where: { id: "standard" } });
  if (!einstellung) return { fehler: "Die Verbindung zu APIBIO ist nicht eingerichtet." };
  const schluessel = entschluesseln(einstellung.schluesselVerschluesselt);
  if (!schluessel) return { fehler: "Der gespeicherte Schlüssel lässt sich nicht mehr lesen. Bitte neu eintragen." };
  return { adresse: einstellung.adresse, schluessel };
}

/// Fragt /status ab und merkt sich Name, Bio-Status und offene Vorschläge.
export async function apibioStatusAbrufen(): Promise<{ status: ApibioStatus } | { fehler: string }> {
  const verbindung = await verbindungLaden();
  if ("fehler" in verbindung) return verbindung;
  const antwort = await apibioAnfrage<ApibioStatus>(verbindung.adresse, verbindung.schluessel, "GET", "status");
  if (!antwort.ok) {
    await prisma.apibioEinstellung.update({
      where: { id: "standard" },
      data: { letzterFehler: antwort.text, ...(antwort.folge === "aufhoeren" ? { gesperrt: true } : {}) },
    });
    return { fehler: antwort.text };
  }
  const status = antwort.daten;
  await prisma.apibioEinstellung.update({
    where: { id: "standard" },
    data: {
      geprueftAm: new Date(),
      kontoName: status.account?.name ?? null,
      bioStatus: status.organic?.status ?? null,
      bioSeit: status.organic?.since ?? null,
      offeneVorschlaege: (status.proposals?.harvests ?? 0) + (status.proposals?.packagings ?? 0),
      kontrolleJahr: status.inspection?.year ?? null,
      kontrolleNimmtAn: status.inspection?.acceptsDocuments === true,
      kontrolleSeit: status.inspection?.since ?? null,
      kontrolleBedarf: status.inspection?.documentsRequest?.trim() || null,
      kontrolleStockkarten: status.inspection?.stockCards ?? null,
      gesperrt: false,
      letzterFehler: null,
    },
  });
  return { status };
}

/// Ein Endpunkt mit seinen Zeilen. Bei 413 werden die Pakete halbiert.
async function endpunktSenden(
  verbindung: Verbindung,
  pfad: string,
  feld: string,
  zeilen: (Zeile | Rueckzug)[],
): Promise<{ ergebnisse: ZeilenErgebnis[] } | { abbruch: Extract<Awaited<ReturnType<typeof apibioAnfrage>>, { ok: false }> }> {
  const ergebnisse: ZeilenErgebnis[] = [];
  const warteschlange = pakete(zeilen, PAKET);
  while (warteschlange.length > 0) {
    const paket = warteschlange.shift() as (Zeile | Rueckzug)[];
    const antwort = await apibioAnfrage<{ results?: ZeilenErgebnis[] }>(verbindung.adresse, verbindung.schluessel, "POST", pfad, { [feld]: paket });
    if (!antwort.ok) {
      if (antwort.folge === "teilen" && paket.length > 1) {
        const mitte = Math.ceil(paket.length / 2);
        warteschlange.unshift(paket.slice(0, mitte), paket.slice(mitte));
        continue;
      }
      return { abbruch: antwort };
    }
    ergebnisse.push(...(antwort.daten.results ?? []));
  }
  return { ergebnisse };
}

/// Sendet alles, was neu oder geändert ist. Gibt je Zeile das Ergebnis zurück.
export async function apibioSenden(): Promise<SendeBericht> {
  const verbindung = await verbindungLaden();
  if ("fehler" in verbindung) return { ergebnisse: [], fehler: verbindung.fehler };

  const lage = await apibioLageLaden();
  const bericht: SendeBericht = { ergebnisse: [], fehler: null };

  // Bienenstände und Lager gehen gemeinsam an /sites.
  const schritte: { pfad: string; feld: string; teile: { art: ApibioArt; zeilen: (Zeile | Rueckzug)[]; vergessen: string[] }[] }[] = [
    {
      pfad: "sites",
      feld: "sites",
      teile: [
        { art: "stand", zeilen: lage.plaene.stand.senden, vergessen: [] },
        { art: "lager", zeilen: lage.plaene.lager.senden, vergessen: [] },
      ],
    },
    {
      pfad: "harvests",
      feld: "harvests",
      teile: [{ art: "ernte", zeilen: [...lage.plaene.ernte.senden, ...lage.plaene.ernte.zurueckziehen], vergessen: lage.plaene.ernte.vergessen }],
    },
    {
      pfad: "packagings",
      feld: "packagings",
      teile: [
        { art: "abfuellung", zeilen: [...lage.plaene.abfuellung.senden, ...lage.plaene.abfuellung.zurueckziehen], vergessen: lage.plaene.abfuellung.vergessen },
      ],
    },
  ];

  for (const schritt of schritte) {
    for (const teil of schritt.teile) {
      if (teil.vergessen.length > 0) {
        await prisma.apibioUebertragung.deleteMany({ where: { art: teil.art, quelleId: { in: teil.vergessen } } });
      }
    }
    const zeilen = schritt.teile.flatMap((teil) => teil.zeilen);
    if (zeilen.length === 0) continue;
    const artVon = new Map<string, ApibioArt>();
    const zeileVon = new Map<string, Zeile | Rueckzug>();
    for (const teil of schritt.teile) {
      for (const zeile of teil.zeilen) {
        artVon.set(zeile.sourceId, teil.art);
        zeileVon.set(zeile.sourceId, zeile);
      }
    }

    const ergebnis = await endpunktSenden(verbindung, schritt.pfad, schritt.feld, zeilen);
    if ("abbruch" in ergebnis) {
      await abbruchMerken(ergebnis.abbruch);
      bericht.fehler = ergebnis.abbruch.text;
      return bericht;
    }

    for (const zeilenErgebnis of ergebnis.ergebnisse) {
      const art = artVon.get(zeilenErgebnis.sourceId);
      const zeile = zeileVon.get(zeilenErgebnis.sourceId);
      if (!art || !zeile) continue;
      const istRueckzug = "withdrawn" in zeile;
      const wert = istRueckzug ? RUECKZUG_PRUEFWERT : pruefwert(zeile as Zeile);
      const fehler = zeilenErgebnis.error?.slice(0, 500) ?? null;
      await prisma.apibioUebertragung.upsert({
        where: { art_quelleId: { art, quelleId: zeilenErgebnis.sourceId } },
        create: { art, quelleId: zeilenErgebnis.sourceId, pruefwert: wert, ergebnis: zeilenErgebnis.result, fehler },
        update: { pruefwert: wert, ergebnis: zeilenErgebnis.result, fehler, gesendetAm: new Date() },
      });
      bericht.ergebnisse.push({
        art,
        quelleId: zeilenErgebnis.sourceId,
        beschriftung: istRueckzug
          ? (lage.beschriftungen.get(`${art}|${zeilenErgebnis.sourceId}`) ?? (art === "ernte" ? "Gelöschte Ernte" : "Gelöschte Abfüllung"))
          : beschriftung(art, zeile as Zeile),
        ergebnis: zeilenErgebnis.result,
        fehler,
      });
    }
  }

  await prisma.apibioEinstellung.update({
    where: { id: "standard" },
    data: { letzterLauf: new Date(), letzterFehler: null, fehlversuche: 0, naechsterVersuch: null },
  });
  return bericht;
}

// Merkt sich einen abgebrochenen Lauf: bei 401/403 aufhören, bis Adresse oder
// Schlüssel neu gespeichert sind; sonst später erneut, mit steigender Wartezeit
// (15 min, 30 min, 1 h ... höchstens 24 h) bzw. nach Retry-After.
async function abbruchMerken(abbruch: { folge: string; text: string; wartenSekunden?: number }) {
  const einstellung = await prisma.apibioEinstellung.findUnique({ where: { id: "standard" }, select: { fehlversuche: true } });
  const versuche = (einstellung?.fehlversuche ?? 0) + 1;
  const warten = abbruch.wartenSekunden ? abbruch.wartenSekunden * 1000 : Math.min(2 ** (versuche - 1) * 15 * 60 * 1000, 24 * STUNDE_MS);
  await prisma.apibioEinstellung.update({
    where: { id: "standard" },
    data: {
      letzterLauf: new Date(),
      letzterFehler: abbruch.text,
      ...(abbruch.folge === "aufhoeren"
        ? { gesperrt: true }
        : { fehlversuche: versuche, naechsterVersuch: new Date(Date.now() + warten) }),
    },
  });
}
