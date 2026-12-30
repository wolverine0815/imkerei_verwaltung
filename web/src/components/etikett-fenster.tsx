"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState, useTransition } from "react";
import { etikettenSpeichern } from "@/lib/etikett-actions";
import { Button, Input, WahlChip } from "@/components/ui";
import { FeldTitel, Zaehler } from "@/components/zaehler";
import {
  ETIKETT_FELDER,
  ETIKETT_FORMATE,
  ETIKETT_MAX,
  BOGEN_PLAETZE,
  eimerCode,
  etikettKategorie,
  postenCode,
  type EtikettFeld,
  type EtikettFormat,
  type EtikettInhalt,
} from "@/lib/etikett";
import { kurzesDatum } from "@/lib/honig";
import { zustandText } from "@/lib/honig-zustand";
import { istEimerGebinde } from "@/lib/eimer";
import { eimerBezeichnung } from "@/lib/eimer-kennung-text";
import { istUmlagernGrund } from "@/lib/umlagern";
import type { ErzeugnisBestand, ErzeugnisBestandGruppe } from "@/lib/lager";

// Etikett für ein Gebinde (Eimer, Hobbock, ...) im Posten-Fenster: Felder
// an- und abwählen, Inhalte vorbelegt aus dem Lager und änderbar, Größe
// wählen, als PDF drucken. Die Wahl der Felder und die Größe merkt sich der
// Server beim Drucken. Am Bestand ändert ein Etikett nichts.

export type EtikettWahl = { felder: EtikettFeld[]; format: EtikettFormat };

// Felder mit eigenem Text im Fenster (Rest: automatisch oder ohne Text).
type TextFeld = "sorte" | "zustand" | "gewicht" | "datum" | "stand" | "lagerort" | "imkerei" | "notiz";

// Wie im Lager: kg mit mindestens einer Nachkommastelle ("12,0 kg").
function zahl(menge: number, einheit: string): string {
  const stellen = einheit.toLowerCase() === "stück" ? 0 : 1;
  return menge.toLocaleString("de-DE", { minimumFractionDigits: stellen, maximumFractionDigits: 3 });
}

