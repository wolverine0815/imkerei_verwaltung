// Anfragen an die APIBIO Verwaltung (Vertrag Version 1,
// APIBIO_SCHNITTSTELLE.md). Ohne Datenbank und ohne Next.js, damit es sich
// mit einem nachgebauten fetch prüfen lässt. Der Schlüssel kommt nie in
// Rückgaben, Fehlertexte oder Logs.

export type ApibioAntwort<T> =
  | { ok: true; daten: T }
  | {
      ok: false;
      status: number | null;
      /// Für den Imker verständlich, ohne Schlüssel.
      text: string;
      /// "nochmal": später wiederholen (5xx, 429, kein Netz).
      /// "aufhoeren": Schlüssel oder Zugang ungültig (401/403).
      /// "teilen": zu groß (413). "fehler": Programmfehler (422 u.a.).
      folge: "nochmal" | "aufhoeren" | "teilen" | "fehler";
      /// Bei 429: so viele Sekunden warten.
      wartenSekunden?: number;
    };

export type ApibioStatus = {
  version: number;
  account: { name: string };
  organic: { status: "ORGANIC" | "CONVERSION" | "CONVENTIONAL"; since: string | null };
  rules: { harvestReportDays: number; yearReportDeadline: string };
  proposals: { harvests: number; packagings: number };
  /// Laufende Kontrolle, null = keine. Stockkarten nur bei acceptsDocuments.
  inspection?: {
    year: number;
    acceptsDocuments: boolean;
    since: string;
    documentsRequest: string | null;
    stockCards: number;
  } | null;
};

/// Antwort auf POST /inspection-documents (eine Datei je Anfrage).
export type DokumentErgebnis = { result: "created" | "replaced" | "unchanged" | "rejected"; error?: string; documentId?: string };

export type ZeilenErgebnis = { sourceId: string; result: string; error?: string };

const ZEITLIMIT_MS = 30_000;
const SCHLUESSEL_MUSTER = /^apibio_[A-Za-z0-9_-]{43}$/;

/// Prüft die eingetragene Adresse: nur HTTPS, außer localhost und 127.0.0.1
/// zum Testen. Gibt sie ohne Schrägstrich am Ende zurück.
export function adressePruefen(eingabe: string): { adresse: string } | { fehler: string } {
  let url: URL;
  try {
    url = new URL(eingabe.trim());
  } catch {
    return { fehler: "Bitte die Adresse vollständig eintragen, z.B. https://apibio.example.de" };
  }
  const lokal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(lokal && url.protocol === "http:")) {
    return { fehler: "Die Adresse muss mit https:// beginnen." };
  }
  if (url.search || url.hash || url.username || url.password) {
    return { fehler: "Bitte nur die Adresse der APIBIO Verwaltung eintragen, ohne Zusätze." };
  }
  return { adresse: `${url.origin}${url.pathname.replace(/\/+$/, "")}` };
}

export function schluesselPruefen(schluessel: string): boolean {
  return SCHLUESSEL_MUSTER.test(schluessel.trim());
}

function fehlerText(status: number, vonApibio: string | undefined): ApibioAntwort<never> {
  if (status === 401) {
    return { ok: false, status, folge: "aufhoeren", text: "Schlüssel ungültig, bitte in der APIBIO Verwaltung einen neuen erstellen." };
  }
  if (status === 403) {
    return { ok: false, status, folge: "aufhoeren", text: vonApibio || "Der Zugang ist in der APIBIO Verwaltung gesperrt." };
  }
  if (status === 413) return { ok: false, status, folge: "teilen", text: vonApibio || "Die Anfrage war zu groß." };
  if (status === 422) {
    return { ok: false, status, folge: "fehler", text: vonApibio || "APIBIO konnte die Anfrage nicht lesen." };
  }
  if (status >= 500) {
    return { ok: false, status, folge: "nochmal", text: "Die APIBIO Verwaltung ist gerade nicht erreichbar. Es wird später erneut versucht." };
  }
  return { ok: false, status, folge: "fehler", text: vonApibio || `Unerwartete Antwort von APIBIO (Status ${status}).` };
}

/// Eine Anfrage an `<adresse>/api/v1/<pfad>`. `inhalt` als FormData geht als
/// multipart/form-data (Datei), sonst als JSON. Den Content-Type für FormData
/// setzt fetch selbst, samt Trennzeichen.
export async function apibioAnfrage<T>(
  adresse: string,
  schluessel: string,
  methode: "GET" | "POST",
  pfad: string,
  inhalt?: unknown,
  holen: typeof fetch = fetch,
): Promise<ApibioAntwort<T>> {
  let antwort: Response;
  try {
    antwort = await holen(`${adresse}/api/v1/${pfad}`, {
      method: methode,
      headers: {
        authorization: `Bearer ${schluessel.trim()}`,
        ...(inhalt instanceof FormData ? {} : { "content-type": "application/json; charset=utf-8" }),
        accept: "application/json",
      },
      body: inhalt === undefined ? undefined : inhalt instanceof FormData ? inhalt : JSON.stringify(inhalt),
      redirect: "manual",
      signal: AbortSignal.timeout(ZEITLIMIT_MS),
      cache: "no-store",
    });
  } catch {
    return { ok: false, status: null, folge: "nochmal", text: "Die APIBIO Verwaltung ist gerade nicht erreichbar. Es wird später erneut versucht." };
  }

  let json: unknown = null;
  try {
    json = await antwort.json();
  } catch {
    json = null;
  }
  const vonApibio =
    json && typeof json === "object" && typeof (json as { error?: unknown }).error === "string"
      ? (json as { error: string }).error
      : undefined;

  if (antwort.status === 429) {
    const sekunden = Number(antwort.headers.get("retry-after"));
    return {
      ok: false,
      status: 429,
      folge: "nochmal",
      text: "Zu viele Anfragen an APIBIO, es geht gleich weiter.",
      wartenSekunden: Number.isFinite(sekunden) && sekunden > 0 ? sekunden : 60,
    };
  }
  if (antwort.status >= 300 && antwort.status < 400) {
    return { ok: false, status: antwort.status, folge: "fehler", text: "APIBIO hat auf eine andere Adresse umgeleitet. Bitte die Adresse prüfen." };
  }
  if (!antwort.ok) return fehlerText(antwort.status, vonApibio);
  if (json === null) return { ok: false, status: antwort.status, folge: "fehler", text: "APIBIO hat keine lesbare Antwort geschickt." };
  return { ok: true, daten: json as T };
}
