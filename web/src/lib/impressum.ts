import { basisPrisma } from "@/lib/datenbank";
import { impressum as demoImpressum, istDemo, type Impressum } from "@/lib/demo";

type Angaben = { halterName: string; strasse: string | null; plzOrt: string | null; email: string | null };

/// Was für ein Impressum noch fehlt, in Worten. Leer = vollständig.
export function impressumLuecken(betrieb: Angaben | null): string[] {
  return [
    !betrieb?.halterName.trim() && "Name",
    !betrieb?.strasse?.trim() && "Straße",
    !betrieb?.plzOrt?.trim() && "PLZ und Ort",
    !betrieb?.email?.trim() && "E-Mail",
  ].filter((luecke): luecke is string => Boolean(luecke));
}

/// Angaben für /impressum und den Link auf der Anmeldeseite. In der Demo aus
/// den Umgebungsvariablen, sonst aus Einstellungen -> Bienenhalter, wenn der
/// Betreiber es dort eingeschaltet hat und nichts fehlt. Immer die Daten des
/// Betreibers (basisPrisma), nie die eines Testzugangs.
export async function oeffentlichesImpressum(): Promise<Impressum | null> {
  if (istDemo()) return demoImpressum();
  const betrieb = await basisPrisma.betrieb
    .findUnique({
      where: { id: "standard" },
      select: { impressumZeigen: true, halterName: true, strasse: true, plzOrt: true, email: true, telefon: true },
    })
    // Die Anmeldung muss auch ohne Impressum gehen.
    .catch(() => null);
  if (!betrieb?.impressumZeigen || impressumLuecken(betrieb).length > 0) return null;
  return {
    name: betrieb.halterName.trim(),
    anschrift: [betrieb.strasse!.trim(), betrieb.plzOrt!.trim()],
    email: betrieb.email!.trim(),
    telefon: betrieb.telefon?.trim() || null,
  };
}
