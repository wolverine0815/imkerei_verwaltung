"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { bildDateiLoeschen, dateiSpeichern } from "@/lib/uploads";
import { stockkarteLaden } from "@/lib/stockkarte-export";
import { stockkartePdfErzeugen } from "@/lib/stockkarte-pdf";

// Stockkarte als PDF: ein Volk oder alle Völker eines Stands, für eine Saison
// oder den ganzen Verlauf. Wie Behandlungsnachweis und Lagerliste ein fester
// Stand vom Erstelltag, der im Upload-Verzeichnis liegt und unter Dokumente
// erscheint. Ein neuer Export mit demselben Umfang (Volk bzw. Stand und Jahr)
// ersetzt den alten, andere Jahre bleiben liegen.

function dateinameTeil(text: string): string {
  return (
    text
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/ß/g, "ss")
      .replace(/[^A-Za-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "Volk"
  );
}

function pfadeNeuLaden(volkIds: string[], bienenstandId: string | null) {
  for (const volkId of volkIds) revalidatePath(`/voelker/${volkId}`);
  if (bienenstandId) revalidatePath(`/bienenstaende/${bienenstandId}`);
  revalidatePath("/dokumente");
}

export async function stockkarteErstellen(formData: FormData): Promise<{ fehler: string } | void> {
  const volkId = String(formData.get("volkId") ?? "") || null;
  const bienenstandId = volkId ? null : String(formData.get("bienenstandId") ?? "") || null;
  const jahrText = String(formData.get("jahr") ?? "");
  const jahr = jahrText === "" || jahrText === "alle" ? null : Number(jahrText);
  if (jahr !== null && (!Number.isInteger(jahr) || jahr < 1900 || jahr > 2200)) {
    return { fehler: "Unbekannte Saison." };
  }
  if (!volkId && !bienenstandId) return { fehler: "Kein Volk und kein Stand gewählt." };

  // Beim Stand: alle Völker, die gerade dort stehen, aktive zuerst.
  const stand = bienenstandId
    ? await prisma.bienenstand.findUnique({
        where: { id: bienenstandId },
        select: { name: true, voelker: { select: { id: true, status: true, name: true }, orderBy: { createdAt: "asc" } } },
      })
    : null;
  if (bienenstandId && !stand) return { fehler: "Diesen Stand gibt es nicht mehr." };
  const volkIds = volkId
    ? [volkId]
    : (stand?.voelker ?? [])
        .sort((a, b) => Number(b.status === "AKTIV") - Number(a.status === "AKTIV"))
        .map((volk) => volk.id);
  if (volkIds.length === 0) return { fehler: "An diesem Stand steht kein Volk." };

  const voelker = (await Promise.all(volkIds.map((id) => stockkarteLaden(id, jahr)))).filter(
    (volk): volk is NonNullable<typeof volk> => volk !== null,
  );
  if (voelker.length === 0) return { fehler: "Dieses Volk gibt es nicht mehr." };

  const erstelltAm = new Date();
  const zeitraum = jahr === null ? "gesamter Verlauf" : `Saison ${jahr}`;
  const bezeichnung = volkId ? `${voelker[0].name} · ${voelker[0].standName}` : `Stand ${stand?.name ?? ""}`;
  const betrieb = await prisma.betrieb.findUnique({ where: { id: "standard" }, select: { halterName: true } });

  const inhalt = await stockkartePdfErzeugen({
    voelker,
    zeitraum,
    titel: `Stockkarte ${bezeichnung}`,
    halter: betrieb?.halterName?.trim() || null,
    erstelltAm,
  });
  const { dateiname, groesse } = await dateiSpeichern(inhalt, ".pdf");

  const alte = await prisma.stockkarteDatei.findMany({
    where: { volkId, bienenstandId, jahr },
    select: { id: true, dateiname: true },
  });
  const name = volkId ? voelker[0].name : (stand?.name ?? "Stand");
  await prisma.stockkarteDatei.create({
    data: {
      volkId,
      bienenstandId,
      jahr,
      bezeichnung,
      dateiname,
      originalDateiname: `Stockkarte-${dateinameTeil(name)}-${jahr ?? "gesamt"}.pdf`,
      groesse,
      anzahlVoelker: voelker.length,
      anzahlEintraege: voelker.reduce((summe, volk) => summe + volk.anzahlEintraege, 0),
    },
  });
  if (alte.length > 0) {
    await prisma.stockkarteDatei.deleteMany({ where: { id: { in: alte.map((alt) => alt.id) } } });
    for (const alt of alte) await bildDateiLoeschen(alt.dateiname);
  }

  pfadeNeuLaden(volkIds, bienenstandId);
}

export async function stockkarteLoeschen(stockkarteId: string) {
  const stockkarte = await prisma.stockkarteDatei.findUniqueOrThrow({
    where: { id: stockkarteId },
    select: { dateiname: true, volkId: true, bienenstandId: true },
  });

  await prisma.stockkarteDatei.delete({ where: { id: stockkarteId } });
  await bildDateiLoeschen(stockkarte.dateiname);

  pfadeNeuLaden(stockkarte.volkId ? [stockkarte.volkId] : [], stockkarte.bienenstandId);
}
