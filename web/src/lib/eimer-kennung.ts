// Kennungen für einzeln geführte Eimer vergeben (siehe eimer-kennung-text.ts).
// Die laufende Nummer zählt je Kürzel und Jahr, gesucht wird die höchste
// schon vergebene - so gibt es keine Kennung doppelt, auch wenn zwei Sorten
// dasselbe Kürzel haben. Eine gelöschte Nummer wird nicht neu vergeben,
// solange eine höhere existiert.

import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { kennungKuerzel, kennungText } from "@/lib/eimer-kennung-text";
import { istEimerGebinde } from "@/lib/eimer";
import { kategorieAusQuellen, type Kategorie } from "@/lib/apibio/zuordnung";
import { EIMER_ERFASST_GRUND, istUmlagernGrund } from "@/lib/umlagern";

type Tx = Prisma.TransactionClient;

async function hoechsteNummer(tx: Tx, praefix: string): Promise<number> {
  const vorhanden = await tx.eimer.findMany({ where: { kennung: { startsWith: praefix } }, select: { kennung: true } });
  return vorhanden.reduce((max, eintrag) => {
    const zahl = Number(eintrag.kennung?.slice(praefix.length));
    return Number.isInteger(zahl) && zahl > max ? zahl : max;
  }, 0);
}

/// `anzahl` neue Kennungen für Eimer dieser Sorte (Name) aus diesem Jahr.
export async function neueKennungen(tx: Tx, name: string | null, jahr: number, anzahl: number): Promise<string[]> {
  const kuerzel = kennungKuerzel(name);
  const start = await hoechsteNummer(tx, `${kuerzel}-${jahr}-`);
  return Array.from({ length: anzahl }, (_, index) => kennungText(kuerzel, jahr, start + index + 1));
}

/// Name für das Kürzel: die Sorte, ohne Sorte das Erzeugnis.
export async function kennungsName(tx: Tx, erzeugnistypId: string, sorteId: string | null): Promise<string | null> {
  if (sorteId) {
    const sorte = await tx.sorte.findUnique({ where: { id: sorteId }, select: { name: true } });
    if (sorte) return sorte.name;
  }
  return (await tx.erzeugnistyp.findUnique({ where: { id: erzeugnistypId }, select: { name: true } }))?.name ?? null;
}

/// Ältere Eimer ohne Kennung nachtragen: Sorte und Jahr aus ihrem ersten
/// Zugang, Reihenfolge nach Einlagerdatum und Nummer. Tut nichts, wenn alle
/// eine haben (eine schnelle Zählung), und stört das Laden nie.
export async function fehlendeKennungenNachtragen(): Promise<void> {
  try {
    if ((await prisma.eimer.count({ where: { kennung: null } })) === 0) return;
    await prisma.$transaction(async (tx) => {
      const eimer = await tx.eimer.findMany({
        where: { kennung: null },
        select: {
          id: true,
          nummer: true,
          createdAt: true,
          erzeugnistyp: { select: { name: true } },
          buchungen: {
            where: { menge: { gt: 0 } },
            orderBy: { datum: "asc" },
            take: 1,
            select: { datum: true, sorte: { select: { name: true } } },
          },
        },
      });
      const sortiert = eimer
        .map((eintrag) => ({
          id: eintrag.id,
          nummer: eintrag.nummer,
          datum: eintrag.buchungen[0]?.datum ?? eintrag.createdAt,
          name: eintrag.buchungen[0]?.sorte?.name ?? eintrag.erzeugnistyp.name,
        }))
        .sort((a, b) => a.datum.getTime() - b.datum.getTime() || a.nummer - b.nummer);
      const naechste = new Map<string, number>();
      for (const eintrag of sortiert) {
        const kuerzel = kennungKuerzel(eintrag.name);
        const jahr = eintrag.datum.getFullYear();
        const praefix = `${kuerzel}-${jahr}-`;
        const nummer = (naechste.get(praefix) ?? (await hoechsteNummer(tx, praefix))) + 1;
        naechste.set(praefix, nummer);
        await tx.eimer.update({ where: { id: eintrag.id }, data: { kennung: kennungText(kuerzel, jahr, nummer) } });
      }
    });
  } catch {
    // z.B. Helfer mit "Nur lesen" - dann beim nächsten Aufruf des Admins.
  }
}

