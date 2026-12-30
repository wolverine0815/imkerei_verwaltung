// Beschriftungen für den Bio-Status eines Volks und die Kategorie einer
// Lagerbuchung. Ohne Prisma-Import, damit auch Client-Komponenten sie nutzen.

export type Kategorie = "BIO" | "KONVENTIONELL";

export const BIO_STATUS_LABEL: Record<string, string> = {
  BIO: "Bio",
  UMSTELLUNG: "In Umstellung",
  KONVENTIONELL: "Konventionell",
};

export const KATEGORIE_LABEL: Record<string, string> = {
  BIO: "Bio",
  KONVENTIONELL: "Konventionell",
};

/// Liest den Bio-Status aus einem Formularfeld, "" oder Unbekanntes = leer.
export function bioStatusAusText(wert: string | null | undefined): "BIO" | "UMSTELLUNG" | "KONVENTIONELL" | null {
  return wert === "BIO" || wert === "UMSTELLUNG" || wert === "KONVENTIONELL" ? wert : null;
}

/// Kategorie beim Abfüllen aus den Zugängen der Quelle: alle gleich → diese,
/// Bio und konventionell gemischt → konventionell (`gemischt`), etwas
/// unbekannt (und nichts Konventionelles) → leer.
export function kategorieAusQuellen(kategorien: (Kategorie | null)[]): { kategorie: Kategorie | null; gemischt: boolean } {
  if (kategorien.length === 0) return { kategorie: null, gemischt: false };
  const bio = kategorien.includes("BIO");
  const konventionell = kategorien.includes("KONVENTIONELL");
  if (konventionell) return { kategorie: "KONVENTIONELL", gemischt: bio };
  if (kategorien.every((kategorie) => kategorie === "BIO")) return { kategorie: "BIO", gemischt: false };
  return { kategorie: null, gemischt: false };
}
