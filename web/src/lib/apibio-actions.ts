"use server";

import { revalidatePath } from "next/cache";
import { BASIS_SCHEMA } from "@/lib/datenbank";
import { istDemo } from "@/lib/demo";
import { verschluesseln } from "@/lib/geheim";
import { aktuellesKonto } from "@/lib/konto";
import { mitSchema, prisma } from "@/lib/prisma";
import { adressePruefen, schluesselPruefen } from "@/lib/apibio/abruf";
import { apibioSenden, apibioStatusAbrufen, type SendeBericht } from "@/lib/apibio/senden";
import { stockkartenSenden, type StockkartenBericht } from "@/lib/apibio/stockkarten";

// Einstellungen → APIBIO: Verbindung zur APIBIO Verwaltung speichern, prüfen,
// entfernen und von Hand senden. Nur der Hauptzugang, nicht Testzugänge und
// nicht im Demo-Modus (Verbindung nach außen).

const SEITE = "/einstellungen/apibio";

export type ApibioMeldung = { ok: boolean; meldung: string };

async function nurHauptzugang(): Promise<string | null> {
  if (istDemo()) return "In der Demo gibt es keine Verbindung nach außen.";
  const konto = await aktuellesKonto();
  if (konto?.art !== "admin") return "Die Verbindung zu APIBIO richtet nur der Hauptzugang ein.";
  return null;
}

/// Speichert Adresse, Schlüssel und Schalter und prüft danach die Verbindung.
/// Ein leeres Schlüsselfeld behält den gespeicherten Schlüssel.
export async function apibioEinstellungSpeichern(formData: FormData): Promise<ApibioMeldung> {
  const verboten = await nurHauptzugang();
  if (verboten) return { ok: false, meldung: verboten };

  const adresse = adressePruefen(String(formData.get("adresse") ?? ""));
  if ("fehler" in adresse) return { ok: false, meldung: adresse.fehler };
  const neuerSchluessel = String(formData.get("schluessel") ?? "").trim();
  const automatisch = formData.get("automatisch") === "on";

  const vorher = await prisma.apibioEinstellung.findUnique({ where: { id: "standard" } });
  if (neuerSchluessel && !schluesselPruefen(neuerSchluessel)) {
    return { ok: false, meldung: "Das sieht nicht wie ein Schlüssel aus APIBIO aus. Er beginnt mit „apibio_“, bitte vollständig einfügen." };
  }
  if (!neuerSchluessel && !vorher) return { ok: false, meldung: "Bitte den Schlüssel aus der APIBIO Verwaltung einfügen." };

  const schluesselDaten = neuerSchluessel
    ? { schluesselVerschluesselt: verschluesseln(neuerSchluessel), schluesselEnde: neuerSchluessel.slice(-4) }
    : { schluesselVerschluesselt: vorher!.schluesselVerschluesselt, schluesselEnde: vorher!.schluesselEnde };

  // Neue Adresse = womöglich ein anderer APIBIO-Zugang: das Protokoll gilt dort
  // nicht, beim nächsten Senden geht alles neu raus.
  if (vorher && vorher.adresse !== adresse.adresse) {
    await prisma.apibioUebertragung.deleteMany({});
  }
  const neu = { adresse: adresse.adresse, ...schluesselDaten, automatisch, gesperrt: false, letzterFehler: null, naechsterVersuch: null, fehlversuche: 0 };
  await prisma.apibioEinstellung.upsert({ where: { id: "standard" }, create: { id: "standard", ...neu }, update: neu });

  const geprueft = await mitSchema(BASIS_SCHEMA, apibioStatusAbrufen);
  revalidatePath(SEITE);
  if ("fehler" in geprueft) return { ok: false, meldung: `Gespeichert, aber die Verbindung klappt noch nicht: ${geprueft.fehler}` };
  return { ok: true, meldung: `Verbunden mit dem APIBIO-Zugang „${geprueft.status.account.name}“.` };
}

export async function apibioVerbindungPruefen(): Promise<ApibioMeldung> {
  const verboten = await nurHauptzugang();
  if (verboten) return { ok: false, meldung: verboten };
  const geprueft = await mitSchema(BASIS_SCHEMA, apibioStatusAbrufen);
  revalidatePath(SEITE);
  if ("fehler" in geprueft) return { ok: false, meldung: geprueft.fehler };
  return { ok: true, meldung: `Verbunden mit „${geprueft.status.account.name}“.` };
}

/// Entfernt Verbindung und Protokoll. Bei APIBIO bleibt alles, wie es ist.
export async function apibioVerbindungEntfernen(): Promise<ApibioMeldung> {
  const verboten = await nurHauptzugang();
  if (verboten) return { ok: false, meldung: verboten };
  await prisma.apibioUebertragung.deleteMany({});
  await prisma.apibioEinstellung.deleteMany({});
  revalidatePath(SEITE);
  return { ok: true, meldung: "Die Verbindung ist entfernt." };
}

/// "Jetzt senden": alles Neue und Geänderte an APIBIO.
export async function apibioJetztSenden(): Promise<SendeBericht> {
  const verboten = await nurHauptzugang();
  if (verboten) return { ergebnisse: [], fehler: verboten };
  // Im festen Schema: die Protokollzeilen sind keine Änderungen für die Historie.
  const bericht = await mitSchema(BASIS_SCHEMA, async () => {
    const ergebnis = await apibioSenden();
    if (!ergebnis.fehler) await apibioStatusAbrufen();
    return ergebnis;
  });
  revalidatePath(SEITE);
  return bericht;
}

/// "An die Kontrolle schicken": Stockkarten der Völker an die laufende
/// Kontrolle bei APIBIO. Nur auf diesen Knopfdruck, nie automatisch.
export async function apibioStockkartenSenden(): Promise<StockkartenBericht> {
  const verboten = await nurHauptzugang();
  if (verboten) return { ergebnisse: [], fehler: verboten };
  const bericht = await mitSchema(BASIS_SCHEMA, stockkartenSenden);
  revalidatePath(SEITE);
  return bericht;
}
