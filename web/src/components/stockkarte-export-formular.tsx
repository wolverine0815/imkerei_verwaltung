"use client";

import { Label, Select } from "@/components/ui";
import { FormularFehler, SicheresFormular, SpeichernKnopf } from "@/components/sicheres-formular";

// Auswahl der Saison und Knopf "PDF erstellen" für die Stockkarte. Der Server
// legt die Datei ab, ein älterer Export mit derselben Auswahl wird ersetzt.
export function StockkarteExportFormular({
  ziel,
  jahre,
  erstellen,
}: {
  ziel: { volkId: string } | { bienenstandId: string };
  jahre: number[];
  erstellen: (formData: FormData) => Promise<{ fehler: string } | void>;
}) {
  const feldId = "volkId" in ziel ? `stockkarte-jahr-${ziel.volkId}` : `stockkarte-jahr-${ziel.bienenstandId}`;
  return (
    <div data-lesen-erlaubt>
      <SicheresFormular action={erstellen} className="flex flex-col gap-3">
        {"volkId" in ziel ? (
          <input type="hidden" name="volkId" value={ziel.volkId} />
        ) : (
          <input type="hidden" name="bienenstandId" value={ziel.bienenstandId} />
        )}
        <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-40 flex-1 sm:flex-none">
          <Label htmlFor={feldId}>Zeitraum</Label>
          <Select id={feldId} name="jahr" defaultValue={jahre[0] !== undefined ? String(jahre[0]) : "alle"}>
            {jahre.map((jahr) => (
              <option key={jahr} value={jahr}>
                Saison {jahr}
              </option>
            ))}
            <option value="alle">Gesamter Verlauf</option>
          </Select>
        </div>
        <SpeichernKnopf sendetText="PDF wird erstellt …">PDF erstellen</SpeichernKnopf>
        </div>
        <FormularFehler />
      </SicheresFormular>
    </div>
  );
}
