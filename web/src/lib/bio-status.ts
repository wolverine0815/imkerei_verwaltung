// Beschriftungen für den Bio-Status eines Volks und die Kategorie einer
// Lagerbuchung. Ohne Prisma-Import, damit auch Client-Komponenten sie nutzen.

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
