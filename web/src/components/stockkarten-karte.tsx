import { prisma } from "@/lib/prisma";
import { stockkarteErstellen, stockkarteLoeschen } from "@/lib/stockkarte-actions";
import { stockkarteJahre } from "@/lib/stockkarte-export";
import { StockkarteExportFormular } from "@/components/stockkarte-export-formular";
import { Button, Card } from "@/components/ui";
import { LoeschenButton } from "@/components/loeschen-button";
import { IconDokument } from "@/components/icons";
import { datumAnzeige } from "@/lib/behandlung";
import { dateigroesseAnzeige } from "@/lib/dokumente-typen";

// "Stockkarte als PDF" auf der Volk- bzw. Stand-Seite: Saison wählen, PDF
// erstellen, darunter die schon erstellten Exporte. Ein neuer Export mit
// derselben Saison ersetzt den alten (lib/stockkarte-actions.ts).
export async function StockkartenKarte(props: { volkId: string } | { bienenstandId: string }) {
  const istVolk = "volkId" in props;
  const volkIds = istVolk
    ? [props.volkId]
    : (await prisma.volk.findMany({ where: { bienenstandId: props.bienenstandId }, select: { id: true } })).map(
        (volk) => volk.id,
      );
  if (!istVolk && volkIds.length === 0) return null;

  const [dateien, jahre] = await Promise.all([
    prisma.stockkarteDatei.findMany({
      where: istVolk ? { volkId: props.volkId } : { bienenstandId: props.bienenstandId, volkId: null },
      orderBy: [{ jahr: { sort: "desc", nulls: "first" } }, { erstelltAm: "desc" }],
    }),
    stockkarteJahre(volkIds),
  ]);

  return (
    <div id="stockkarte-pdf" className="scroll-mt-6">
      <Card>
        <h2 className="mb-1 text-lg font-semibold">
          Stockkarte als PDF
          {dateien.length > 0 && <span className="text-muted"> ({dateien.length})</span>}
        </h2>
        <p className="mb-3 text-sm text-muted">
          {istVolk
            ? "Alle Einträge dieses Volkes als Stockkarte zum Ausdrucken oder Weitergeben, etwa beim Verkauf."
            : "Die Stockkarten aller Völker an diesem Stand in einer Datei, je Volk ab einer neuen Seite."}{" "}
          Ein neuer Export derselben Saison ersetzt den alten. Die Dateien liegen auch unter Dokumente.
        </p>
        <StockkarteExportFormular ziel={props} jahre={jahre} erstellen={stockkarteErstellen} />

        {dateien.length > 0 && (
          <div className="mt-3 border-t border-border pt-2">
            <ul className="flex flex-col">
              {dateien.map((datei) => (
                <li
                  key={datei.id}
                  className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border py-2 last:border-b-0"
                >
                  <div className="min-w-0">
                    <a
                      href={`/stockkarten/${datei.dateiname}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline"
                    >
                      <IconDokument className="h-4 w-4 shrink-0" />{" "}
                      {datei.jahr === null ? "Gesamter Verlauf" : `Saison ${datei.jahr}`}
                    </a>
                    <p className="text-xs text-muted">
                      {datei.anzahlVoelker > 1 && `${datei.anzahlVoelker} Völker · `}
                      {datei.anzahlEintraege} {datei.anzahlEintraege === 1 ? "Eintrag" : "Einträge"} ·{" "}
                      {dateigroesseAnzeige(datei.groesse)} · erstellt {datumAnzeige(datei.erstelltAm)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <a href={`/stockkarten/${datei.dateiname}?download=1`} download>
                      <Button type="button" variant="secondary">
                        Herunterladen
                      </Button>
                    </a>
                    <LoeschenButton
                      action={stockkarteLoeschen.bind(null, datei.id)}
                      bestaetigung="Diese Stockkarte wirklich löschen?"
                    />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
    </div>
  );
}
