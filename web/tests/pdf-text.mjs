// Textstücke einer PDF wie in src/lib/bit-import/pdf-lesen.ts, nur in Node
// statt im Browser (pdf.js ohne Worker). Für die Tests des BeeInTouch-Imports.
import { readFile } from "node:fs/promises";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

export async function pdfTextStuecke(pfad) {
  const daten = new Uint8Array(await readFile(pfad));
  const aufgabe = pdfjs.getDocument({ data: daten, isEvalSupported: false, useSystemFonts: false, verbosity: 0 });
  try {
    const pdf = await aufgabe.promise;
    const items = [];
    for (let nummer = 1; nummer <= pdf.numPages; nummer++) {
      const seite = await pdf.getPage(nummer);
      const hoehe = seite.view[3] - seite.view[1];
      const inhalt = await seite.getTextContent();
      for (const stueck of inhalt.items) {
        if (!("str" in stueck)) continue;
        items.push({
          str: stueck.str,
          x: stueck.transform[4],
          y: stueck.transform[5] - seite.view[1],
          w: stueck.width,
          h: Math.hypot(stueck.transform[2], stueck.transform[3]),
          seite: nummer,
          seitenHoehe: hoehe,
        });
      }
    }
    return items;
  } finally {
    await aufgabe.destroy();
  }
}
