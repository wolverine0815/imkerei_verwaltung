import { notFound } from "next/navigation";
import { Card } from "@/components/ui";
import { SeitenNavigation } from "@/components/seiten-navigation";
import { ApibioSendenKnopf, ApibioVerbindungFormular, StockkartenSendenKnopf } from "@/components/apibio-verbindung";
import {
  apibioEinstellungSpeichern,
  apibioJetztSenden,
  apibioStockkartenSenden,
  apibioVerbindungEntfernen,
  apibioVerbindungPruefen,
} from "@/lib/apibio-actions";
import { apibioLageLaden } from "@/lib/apibio/daten";
import { seitAnzeige, stockkartenLage } from "@/lib/apibio/stockkarten";
import { istDemo } from "@/lib/demo";
import { aktuellesKonto } from "@/lib/konto";
import { prisma } from "@/lib/prisma";

// Einstellungen → APIBIO: Verbindung zur APIBIO Verwaltung des Vereins und
// die Übertragung von Bienenständen, Lager, Ernten und Abfüllungen dorthin
// (Vertrag in APIBIO_SCHNITTSTELLE.md, Code in web/src/lib/apibio/). Nur der
// Hauptzugang, nicht in der Demo.

const BIO_TEXT: Record<string, string> = {
  ORGANIC: "Bio",
  CONVERSION: "in Umstellung",
  CONVENTIONAL: "konventionell",
};

function datumUhrzeit(datum: Date): string {
  return datum.toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" });
}

function anzahl(zahl: number, einzahl: string, mehrzahl: string): string {
  return `${zahl} ${zahl === 1 ? einzahl : mehrzahl}`;
}