function alsEingabeDatum(datum: Date): string {
  const d = new Date(datum);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function eingabeDatumText(wert: string): string {
  const [jahr, monat, tag] = wert.split("-");
  return jahr && monat && tag ? `${tag}.${monat}.${jahr}` : wert;
}

function ohneDoppelte(werte: (string | null)[]): string {
  return [...new Set(werte.filter((wert): wert is string => Boolean(wert)))].join(", ");
}

export function etikettMoeglich(posten: ErzeugnisBestandGruppe): boolean {
  // Gläser bekommen ihr eigenes Glas-Etikett, das ist etwas anderes.
  return !(posten.gebindeName && /glas/i.test(posten.gebindeName));
}

export function EtikettFenster({
  typ,
  posten,
  wahl,
  imkerei,
  startEimer = null,
}: {
  typ: ErzeugnisBestand;
  posten: ErzeugnisBestandGruppe;
  wahl: EtikettWahl;
  imkerei: string | null;
  /// Nach einem Scan: nur dieser Eimer vorgewählt.
  startEimer?: string | null;
}) {
  const router = useRouter();
  const honig = typ.name.toLowerCase() === "honig";
  const einheit = typ.einheit;
  // Nur Posten mit nummerierten Eimern: dann ein Etikett je Eimer mit seinem
  // Gewicht. Ältere Eimer ohne Einzelgewicht zählen wie gewohnt per Anzahl.
  const einzeln =
    typ.eimerEinzeln && posten.gebindeId !== null && istEimerGebinde(posten.gebindeName) && posten.eimer.length > 0;

  // Zugänge dieses Postens, egal an welchem Lagerort (Umlagern ändert nur den Ort).
  const zugaenge = typ.buchungen.filter(
    (buchung) =>
      buchung.menge > 0 &&
      !istUmlagernGrund(buchung.grund) &&
      buchung.sorteId === posten.sorteId &&
      (buchung.zustand ?? null) === (posten.zustand ?? null) &&
      buchung.gebindeId === posten.gebindeId
  );
  const standVon = (eimerId: string | null) =>
    ohneDoppelte(zugaenge.filter((b) => eimerId === null || b.eimerId === eimerId).map((b) => b.bienenstandName));

  // Bio oder konventionell steht immer von selbst auf dem Etikett, sobald es im
  // Lager gebucht ist. Kein Feld zum Ändern: Das Etikett soll nichts anderes
  // sagen als die Buchungen.
  const kategorieVon = (eimerId: string | null) => etikettKategorie(typ.buchungen, posten, eimerId);

  const [gewaehlt, setGewaehlt] = useState<string[]>(
    startEimer && posten.eimer.some((eimer) => eimer.id === startEimer) ? [startEimer] : posten.eimer.map((e) => e.id)
  );
  const [ohneAnzahl, setOhneAnzahl] = useState(startEimer ? 0 : Math.min(posten.ohneEinzelgewicht, ETIKETT_MAX));
  const [anzahl, setAnzahl] = useState(
    posten.gebindeId ? Math.min(Math.max(posten.anzahl ?? 1, 1), ETIKETT_MAX) : 1
  );
  const eimerAuswahl = posten.eimer.filter((eimer) => gewaehlt.includes(eimer.id));

  // Vorbelegung. Bei einzeln geführten Eimern kommen Gewicht, Nummer und -
  // wenn das Feld leer bleibt - Datum und Stand von jedem Eimer selbst.
  const [werte, setWerte] = useState<Record<TextFeld, string>>(() => {
    const aeltester = zugaenge.at(-1);
    const daten = new Set(eimerAuswahl.map((eimer) => alsEingabeDatum(eimer.eingelagertAm)));
    return {
      sorte: posten.sorteName ?? "",
      zustand: zustandText(posten.zustand) ?? "",
      gewicht: posten.gebindeInhalt !== null ? `${zahl(posten.gebindeInhalt, einheit)} ${einheit}` : `${zahl(posten.menge, einheit)} ${einheit}`,
      datum: einzeln
        ? daten.size === 1
          ? [...daten][0]
          : ""
        : aeltester
          ? alsEingabeDatum(aeltester.datum)
          : "",
      // Je Eimer verschieden: leer lassen, dann steht bei jedem sein eigener.
      stand: einzeln
        ? new Set(eimerAuswahl.map((eimer) => standVon(eimer.id))).size === 1
          ? standVon(eimerAuswahl[0].id)
          : ""
        : standVon(null),
      lagerort: posten.lagerortName ?? "",
      imkerei: imkerei ?? "",
      notiz: "",
    };
  });
  const [felder, setFelder] = useState<EtikettFeld[]>(wahl.felder);
  const [format, setFormat] = useState<EtikettFormat>(wahl.format);

  const sichtbareFelder = ETIKETT_FELDER.filter((feld) => feld.schluessel !== "nummer" || einzeln);
  const an = (feld: EtikettFeld) => felder.includes(feld);
  const feldName = (feld: EtikettFeld) =>
    feld === "datum" && !honig ? "Datum" : ETIKETT_FELDER.find((f) => f.schluessel === feld)!.name;

  function zeilenFuer(einzel: { gewicht: number; kennung: string; datum: Date; stand: string; kategorie: string } | null) {
    const wert: Partial<Record<EtikettFeld, string>> = {
      zustand: werte.zustand,
      gewicht: einzel ? `${zahl(einzel.gewicht, einheit)} ${einheit}` : werte.gewicht,
      datum: werte.datum ? eingabeDatumText(werte.datum) : einzel ? kurzesDatum(einzel.datum) : "",
      stand: werte.stand || einzel?.stand || "",
      nummer: einzel ? einzel.kennung : "",
      lagerort: werte.lagerort,
      imkerei: werte.imkerei,
      notiz: werte.notiz,
    };
    const kategorie = einzel ? einzel.kategorie : kategorieVon(null);
    const gewaehlte = ETIKETT_FELDER.filter((feld) => feld.schluessel !== "sorte" && feld.schluessel !== "qr" && an(feld.schluessel))
      .map((feld) => ({ name: feldName(feld.schluessel), wert: (wert[feld.schluessel] ?? "").trim() }))
      .filter((zeile) => zeile.wert);
    return kategorie ? [{ name: "Kategorie", wert: kategorie }, ...gewaehlte] : gewaehlte;
  }

  // Hinweis unter den Feldern, für alle gewählten Gebinde zusammen.
  const kategorien = einzeln
    ? [...eimerAuswahl.map((eimer) => kategorieVon(eimer.id)), ...(ohneAnzahl > 0 ? [kategorieVon(null)] : [])]
    : [kategorieVon(null)];
  const kategorieText = kategorien.every(Boolean)
    ? "Bio oder konventionell kommt von selbst dazu, wie im Lager gebucht."
    : kategorien.some(Boolean)
      ? "Bio oder konventionell kommt von selbst dazu. Bei einem Teil fehlt die Angabe im Lager, dort bleibt sie weg."
      : "Bio oder konventionell ist im Lager nicht angegeben und fehlt deshalb auf dem Etikett.";

  const titel = (an("sorte") && werte.sorte.trim()) || typ.name;
  const codePosten = postenCode({ erzeugnistypId: typ.id, ...posten });
  const etiketten: EtikettInhalt[] = (
    einzeln
      ? [
          ...eimerAuswahl.map((eimer) => ({
            titel,
            zeilen: zeilenFuer({
              gewicht: eimer.gewicht,
              kennung: eimerBezeichnung(eimer),
              datum: eimer.eingelagertAm,
              stand: standVon(eimer.id),
              kategorie: kategorieVon(eimer.id),
            }),
            code: an("qr") ? eimerCode(eimer.id) : null,
            gebinde: `${posten.gebindeName} · ${eimerBezeichnung(eimer)}`,
          })),
          ...Array.from({ length: ohneAnzahl }, () => ({
            titel,
            zeilen: zeilenFuer(null),
            code: an("qr") ? codePosten : null,
            gebinde: posten.gebindeName,
          })),
        ]
      : Array.from({ length: anzahl }, () => ({
          titel,
          zeilen: zeilenFuer(null),
          code: an("qr") ? codePosten : null,
          gebinde: posten.gebindeName,
        }))
  ).slice(0, ETIKETT_MAX);

  const masse = ETIKETT_FORMATE.find((eintrag) => eintrag.schluessel === format)!;
  const vorschau = etiketten[0];
  const [belegt, setBelegt] = useState<number[]>([]);
  const [gespeichert, setGespeichert] = useState<number | null>(null);
  const [speichertGerade, startSpeichern] = useTransition();

  // Nur aufheben, gedruckt wird später unter Dokumente -> Etiketten.
  function nurSpeichern() {
    startSpeichern(async () => {
      const { anzahl: neu } = await etikettenSpeichern(JSON.stringify(etiketten));
      setGespeichert(neu);
    });
  }

  return (
    <form
      method="post"
      action="/lager/etikett"
      target="_blank"
      className="flex flex-col gap-4"
      onSubmit={() => setTimeout(() => router.refresh(), 1500)}
    >
      <input type="hidden" name="format" value={format} />
      <input type="hidden" name="belegt" value={belegt.join(",")} />
      <input type="hidden" name="etiketten" value={JSON.stringify(etiketten)} />
      {felder.map((feld) => (
        <input key={feld} type="hidden" name="feld" value={feld} />
      ))}

      <div>
        <FeldTitel>Was soll aufs Etikett?</FeldTitel>
        <div className="flex flex-col gap-1.5">
          {sichtbareFelder.map(({ schluessel }) => {
            const aktiv = an(schluessel);
            const textFeld = schluessel !== "qr" && schluessel !== "nummer";
            const automatisch = einzeln && schluessel === "gewicht";
            return (
              <div
                key={schluessel}
                className={`flex min-h-11 items-center gap-3 rounded-lg border px-3 py-1.5 text-sm ${
                  aktiv ? "border-accent bg-card" : "border-border bg-background"
                }`}
              >
                <label className="flex w-32 shrink-0 sm:w-36 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={aktiv}
                    onChange={() =>
                      setFelder(aktiv ? felder.filter((f) => f !== schluessel) : [...felder, schluessel])
                    }
                    className="h-5 w-5 shrink-0 accent-[var(--accent)]"
                  />
                  <span className="font-medium">{feldName(schluessel)}</span>
                </label>
                {textFeld && !automatisch && (
                  <Input
                    type={schluessel === "datum" ? "date" : "text"}
                    aria-label={feldName(schluessel)}
                    value={werte[schluessel as TextFeld]}
                    maxLength={schluessel === "notiz" ? 120 : 60}
                    placeholder={
                      schluessel === "datum" && einzeln
                        ? "je Eimer"
                        : schluessel === "stand" && einzeln
                          ? "je Eimer"
                          : schluessel === "zustand" && honig
                            ? "z. B. unbearbeitet"
                            : ""
                    }
                    disabled={!aktiv}
                    onChange={(event) => setWerte({ ...werte, [schluessel]: event.target.value })}
                    className="min-w-0 flex-1 py-1.5"
                  />
                )}
                {automatisch && <span className="min-w-0 flex-1 text-xs text-muted">je Eimer, wie gewogen</span>}
                {schluessel === "nummer" && <span className="min-w-0 flex-1 text-xs text-muted">je Eimer</span>}
                {schluessel === "qr" && (
                  <span className="min-w-0 flex-1 text-xs text-muted">führt beim Scannen direkt zu diesem Gebinde</span>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-1.5 text-xs text-muted">{kategorieText}</p>
        {einzeln && (
          <p className="mt-1.5 text-xs text-muted">Datum oder Stand leer lassen: dann steht bei jedem Eimer sein eigener.</p>
        )}
      </div>

      {einzeln ? (
        <div>
          <FeldTitel>Für welche Eimer?</FeldTitel>
          <div className="flex flex-col gap-1.5">
            {posten.eimer.map((eimer) => {
              const gewaehltAn = gewaehlt.includes(eimer.id);
              return (
                <label
                  key={eimer.id}
                  className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-1.5 text-sm ${
                    gewaehltAn ? "border-accent bg-card" : "border-border bg-background"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={gewaehltAn}
                    onChange={() =>
                      setGewaehlt(gewaehltAn ? gewaehlt.filter((id) => id !== eimer.id) : [...gewaehlt, eimer.id])
                    }
                    className="h-5 w-5 shrink-0 accent-[var(--accent)]"
                  />
                  <span className="shrink-0 font-semibold">{eimerBezeichnung(eimer)}</span>
                  <span className="min-w-0 flex-1 text-xs text-muted">eingelagert {kurzesDatum(eimer.eingelagertAm)}</span>
                  <span className="shrink-0 font-semibold tabular-nums">
                    {zahl(eimer.gewicht, einheit)} {einheit}
                  </span>
                </label>
              );
            })}
            {posten.ohneEinzelgewicht > 0 && (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-rand-ruhig px-3 py-1.5 text-sm">
                <span className="min-w-0 flex-1">
                  Ohne Einzelgewicht
                  <span className="block text-xs text-muted">{posten.ohneEinzelgewicht} auf Lager</span>
                </span>
                <Zaehler
                  id="etikett-ohne"
                  name="etikettOhne"
                  wert={ohneAnzahl}
                  setWert={setOhneAnzahl}
                  min={0}
                  max={Math.min(posten.ohneEinzelgewicht, ETIKETT_MAX)}
                  beschriftung="Etiketten für Eimer ohne Einzelgewicht"
                />
              </div>
            )}
          </div>
        </div>
      ) : (
        <div>
          <FeldTitel>Wie viele Etiketten?</FeldTitel>
          <Zaehler
            id="etikett-anzahl"
            name="etikettAnzahl"
            wert={anzahl}
            setWert={setAnzahl}
            min={1}
            max={ETIKETT_MAX}
            beschriftung="Anzahl Etiketten"
          />
        </div>
      )}

      <div>
        <FeldTitel>Größe</FeldTitel>
        <div role="radiogroup" aria-label="Größe" className="flex flex-wrap gap-2">
          {ETIKETT_FORMATE.map((eintrag) => (
            <WahlChip
              key={eintrag.schluessel}
              gruppe="etikett-format"
              aktiv={format === eintrag.schluessel}
              onWahl={() => setFormat(eintrag.schluessel)}
            >
              {eintrag.name}
            </WahlChip>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-muted">{masse.hinweis}</p>
      </div>

      {format === "bogen" && <BogenPlatzWahl belegt={belegt} setBelegt={setBelegt} />}

      {vorschau && (
        <div>
          <FeldTitel>Vorschau</FeldTitel>
          <EtikettVorschau inhalt={vorschau} breite={masse.breite} hoehe={masse.hoehe} />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3">
        <span className="mr-auto text-sm text-muted">
          {etiketten.length === 1 ? "1 Etikett" : `${etiketten.length} Etiketten`}
        </span>
        <Button type="button" variant="secondary" disabled={etiketten.length === 0 || speichertGerade} onClick={nurSpeichern}>
          Nur speichern
        </Button>
        <Button type="submit" disabled={etiketten.length === 0}>
          Als PDF drucken
        </Button>
      </div>
      {gespeichert !== null ? (
        <p role="status" className="rounded-md border border-ok-rand bg-ok-flaeche px-3 py-2 text-sm text-ok">
          {gespeichert === 1 ? "1 Etikett gespeichert." : `${gespeichert} Etiketten gespeichert.`} Drucken kannst du sie
          unter{" "}
          <Link href="/dokumente/etiketten" className="font-semibold underline">
            Dokumente → Etiketten
          </Link>
          .
        </p>
      ) : (
        <p className="text-xs text-muted">
          Jedes Etikett landet auch unter{" "}
          <Link href="/dokumente/etiketten" className="text-accent hover:underline">
            Dokumente → Etiketten
          </Link>
          . Dort kannst du es später nochmal drucken, auch auf einem angefangenen Bogen.
        </p>
      )}
    </form>
  );
}

// Etikett im Kleinen, so wie es im PDF steht. Der QR-Code ist nur angedeutet.
export function EtikettVorschau({ inhalt, breite, hoehe }: { inhalt: EtikettInhalt; breite: number; hoehe: number }) {
  const hochkant = hoehe > breite;
  return (
    <div
      className={`mx-auto flex w-full gap-3 overflow-hidden rounded-md border border-rand-bedienung bg-white p-3 text-[#17191b] shadow-sm ${
        hochkant ? "max-w-44 flex-col" : "max-w-xs flex-row"
      }`}
      style={{ aspectRatio: `${breite} / ${hoehe}` }}
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold leading-tight">{inhalt.titel}</p>
        {inhalt.zeilen.map((zeile) => (
          <p key={zeile.name} className="flex gap-1.5 text-[0.6rem] leading-snug">
            <span className="w-[4.75rem] shrink-0 text-[#5f655f]">{zeile.name}</span>
            <span className="min-w-0 truncate font-semibold">{zeile.wert}</span>
          </p>
        ))}
      </div>
      {inhalt.code && (
        <div
          aria-label="QR-Code"
          className={`aspect-square shrink-0 self-center rounded-sm bg-[repeating-conic-gradient(#17191b_0_25%,#fff_0_50%)] bg-[length:25%_25%] ${
            hochkant ? "w-1/2" : "h-full max-h-24"
          }`}
        />
      )}
    </div>
  );
}

// A4-Bogen mit 8 Plätzen: angetippte Plätze sind schon weg und bleiben frei.
// So lässt sich ein angefangener Bogen aufbrauchen.
export function BogenPlatzWahl({ belegt, setBelegt }: { belegt: number[]; setBelegt: (belegt: number[]) => void }) {
  return (
    <div>
      <FeldTitel>Welche Plätze auf dem Bogen sind schon weg?</FeldTitel>
      <div className="mx-auto grid w-full max-w-[11rem] grid-cols-2 gap-1 rounded-md border border-rand-bedienung bg-background p-1.5" style={{ aspectRatio: "210 / 297" }}>
        {Array.from({ length: BOGEN_PLAETZE }, (_, platz) => {
          const weg = belegt.includes(platz);
          return (
            <button
              key={platz}
              type="button"
              aria-pressed={weg}
              aria-label={`Platz ${platz + 1} ${weg ? "ist schon weg" : "ist frei"}`}
              onClick={() => setBelegt(weg ? belegt.filter((p) => p !== platz) : [...belegt, platz].sort((a, b) => a - b))}
              className={`flex items-center justify-center rounded-sm border text-xs ${
                weg
                  ? "border-dashed border-rand-ruhig bg-background text-muted line-through"
                  : "border-accent bg-card font-semibold text-foreground"
              }`}
            >
              {weg ? "weg" : platz + 1}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-center text-xs text-muted">
        {belegt.length === 0
          ? "Tipp auf einen Platz, wenn das Etikett dort schon abgezogen ist."
          : `Gedruckt wird ab den freien Plätzen, ${BOGEN_PLAETZE - belegt.length} frei auf dem ersten Bogen.`}
      </p>
    </div>
  );
}