/// Eimer und Hobbocks, die nur als Anzahl im Lager stehen (von vor der
/// Umstellung auf "immer einzeln" oder aus dem Abfüllen in kleinere Eimer),
/// bekommen je einen eigenen Datensatz mit Nennwert und Kennung. Gebucht
/// wird ein Paar wie beim Umlagern (Abgang als Anzahl, Zugang je Eimer), am
/// Bestand ändert sich nichts.
export async function eimerOhneDatensatzErfassen(): Promise<void> {
  try {
    const buchungen = await prisma.erzeugnisBuchung.findMany({
      where: { gebinde: { isNot: null } },
      orderBy: { datum: "asc" },
      select: {
        erzeugnistypId: true,
        sorteId: true,
        zustand: true,
        gebindeId: true,
        lagerortId: true,
        anzahl: true,
        menge: true,
        datum: true,
        grund: true,
        eimerId: true,
        kategorie: true,
        gebinde: { select: { name: true, inhalt: true } },
      },
    });
    type Posten = {
      erzeugnistypId: string;
      sorteId: string | null;
      zustand: string | null;
      gebindeId: string;
      lagerortId: string | null;
      inhalt: number;
      anzahl: number;
      eimer: Map<string, number>;
      erstesDatum: Date;
      /// Kategorien der Zugänge, damit erfasste Eimer Bio bleiben.
      kategorien: (Kategorie | null)[];
    };
    const posten = new Map<string, Posten>();
    for (const b of buchungen) {
      if (!b.gebindeId || !b.gebinde || !istEimerGebinde(b.gebinde.name)) continue;
      const schluessel = [b.erzeugnistypId, b.sorteId, b.zustand, b.gebindeId, b.lagerortId].join("|");
      const p = posten.get(schluessel) ?? {
        erzeugnistypId: b.erzeugnistypId,
        sorteId: b.sorteId,
        zustand: b.zustand,
        gebindeId: b.gebindeId,
        lagerortId: b.lagerortId,
        inhalt: b.gebinde.inhalt,
        anzahl: 0,
        eimer: new Map<string, number>(),
        erstesDatum: b.datum,
        kategorien: [],
      };
      p.anzahl += b.anzahl ?? 0;
      if (b.eimerId) p.eimer.set(b.eimerId, (p.eimer.get(b.eimerId) ?? 0) + b.menge);
      if (b.menge > 0 && !istUmlagernGrund(b.grund) && b.datum < p.erstesDatum) p.erstesDatum = b.datum;
      if (b.menge > 0) p.kategorien.push(b.kategorie);
      posten.set(schluessel, p);
    }
    const offen = [...posten.values()]
      .map((p) => ({ ...p, fehlen: p.anzahl - [...p.eimer.values()].filter((menge) => menge >= 0.0005).length }))
      .filter((p) => p.fehlen > 0);
    if (offen.length === 0) return;

    await prisma.$transaction(async (tx) => {
      for (const p of offen) {
        const hoechste = await tx.eimer.aggregate({ where: { erzeugnistypId: p.erzeugnistypId }, _max: { nummer: true } });
        let nummer = hoechste._max.nummer ?? 0;
        const kennungen = await neueKennungen(
          tx,
          await kennungsName(tx, p.erzeugnistypId, p.sorteId),
          p.erstesDatum.getFullYear(),
          p.fehlen
        );
        // Gleicher Zeitstempel für beide Hälften: Löschen nimmt sie zusammen.
        const createdAt = new Date();
        const basis = {
          erzeugnistypId: p.erzeugnistypId,
          sorteId: p.sorteId,
          zustand: p.zustand,
          gebindeId: p.gebindeId,
          lagerortId: p.lagerortId,
          datum: p.erstesDatum,
          grund: EIMER_ERFASST_GRUND,
          createdAt,
        };
        await tx.erzeugnisBuchung.create({
          data: { ...basis, anzahl: -p.fehlen, menge: -Math.round(p.inhalt * p.fehlen * 1000) / 1000 },
        });
        const kategorie = kategorieAusQuellen(p.kategorien).kategorie;
        for (const kennung of kennungen) {
          nummer += 1;
          const eimer = await tx.eimer.create({ data: { erzeugnistypId: p.erzeugnistypId, nummer, kennung } });
          await tx.erzeugnisBuchung.create({ data: { ...basis, anzahl: 1, menge: p.inhalt, eimerId: eimer.id, kategorie } });
        }
      }
    });
  } catch {
    // z.B. Helfer mit "Nur lesen" - dann beim nächsten Aufruf des Admins.
  }
}

/// Alles nachtragen, was ein einzeln geführter Eimer braucht.
export async function eimerNachtragen(): Promise<void> {
  // Erst die vorhandenen Eimer (die älteren Nummern), dann die neu erfassten.
  await fehlendeKennungenNachtragen();
  await eimerOhneDatensatzErfassen();
}
