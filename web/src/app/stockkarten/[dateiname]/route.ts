import { readFile } from "fs/promises";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { uploadPfad } from "@/lib/uploads";

// Liefert eine exportierte Stockkarte aus - wie /lagerlisten/[dateiname]:
// ohne "?download=1" zeigt der Browser das PDF an, mit dem Zusatz lädt er es
// herunter. Der Zugriff läuft über die Datenbank, ein erratener Dateiname
// allein reicht nicht.
export async function GET(
  request: Request,
  context: { params: Promise<{ dateiname: string }> },
) {
  const { dateiname } = await context.params;

  const stockkarte = await prisma.stockkarteDatei.findFirst({ where: { dateiname } });
  if (!stockkarte) {
    return new NextResponse("Stockkarte nicht gefunden", { status: 404 });
  }

  const herunterladen = new URL(request.url).searchParams.get("download") === "1";
  const inhalt = await readFile(await uploadPfad(stockkarte.dateiname));

  return new NextResponse(new Uint8Array(inhalt), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${herunterladen ? "attachment" : "inline"}; filename="${stockkarte.originalDateiname}"`,
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
