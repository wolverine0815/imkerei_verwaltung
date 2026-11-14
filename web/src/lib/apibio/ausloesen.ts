import { after } from "next/server";
import { BASIS_SCHEMA } from "@/lib/datenbank";
import { istDemo } from "@/lib/demo";
import { aktuellesKonto } from "@/lib/konto";
import { mitSchema, prisma } from "@/lib/prisma";
import { apibioSenden } from "@/lib/apibio/senden";

// Automatisches Senden an APIBIO, wenn unter Einstellungen → APIBIO
// eingeschaltet: kurz nach dem Speichern einer Ernte oder Abfüllung (ohne das
// Speichern aufzuhalten) und einmal am Tag über instrumentation.ts. Nach
// 401/403 nicht mehr, nach Netz- oder Serverfehlern erst wieder nach der
// gemerkten Wartezeit.

const TAG_MS = 24 * 60 * 60 * 1000;

async function sendenWennFaellig(nurNachWartezeit: boolean) {
  await mitSchema(BASIS_SCHEMA, async () => {
    const einstellung = await prisma.apibioEinstellung.findUnique({ where: { id: "standard" } });
    if (!einstellung?.automatisch || einstellung.gesperrt) return;
    const jetzt = Date.now();
    if (einstellung.naechsterVersuch && einstellung.naechsterVersuch.getTime() > jetzt) return;
    if (nurNachWartezeit && einstellung.letzterLauf && jetzt - einstellung.letzterLauf.getTime() < TAG_MS - 60 * 60 * 1000) return;
    const bericht = await apibioSenden();
    if (bericht.fehler) console.error("APIBIO-Übertragung:", bericht.fehler);
  });
}

/// Nach dem Speichern einer Ernte oder Abfüllung aufrufen. Nur für Konten im
/// Hauptschema (Hauptzugang und seine Helfer), nicht im Demo-Modus.
export function apibioBaldSenden() {
  if (istDemo()) return;
  try {
    after(async () => {
      try {
        const konto = await aktuellesKonto();
        if (konto?.schema !== BASIS_SCHEMA) return;
        await sendenWennFaellig(false);
      } catch (fehler) {
        console.error("APIBIO-Übertragung:", fehler);
      }
    });
  } catch {
    // Außerhalb einer Anfrage (Skript, Test): nichts zu tun.
  }
}

/// Einmal am Tag aus instrumentation.ts.
export async function apibioTaeglich() {
  if (istDemo()) return;
  await sendenWennFaellig(true);
}