export default async function ApibioPage() {
  if (istDemo()) notFound();
  const konto = await aktuellesKonto();
  if (konto?.art !== "admin") notFound();

  const einstellung = await prisma.apibioEinstellung.findUnique({ where: { id: "standard" } });
  const lage = einstellung ? await apibioLageLaden() : null;
  const kontrolle = einstellung?.kontrolleJahr && !einstellung.gesperrt ? einstellung : null;
  const stockkarten = kontrolle?.kontrolleNimmtAn && kontrolle.kontrolleSeit ? await stockkartenLage(kontrolle.kontrolleSeit) : [];
  const zuSenden = stockkarten.filter((eintrag) => eintrag.zuSenden).length;

  const vorschau = lage
    ? [
        { titel: "Bienenstände", plan: lage.plaene.stand },
        { titel: "Lager", plan: lage.plaene.lager },
        { titel: "Ernten", plan: lage.plaene.ernte },
        { titel: "Abfüllungen", plan: lage.plaene.abfuellung },
      ]
    : [];
  const nichtsZuTun = vorschau.every(({ plan }) => plan.senden.length === 0 && plan.zurueckziehen.length === 0);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <SeitenNavigation className="mb-2" />
        <h1 className="text-2xl font-semibold tracking-tight">APIBIO</h1>
        <p className="text-sm text-muted">
          Bist du Mitglied im Verein APIBIO, schickt die App deine Bienenstände, Lager, Ernten und Abfüllungen an die
          APIBIO Verwaltung. Du musst sie dort nicht ein zweites Mal eintippen. Ernten und Abfüllungen kommen dort als
          Vorschlag an und werden erst mit deiner Bestätigung zur Meldung.
        </p>
      </div>

      <Card>
        <h2 className="mb-3 text-lg font-semibold">Verbindung</h2>
        {einstellung && (
          <div className="mb-4 flex flex-col gap-1 text-sm">
            {einstellung.gesperrt ? (
              <p className="text-gefahr">
                {einstellung.letzterFehler ?? "Die Verbindung ist gesperrt."} Es wird nicht mehr automatisch gesendet, bis du
                einen neuen Schlüssel speicherst.
              </p>
            ) : einstellung.geprueftAm && einstellung.kontoName ? (
              <p className="text-ok">
                Verbunden mit „{einstellung.kontoName}“
                {einstellung.bioStatus ? `, bei APIBIO ${BIO_TEXT[einstellung.bioStatus] ?? einstellung.bioStatus}` : ""}
                {einstellung.bioSeit ? ` seit ${new Date(einstellung.bioSeit).toLocaleDateString("de-DE")}` : ""}.
              </p>
            ) : (
              <p className="text-warnung">Gespeichert, aber noch nicht erfolgreich geprüft.</p>
            )}
            {!einstellung.gesperrt && einstellung.letzterFehler && <p className="text-gefahr">{einstellung.letzterFehler}</p>}
            {einstellung.offeneVorschlaege ? (
              <p className="text-muted">
                In APIBIO {einstellung.offeneVorschlaege === 1 ? "wartet 1 Vorschlag" : `warten ${einstellung.offeneVorschlaege} Vorschläge`} auf
                deine Bestätigung.
              </p>
            ) : null}
            {einstellung.letzterLauf && <p className="text-muted">Zuletzt gesendet: {datumUhrzeit(einstellung.letzterLauf)}</p>}
            {einstellung.naechsterVersuch && einstellung.automatisch && (
              <p className="text-muted">Nächster automatischer Versuch: {datumUhrzeit(einstellung.naechsterVersuch)}</p>
            )}
          </div>
        )}
        <ApibioVerbindungFormular
          gespeichert={
            einstellung
              ? { adresse: einstellung.adresse, schluesselEnde: einstellung.schluesselEnde, automatisch: einstellung.automatisch }
              : null
          }
          speichern={apibioEinstellungSpeichern}
          pruefen={apibioVerbindungPruefen}
          entfernen={apibioVerbindungEntfernen}
        />
      </Card>

      {lage && (
        <Card>
          <h2 className="mb-1 text-lg font-semibold">An APIBIO senden</h2>
          <p className="mb-3 text-sm text-muted">
            Gesendet wird nur, was neu ist oder sich geändert hat. Völker, Königinnen, Behandlungen, Preise, Käufer,
            Notizen und Fotos bleiben hier, außer du schickst unten Stockkarten an die Kontrolle.
          </p>
          <ul className="mb-4 flex flex-col gap-1 text-sm">
            {vorschau.map(({ titel, plan }) => (
              <li key={titel}>
                <span className="font-medium">{titel}:</span>{" "}
                {[
                  plan.senden.length > 0 && anzahl(plan.senden.length, "neu oder geändert", "neu oder geändert"),
                  plan.zurueckziehen.length > 0 && anzahl(plan.zurueckziehen.length, "gelöscht, wird zurückgezogen", "gelöscht, werden zurückgezogen"),
                  plan.unveraendert > 0 && `${plan.unveraendert} schon bei APIBIO`,
                ]
                  .filter(Boolean)
                  .join(", ") || "nichts"}
              </li>
            ))}
          </ul>
          {lage.uebersprungen.length > 0 && (
            <details className="mb-4 text-sm">
              <summary className="cursor-pointer text-muted">
                {anzahl(lage.uebersprungen.length, "Buchung wird", "Buchungen werden")} nicht gesendet
              </summary>
              <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-muted">
                {lage.uebersprungen.map((eintrag) => (
                  <li key={`${eintrag.art}|${eintrag.quelleId}`}>{eintrag.text}</li>
                ))}
              </ul>
            </details>
          )}
          {lage.hinweise.length > 0 && (
            <div className="mb-4 flex flex-col gap-1 text-sm">
              <p className="font-medium">Hinweise von APIBIO</p>
              <ul className="flex flex-col gap-1">
                {lage.hinweise.map((hinweis) => (
                  <li key={`${hinweis.art}|${hinweis.quelleId}`} className={hinweis.ergebnis === "rejected" ? "text-gefahr" : "text-warnung"}>
                    {hinweis.beschriftung}: {hinweis.fehler ?? (hinweis.ergebnis === "locked" ? "schon bestätigt, Änderungen nur in APIBIO" : "abgelehnt")}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <ApibioSendenKnopf senden={apibioJetztSenden} nichtsZuTun={nichtsZuTun} />
        </Card>
      )}

      {kontrolle && (
        <Card>
          <h2 className="mb-1 text-lg font-semibold">Stockkarten an die Kontrolle {kontrolle.kontrolleJahr}</h2>
          {!kontrolle.kontrolleNimmtAn || !kontrolle.kontrolleSeit ? (
            <p className="text-sm text-muted">
              Die Kontrolle nimmt gerade keine Unterlagen an. „Verbindung prüfen“ fragt den Stand bei APIBIO neu ab.
            </p>
          ) : (
            <>
              <p className="mb-2 text-sm text-muted">
                Die Kontrolle bei APIBIO möchte deine Stockkarten ab dem {seitAnzeige(kontrolle.kontrolleSeit)} sehen. Die App
                erstellt dafür je Volk ein PDF und schickt es auf Knopfdruck, nie automatisch.
              </p>
              <p className="mb-3 rounded-lg border border-warnung-rand bg-warnung-flaeche px-3 py-2 text-sm text-warnung">
                Stockkarten zeigen deine Völker mit Durchsichten, Fütterungen, Behandlungen und Notizen. Sie gehen damit über
                das hinaus, was sonst an APIBIO geht.
              </p>
              {kontrolle.kontrolleBedarf && (
                <p className="mb-3 text-sm">
                  <span className="font-medium">Der Kontrolleur braucht noch:</span> {kontrolle.kontrolleBedarf}
                </p>
              )}
              {kontrolle.kontrolleStockkarten ? (
                <p className="mb-3 text-sm text-muted">
                  Bei APIBIO {kontrolle.kontrolleStockkarten === 1 ? "liegt 1 Stockkarte" : `liegen ${kontrolle.kontrolleStockkarten} Stockkarten`}.
                </p>
              ) : null}
              {stockkarten.length === 0 ? (
                <p className="mb-3 text-sm text-muted">Seit dem {seitAnzeige(kontrolle.kontrolleSeit)} gibt es keine Einträge an deinen Völkern.</p>
              ) : (
                <ul className="mb-4 flex flex-col gap-1 text-sm">
                  {stockkarten.map((eintrag) => (
                    <li key={eintrag.volkId}>
                      <span className="font-medium">{eintrag.name}</span>
                      <span className="text-muted"> · {eintrag.standName} · {eintrag.anzahlEintraege} {eintrag.anzahlEintraege === 1 ? "Eintrag" : "Einträge"}: </span>
                      {eintrag.zuSenden ? (
                        <span className={eintrag.zuletzt?.ergebnis === "rejected" ? "text-gefahr" : ""}>
                          {!eintrag.zuletzt
                            ? "noch nicht geschickt"
                            : eintrag.zuletzt.ergebnis === "rejected"
                              ? `abgelehnt${eintrag.zuletzt.fehler ? `: ${eintrag.zuletzt.fehler}` : ""}`
                              : "geändert seit dem letzten Schicken"}
                        </span>
                      ) : (
                        <span className="text-ok">geschickt am {datumUhrzeit(eintrag.zuletzt!.gesendetAm)}</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <StockkartenSendenKnopf senden={apibioStockkartenSenden} anzahl={zuSenden} />
            </>
          )}
        </Card>
      )}
    </div>
  );
}
