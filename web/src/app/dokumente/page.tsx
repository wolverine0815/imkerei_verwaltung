import Link from "next/link";
import { belegLoeschen, dokumentLoeschen, lagerlisteLoeschen, nachweisLoeschen } from "@/lib/actions";
import { stockkarteLoeschen } from "@/lib/stockkarte-actions";
import { Card, LinkKnopf, knopfKlassen } from "@/components/ui";
import { IconQrCode, IconWinkelRechts } from "@/components/icons";
import { DokumenteListe, type DokumentListenEintrag } from "@/components/dokumente-liste";
import { dokumenteListeLaden } from "@/lib/dokumente";
import { letzteEmpfaengerLaden, mailBereit, maxAnhangBytes } from "@/lib/mail";
import { prisma } from "@/lib/prisma";
import { SeitenNavigation } from "@/components/seiten-navigation";
import { abgeschalteteBereiche, bereichPflicht } from "@/lib/bereiche";

// Zentrale Ablage für alles, was in der Imkerei als Dokument anfällt: frei
// hochgeladene Dokumente mit eigener Kategorie (Gesundheitszeugnisse,
// Rechnungen, ...), dazu die von der App selbst erzeugten
// Behandlungsnachweise, Medikamenten-Belege und Zuchtkarten - chronologisch
// an einer Stelle, mit Suche und Filter nach Art.
export default async function DokumentePage() {
  await bereichPflicht("dokumente");
  const [roh, letzteEmpfaenger, betrieb, versandBereit, etikettenGesamt, etikettenOffen] = await Promise.all([
    dokumenteListeLaden(),
    letzteEmpfaengerLaden(),
    prisma.betrieb.findUnique({ where: { id: "standard" }, select: { email: true, halterName: true } }),
    mailBereit(),
    prisma.etikett.count(),
    prisma.etikett.count({ where: { gedrucktAm: null } }),
  ]);

  // Dokumente aus ausgeschalteten Bereichen bleiben gespeichert, werden hier aber nicht gezeigt.
  const aus = await abgeschalteteBereiche();
  const verborgen: string[] = [
    ...(aus.includes("koeniginnen") ? ["ZUCHTKARTE"] : []),
    ...(aus.includes("behandlungen") ? ["BEHANDLUNGSNACHWEIS", "MEDIKAMENTENBELEG"] : []),
    ...(aus.includes("lager") ? ["LAGERLISTE"] : []),
  ];

  const dokumente: DokumentListenEintrag[] = roh.filter((dokument) => !verborgen.includes(dokument.typ)).map((dokument) => {
    switch (dokument.typ) {
      case "DOKUMENT":
        return { ...dokument, loeschenAction: dokumentLoeschen.bind(null, dokument.id) };
      case "BEHANDLUNGSNACHWEIS":
        return { ...dokument, loeschenAction: nachweisLoeschen.bind(null, dokument.id) };
      case "LAGERLISTE":
        return { ...dokument, loeschenAction: lagerlisteLoeschen.bind(null, dokument.id) };
      case "MEDIKAMENTENBELEG":
        return { ...dokument, loeschenAction: belegLoeschen.bind(null, dokument.id) };
      case "STOCKKARTE":
        return { ...dokument, loeschenAction: stockkarteLoeschen.bind(null, dokument.id) };
      case "ZUCHTKARTE":
      default:
        return dokument;
    }
  });

  return (
    <div className="flex flex-col gap-6">
      <SeitenNavigation className="-mb-3" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dokumente</h1>
          <p className="text-sm text-muted">
            Hochgeladene Dokumente nach Kategorie, dazu Behandlungsnachweise,
            Medikamenten-Belege, Zuchtkarten, Lagerlisten und Stockkarten an einer Stelle.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!aus.includes("koeniginnen") && (
          <Link
            href="/koeniginnen/zuchtkarten"
            className={knopfKlassen("secondary", "klein")}
          >
            Zuchtkarten drucken
          </Link>
          )}
          <LinkKnopf href="/dokumente/neu">+ Upload</LinkKnopf>
        </div>
      </div>

      {/* Ordner für die Etiketten aus dem Lager (eigene Seite, weil man dort
          auswählt und druckt, statt einzelne Dateien zu öffnen). */}
      {!aus.includes("lager") && (
        <Link
          href="/dokumente/etiketten"
          className="flex min-h-11 items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-md hover:border-accent"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-background text-accent">
            <IconQrCode className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Etiketten</span>
            <span className="block text-sm text-muted">
              {etikettenGesamt === 0
                ? "Für Eimer und Hobbocks aus dem Lager"
                : `${etikettenGesamt} ${etikettenGesamt === 1 ? "Etikett" : "Etiketten"}${
                    etikettenOffen > 0 ? `, ${etikettenOffen} noch nicht gedruckt` : ""
                  }`}
            </span>
          </span>
          <IconWinkelRechts className="h-5 w-5 shrink-0 text-muted" />
        </Link>
      )}

      <Card>
        <DokumenteListe
          dokumente={dokumente}
          // Ohne eingerichteten Versand (Einstellungen → E-Mail-Versand) gibt es
          // weder Kästchen noch Knopf.
          mail={
            versandBereit
              ? {
                  maxBytes: maxAnhangBytes(),
                  letzteEmpfaenger,
                  eigeneAdresse: betrieb?.email?.trim() || null,
                  absenderName: betrieb?.halterName?.trim() || null,
                }
              : null
          }
        />
      </Card>
    </div>
  );
}
