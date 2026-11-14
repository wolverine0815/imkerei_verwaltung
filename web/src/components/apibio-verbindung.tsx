"use client";

import { useState } from "react";
import { Button, Input, Label } from "@/components/ui";
import type { ApibioMeldung } from "@/lib/apibio-actions";
import type { SendeBericht } from "@/lib/apibio/senden";
import type { StockkartenBericht } from "@/lib/apibio/stockkarten";

export type ApibioGespeichert = {
  adresse: string;
  schluesselEnde: string;
  automatisch: boolean;
};

// Formular "Verbindung" unter Einstellungen → APIBIO: Adresse, Schlüssel,
// Schalter "automatisch senden". Der Schlüssel wird nach dem Speichern nie
// wieder angezeigt, ein leeres Feld behält den gespeicherten.
export function ApibioVerbindungFormular({
  gespeichert,
  speichern,
  pruefen,
  entfernen,
}: {
  gespeichert: ApibioGespeichert | null;
  speichern: (formData: FormData) => Promise<ApibioMeldung>;
  pruefen: () => Promise<ApibioMeldung>;
  entfernen: () => Promise<ApibioMeldung>;
}) {
  const [meldung, setMeldung] = useState<ApibioMeldung | null>(null);
  const [laeuft, setLaeuft] = useState(false);

  async function ausfuehren(aktion: () => Promise<ApibioMeldung>) {
    setLaeuft(true);
    setMeldung(null);
    try {
      setMeldung(await aktion());
    } catch {
      setMeldung({ ok: false, meldung: "Keine Verbindung zum Server. Bitte noch einmal versuchen." });
    } finally {
      setLaeuft(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const formular = event.currentTarget;
        void ausfuehren(async () => {
          const antwort = await speichern(new FormData(formular));
          const feld = formular.elements.namedItem("schluessel");
          if (feld instanceof HTMLInputElement) feld.value = "";
          return antwort;
        });
      }}
    >
      <div>
        <Label htmlFor="apibio-adresse">Adresse der APIBIO Verwaltung</Label>
        <Input
          id="apibio-adresse"
          name="adresse"
          type="url"
          inputMode="url"
          required
          defaultValue={gespeichert?.adresse ?? ""}
          placeholder="https://apibio.example.de"
        />
      </div>
      <div>
        <Label htmlFor="apibio-schluessel">Schlüssel</Label>
        <Input
          id="apibio-schluessel"
          name="schluessel"
          type="password"
          autoComplete="off"
          placeholder={gespeichert ? `gespeichert, endet auf …${gespeichert.schluesselEnde}` : "apibio_…"}
          required={!gespeichert}
        />
        <p className="mt-1 text-xs text-muted">
          Erstellst du in der APIBIO Verwaltung unter Einstellungen → Verbindung zur Imkereiverwaltung. Er wird dort nur
          einmal angezeigt. Leer lassen, um den gespeicherten zu behalten.
        </p>
      </div>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="automatisch" defaultChecked={gespeichert?.automatisch ?? false} className="mt-1 h-5 w-5" />
        <span>
          Automatisch senden
          <span className="block text-xs text-muted">
            Einmal am Tag und kurz nach dem Speichern einer Ernte oder Abfüllung.
          </span>
        </span>
      </label>
      {meldung && (
        <p role="status" className={`text-sm ${meldung.ok ? "text-ok" : "text-gefahr"}`}>
          {meldung.meldung}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={laeuft}>
          {laeuft ? "Einen Moment …" : "Speichern und prüfen"}
        </Button>
        {gespeichert && (
          <>
            <Button type="button" variant="secondary" disabled={laeuft} onClick={() => void ausfuehren(pruefen)}>
              Verbindung prüfen
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={laeuft}
              onClick={() => {
                if (window.confirm("Verbindung zu APIBIO entfernen? Bei APIBIO bleibt alles, wie es ist.")) void ausfuehren(entfernen);
              }}
            >
              Entfernen
            </Button>
          </>
        )}
      </div>
    </form>
  );
}

const ERGEBNIS_TEXT: Record<string, string> = {
  created: "angelegt",
  updated: "geändert",
  unchanged: "unverändert",
  proposed: "als Vorschlag angekommen",
  withdrawn: "zurückgezogen",
  locked: "schon bestätigt",
  rejected: "abgelehnt",
};

const ERGEBNIS_FARBE: Record<string, string> = {
  locked: "text-warnung",
  rejected: "text-gefahr",
};

/// Knopf "Jetzt senden" und danach die Ergebnisse je Zeile.
export function ApibioSendenKnopf({ senden, nichtsZuTun }: { senden: () => Promise<SendeBericht>; nichtsZuTun: boolean }) {
  const [bericht, setBericht] = useState<SendeBericht | null>(null);
  const [laeuft, setLaeuft] = useState(false);

  return (
    <div className="flex flex-col gap-3">
      <div>
        <Button
          type="button"
          disabled={laeuft}
          onClick={async () => {
            setLaeuft(true);
            setBericht(null);
            try {
              setBericht(await senden());
            } catch {
              setBericht({ ergebnisse: [], fehler: "Keine Verbindung zum Server. Bitte noch einmal versuchen." });
            } finally {
              setLaeuft(false);
            }
          }}
        >
          {laeuft ? "Wird gesendet …" : "Jetzt senden"}
        </Button>
        {nichtsZuTun && !bericht && <p className="mt-1 text-xs text-muted">Gerade ist nichts neu. Senden prüft trotzdem die Verbindung.</p>}
      </div>
      {bericht && (
        <div className="flex flex-col gap-2 text-sm" role="status">
          {bericht.fehler && <p className="text-gefahr">{bericht.fehler}</p>}
          {!bericht.fehler && bericht.ergebnisse.length === 0 && <p className="text-ok">Alles war schon bei APIBIO.</p>}
          {bericht.ergebnisse.length > 0 && (
            <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
              {bericht.ergebnisse.map((zeile) => (
                <li key={`${zeile.art}|${zeile.quelleId}`} className="flex flex-col gap-0.5 px-3 py-2">
                  <span>
                    {zeile.beschriftung}:{" "}
                    <span className={ERGEBNIS_FARBE[zeile.ergebnis] ?? "text-ok"}>{ERGEBNIS_TEXT[zeile.ergebnis] ?? zeile.ergebnis}</span>
                  </span>
                  {zeile.fehler && <span className="text-xs text-muted">{zeile.fehler}</span>}
                </li>
              ))}
            </ul>
          )}
          {bericht.ergebnisse.some((zeile) => zeile.ergebnis === "proposed") && (
            <p className="text-muted">Ernten und Abfüllungen bestätigst du danach in der APIBIO Verwaltung.</p>
          )}
        </div>
      )}
    </div>
  );
}

const STOCKKARTE_ERGEBNIS: Record<string, string> = {
  created: "angekommen",
  replaced: "ersetzt die ältere Fassung",
  unchanged: "war schon so da",
  rejected: "abgelehnt",
};

/// Knopf "An die Kontrolle schicken" und danach das Ergebnis je Volk.
export function StockkartenSendenKnopf({ senden, anzahl }: { senden: () => Promise<StockkartenBericht>; anzahl: number }) {
  const [bericht, setBericht] = useState<StockkartenBericht | null>(null);
  const [laeuft, setLaeuft] = useState(false);

  return (
    <div className="flex flex-col gap-3">
      <div>
        <Button
          type="button"
          disabled={laeuft || anzahl === 0}
          onClick={async () => {
            setLaeuft(true);
            setBericht(null);
            try {
              setBericht(await senden());
            } catch {
              setBericht({ ergebnisse: [], fehler: "Keine Verbindung zum Server. Bitte noch einmal versuchen." });
            } finally {
              setLaeuft(false);
            }
          }}
        >
          {laeuft
            ? "Wird geschickt …"
            : anzahl === 0
              ? "Alle Stockkarten sind geschickt"
              : anzahl === 1
                ? "1 Stockkarte an die Kontrolle schicken"
                : `${anzahl} Stockkarten an die Kontrolle schicken`}
        </Button>
      </div>
      {bericht && (
        <div className="flex flex-col gap-2 text-sm" role="status">
          {bericht.fehler && <p className="text-gefahr">{bericht.fehler}</p>}
          {bericht.ergebnisse.length > 0 && (
            <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
              {bericht.ergebnisse.map((zeile) => (
                <li key={zeile.volkId} className="flex flex-col gap-0.5 px-3 py-2">
                  <span>
                    Stockkarte {zeile.name}:{" "}
                    <span className={zeile.ergebnis === "rejected" ? "text-gefahr" : "text-ok"}>
                      {STOCKKARTE_ERGEBNIS[zeile.ergebnis] ?? zeile.ergebnis}
                    </span>
                  </span>
                  {zeile.fehler && <span className="text-xs text-muted">{zeile.fehler}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
