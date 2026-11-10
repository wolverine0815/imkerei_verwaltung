import { Circle, Document, G, Line, Page, Polyline, StyleSheet, Svg, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import { datumAnzeige } from "@/lib/behandlung";
import type { Einstufung, StockkarteBewertung, StockkarteDiagramm, StockkarteSaison, StockkarteVolk, StockkarteZeile } from "@/lib/stockkarte-export";

// Stockkarte als PDF - gleiche Technik wie Behandlungsnachweis und
// Lagerliste: serverseitig mit @react-pdf/renderer und der eingebauten
// Helvetica. Die kann nur WinAnsi, deshalb sind Häkchen und Ampel als kleine
// Kreise gezeichnet statt als Zeichen, und für "entnommen" steht ein
// Halbgeviertstrich statt des Minuszeichens.
//
// Aufbau je Volk: Kopf, Steckbrief mit Königin, dann je Saison Kennzahlen,
// kleine Diagramme und die Tabelle aller Einträge, älteste zuerst. Mehrere
// Völker (Export eines Stands) bekommen je eine eigene Seite.

const FARBE = {
  tinte: "#17191b",
  grau: "#5f6663",
  linie: "#c9ccc7",
  hell: "#f3f4f1",
  gruen: "#2f7d4f",
  gelb: "#d9a400",
  rot: "#b3261e",
  honig: "#c98a12",
  akzent: "#2f6f4f",
};

const AMPEL: Record<Einstufung, string> = { gruen: FARBE.gruen, gelb: FARBE.gelb, rot: FARBE.rot };

const STREIFEN: Record<StockkarteZeile["art"], string> = {
  durchsicht: FARBE.akzent,
  fuetterung: "#9cc7a9",
  behandlung: FARBE.honig,
  verfahren: FARBE.honig,
  wechsel: "#3061c9",
};

const stil = StyleSheet.create({
  seite: {
    paddingTop: 30,
    paddingBottom: 44,
    paddingHorizontal: 32,
    fontSize: 8,
    fontFamily: "Helvetica",
    color: FARBE.tinte,
  },
  kopfZeile: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    borderBottomWidth: 1.5,
    borderBottomColor: FARBE.akzent,
    paddingBottom: 5,
    marginBottom: 10,
  },
  titel: { fontSize: 15, fontFamily: "Helvetica-Bold" },
  untertitel: { fontSize: 8, color: FARBE.grau, marginTop: 2 },
  kopfRechts: { fontSize: 8, textAlign: "right", lineHeight: 1.5 },
  gedaempft: { color: FARBE.grau },

  steckbrief: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 12,
  },
  steckbriefKasten: {
    flex: 1,
    backgroundColor: FARBE.hell,
    borderRadius: 4,
    padding: 7,
  },
  kastenTitel: { fontSize: 7, color: FARBE.grau, fontFamily: "Helvetica-Bold", marginBottom: 3, textTransform: "uppercase" },
  steckbriefZeile: { flexDirection: "row", marginBottom: 1.5 },
  steckbriefName: { width: 56, color: FARBE.grau },
  steckbriefWert: { flex: 1 },

  saisonTitel: {
    fontSize: 12,
    fontFamily: "Helvetica-Bold",
    color: FARBE.akzent,
    // Abstand oben statt unten an der Saison davor: ein Abstandshalter am Ende
    // rutschte sonst auf die nächste Seite und nahm den festen Tabellenkopf mit.
    marginTop: 14,
    marginBottom: 5,
  },
  kennzahlen: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 8 },
  kennzahl: {
    borderWidth: 0.6,
    borderColor: FARBE.linie,
    borderRadius: 4,
    paddingVertical: 4,
    paddingHorizontal: 6,
    minWidth: 70,
  },
  kennzahlTitel: { fontSize: 6.5, color: FARBE.grau },
  kennzahlWert: { fontSize: 10, fontFamily: "Helvetica-Bold", marginTop: 1 },
  kennzahlZusatz: { fontSize: 6.5, color: FARBE.grau, marginTop: 1, maxWidth: 130 },

  diagramme: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 6, marginBottom: 8 },
  diagramm: { width: 259 },
  diagrammTitel: { fontSize: 7, color: FARBE.grau, marginBottom: 2 },
  diagrammLegende: { flexDirection: "row", flexWrap: "wrap", columnGap: 7, rowGap: 1, marginTop: 1 },
  legendeEintrag: { flexDirection: "row", alignItems: "center", gap: 2, fontSize: 6 },

  bandZeile: { flexDirection: "row", alignItems: "center", marginBottom: 1.5 },
  bandName: { width: 62, fontSize: 6.5, color: FARBE.grau },
  bandZelle: { alignItems: "center", justifyContent: "center" },
  bandKaestchen: {
    width: 11,
    height: 9,
    borderRadius: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  bandZahl: { fontSize: 5.5, fontFamily: "Helvetica-Bold" },
  bandDatum: { fontSize: 5, color: FARBE.grau, textAlign: "center" },

  zeile: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: FARBE.linie,
    borderRightWidth: 0.5,
    borderRightColor: FARBE.linie,
  },
  kopfzelle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 6.5,
    color: "#3d4340",
    paddingVertical: 3,
    paddingHorizontal: 2.5,
  },
  // Rahmen um die Tabelle: links so breit wie der farbige Streifen der Zeilen,
  // damit die Spalten übereinander stehen.
  kopfzeile: {
    flexDirection: "row",
    backgroundColor: FARBE.hell,
    borderTopWidth: 0.5,
    borderTopColor: FARBE.linie,
    borderRightWidth: 0.5,
    borderRightColor: FARBE.linie,
    borderBottomWidth: 1.2,
    borderBottomColor: FARBE.tinte,
    borderLeftWidth: 2.5,
    borderLeftColor: FARBE.linie,
  },
  zelle: { fontSize: 7.5, paddingVertical: 3, paddingHorizontal: 2.5, lineHeight: 1.3 },
  datum: { fontFamily: "Helvetica-Bold" },
  warnung: { color: FARBE.rot, fontFamily: "Helvetica-Bold" },
  leer: { fontSize: 8.5, color: FARBE.grau, fontStyle: "italic", marginBottom: 10 },
  legende: { fontSize: 6.5, color: FARBE.grau, marginTop: -4, marginBottom: 4 },
  fussnote: {
    position: "absolute",
    bottom: 20,
    left: 32,
    right: 32,
    fontSize: 6.5,
    color: FARBE.grau,
    borderTopWidth: 0.5,
    borderTopColor: FARBE.linie,
    paddingTop: 4,
    flexDirection: "row",
    justifyContent: "space-between",
  },
});

// Spaltenbreiten in pt, "flex" teilt sich den Rest (A4 hoch: 531 pt nutzbar).
// Spalten ohne einen einzigen Wert beim Volk fallen weg (siehe sichtbareSpalten).
type SpaltenSchluessel = "datum" | "sichtung" | "staerke" | "waben" | "varroa" | "note" | "fuetterung" | "bemerkungen";
type Spalte = { schluessel: SpaltenSchluessel; titel: string; breite: number | "flex" };
const SPALTEN: Spalte[] = [
  { schluessel: "datum", titel: "Datum", breite: 46 },
  { schluessel: "sichtung", titel: "K  S  L  B  W", breite: 56 },
  { schluessel: "staerke", titel: "Gassen / bebr.", breite: 38 },
  { schluessel: "waben", titel: "Waben", breite: 72 },
  { schluessel: "varroa", titel: "Varroa", breite: 54 },
  { schluessel: "note", titel: "Note", breite: 28 },
  { schluessel: "fuetterung", titel: "Fütterung", breite: 68 },
  { schluessel: "bemerkungen", titel: "Bemerkungen", breite: "flex" },
];
const breiteStil = (spalte: Spalte) => (spalte.breite === "flex" ? { flex: 1 } : { width: spalte.breite });

// Welche Spalten das Volk braucht. Vom frei gewordenen Platz bekommt die
// Fütterung bis zu 36 pt (sonst bricht "Zuckerwasser 0,7:1, 5,0 l ..." dreimal
// um), der Rest geht an die Bemerkungen.
function sichtbareSpalten(volk: StockkarteVolk): Spalte[] {
  const zeilen = volk.saisons.flatMap((saison) => saison.zeilen);
  const hatWert: Record<SpaltenSchluessel, boolean> = {
    datum: true,
    bemerkungen: true,
    sichtung: zeilen.some((zeile) => zeile.sichtung),
    staerke: zeilen.some((zeile) => zeile.staerke),
    waben: zeilen.some((zeile) => zeile.waben),
    varroa: zeilen.some((zeile) => zeile.varroa),
    note: zeilen.some((zeile) => zeile.note),
    fuetterung: zeilen.some((zeile) => zeile.fuetterung),
  };
  const frei = SPALTEN.reduce(
    (summe, spalte) => summe + (!hatWert[spalte.schluessel] && typeof spalte.breite === "number" ? spalte.breite : 0),
    0,
  );
  return SPALTEN.filter((spalte) => hatWert[spalte.schluessel]).map((spalte) =>
    spalte.schluessel === "fuetterung" ? { ...spalte, breite: 68 + Math.min(frei, 36) } : spalte,
  );
}

function Punkt({ farbe, voll, groesse = 6 }: { farbe: string; voll: boolean; groesse?: number }) {
  const r = groesse / 2;
  return (
    <Svg width={groesse} height={groesse} viewBox={`0 0 ${groesse} ${groesse}`}>
      <Circle cx={r} cy={r} r={r - 0.5} fill={voll ? farbe : "none"} stroke={voll ? farbe : FARBE.linie} strokeWidth={0.8} />
    </Svg>
  );
}

function Sichtung({ sichtung }: { sichtung: NonNullable<StockkarteZeile["sichtung"]> }) {
  const werte = [sichtung.koenigin, sichtung.stifte, sichtung.larven, sichtung.brut, sichtung.weiselzellen];
  return (
    <View style={{ flexDirection: "row", gap: 4.5, paddingTop: 1.5 }}>
      {werte.map((wert, index) => (
        <Punkt key={index} farbe={index === 4 ? FARBE.honig : FARBE.akzent} voll={wert} />
      ))}
    </View>
  );
}

function TabellenZeile({ zeile, gestreift, spalten }: { zeile: StockkarteZeile; gestreift: boolean; spalten: Spalte[] }) {
  const zelle: Record<SpaltenSchluessel, ReactNode> = {
    datum: <Text style={stil.datum}>{datumAnzeige(zeile.datum)}</Text>,
    sichtung: zeile.sichtung ? <Sichtung sichtung={zeile.sichtung} /> : null,
    staerke: <Text>{zeile.staerke ?? ""}</Text>,
    waben: <Text>{zeile.waben ?? ""}</Text>,
    varroa: <Text style={zeile.varroa?.schwelle ? stil.warnung : {}}>{zeile.varroa?.text ?? ""}</Text>,
    note: zeile.note ? (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 2.5 }}>
        {zeile.note.einstufung && <Punkt farbe={AMPEL[zeile.note.einstufung]} voll groesse={5} />}
        <Text>{zeile.note.text}</Text>
      </View>
    ) : null,
    fuetterung: <Text>{zeile.fuetterung ?? ""}</Text>,
    bemerkungen: <Text>{zeile.bemerkungen.join("\n")}</Text>,
  };
  return (
    <View
      style={[
        stil.zeile,
        { borderLeftWidth: 2.5, borderLeftColor: STREIFEN[zeile.art] },
        gestreift ? { backgroundColor: FARBE.hell } : {},
      ]}
      wrap={false}
    >
      {spalten.map((spalte) => (
        <View key={spalte.schluessel} style={[stil.zelle, breiteStil(spalte)]}>
          {zelle[spalte.schluessel]}
        </View>
      ))}
    </View>
  );
}

// Kleines Liniendiagramm über die Saison: x = Tag im Jahr. Mengen von 0 bis
// zum höchsten Wert, Bewertungen von 1 (oben, beste Stufe) bis 6. Mehrere
// Linien bekommen eine Legende darunter.
function Diagramm({ diagramm, jahr }: { diagramm: StockkarteDiagramm; jahr: number }) {
  const B = 259;
  const H = 58;
  const RAND = { links: 16, unten: 10, oben: 4 };
  const anfang = new Date(jahr, 0, 1).getTime();
  const ende = new Date(jahr + 1, 0, 1).getTime();
  const alle = diagramm.linien.flatMap((linie) => linie.punkte.map((punkt) => punkt.wert));
  const istNote = diagramm.art === "note";
  const hoechst = Math.max(...alle);
  const oben = hoechst > 0 ? hoechst * 1.1 : 1;
  const innen = H - RAND.unten - RAND.oben;
  const x = (datum: Date) => RAND.links + ((datum.getTime() - anfang) / (ende - anfang)) * (B - RAND.links - 2);
  const y = (wert: number) => RAND.oben + (istNote ? (wert - 1) / 5 : 1 - wert / oben) * innen;
  const zahl = (wert: number) => String(Math.round(wert * 10) / 10).replace(".", ",");
  const MONAT = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
  const skala = istNote ? [1, 2, 3, 4, 5, 6] : [hoechst];

  return (
    <View style={stil.diagramm} wrap={false}>
      <Text style={stil.diagrammTitel}>
        {diagramm.titel}
        {istNote ? " (1 = beste Stufe, 6 = schlechteste)" : diagramm.einheit ? ` (${diagramm.einheit})` : ""}
      </Text>
      <Svg width={B} height={H} viewBox={`0 0 ${B} ${H}`}>
        {istNote &&
          skala.map((stufe) => (
            <Line key={stufe} x1={RAND.links} y1={y(stufe)} x2={B} y2={y(stufe)} stroke={FARBE.hell} strokeWidth={0.6} />
          ))}
        <Polyline points={`${RAND.links},${RAND.oben} ${RAND.links},${H - RAND.unten} ${B},${H - RAND.unten}`} stroke={FARBE.linie} strokeWidth={0.6} fill="none" />
        {skala.map((stufe) => (
          <Text key={stufe} x={1} y={y(stufe) + 2} style={{ fontSize: 5.5 }} fill={FARBE.grau}>
            {zahl(stufe)}
          </Text>
        ))}
        {[0, 2, 4, 6, 8, 10].map((monat) => (
          <Text key={monat} x={x(new Date(jahr, monat, 1))} y={H - 2} style={{ fontSize: 5.5 }} fill={FARBE.grau}>
            {MONAT[monat]}
          </Text>
        ))}
        {diagramm.linien.map((linie) => (
          <G key={linie.name}>
            {linie.punkte.length > 1 && (
              <Polyline
                points={linie.punkte.map((punkt) => `${x(punkt.datum)},${y(punkt.wert)}`).join(" ")}
                stroke={linie.farbe}
                strokeWidth={1.1}
                fill="none"
              />
            )}
            {linie.punkte.map((punkt, index) => (
              <Circle key={index} cx={x(punkt.datum)} cy={y(punkt.wert)} r={1.4} fill={linie.farbe} />
            ))}
          </G>
        ))}
      </Svg>
      {diagramm.linien.length > 1 && (
        <View style={stil.diagrammLegende}>
          {diagramm.linien.map((linie) => (
            <View key={linie.name} style={stil.legendeEintrag}>
              <Punkt farbe={linie.farbe} voll groesse={5} />
              <Text>{linie.name}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

// Ampel-Band der Bewertungen: je Kriterium eine Zeile, je bewerteter
// Durchsicht ein Kästchen in der Farbe der Ampel (gleiche Schwellen wie in
// der App) mit der Note darin. Die Spalten stehen in zeitlicher Folge, nicht
// maßstäblich, damit dicht aufeinander folgende Durchsichten nicht ineinander
// laufen.
// Bis zu 15 Durchsichten passt das Band in die halbe Breite neben das
// Volksstärke-Diagramm, sonst nimmt es die ganze Zeile darunter.
const BAND_HALB_BIS = 15;
const BAND_NAME = 62; // wie stil.bandName
function bandBreite(bewertung: StockkarteBewertung): number {
  return bewertung.spalten.length <= BAND_HALB_BIS ? 259 : 531;
}

function Bewertungsband({ bewertung }: { bewertung: StockkarteBewertung }) {
  const gesamt = bandBreite(bewertung);
  const breite = Math.min(22, (gesamt - BAND_NAME) / bewertung.spalten.length);
  const zweistellig = (zahl: number) => String(zahl).padStart(2, "0");
  const AMPEL_TEXT: Record<Einstufung, string> = { gruen: "#ffffff", gelb: FARBE.tinte, rot: "#ffffff" };
  return (
    <View style={{ width: gesamt }} wrap={false}>
      <Text style={stil.diagrammTitel}>Bewertung (Note 1 = beste Stufe, Farbe wie die Ampel in der App)</Text>
      {bewertung.zeilen.map((zeile) => (
        <View key={zeile.name} style={stil.bandZeile}>
          <Text style={stil.bandName}>{zeile.name}</Text>
          {zeile.werte.map((wert, index) => (
            <View key={index} style={[stil.bandZelle, { width: breite }]}>
              {wert ? (
                <View
                  style={[
                    stil.bandKaestchen,
                    { backgroundColor: wert.einstufung ? AMPEL[wert.einstufung] : FARBE.grau },
                  ]}
                >
                  <Text style={[stil.bandZahl, { color: wert.einstufung ? AMPEL_TEXT[wert.einstufung] : "#ffffff" }]}>
                    {wert.text}
                  </Text>
                </View>
              ) : (
                <View style={[stil.bandKaestchen, { borderWidth: 0.5, borderColor: FARBE.linie }]} />
              )}
            </View>
          ))}
        </View>
      ))}
      <View style={stil.bandZeile}>
        <Text style={stil.bandName} />
        {bewertung.spalten.map((datum, index) => (
          <Text key={index} style={[stil.bandDatum, { width: breite }]}>
            {breite >= 14 ? `${zweistellig(datum.getDate())}.${zweistellig(datum.getMonth() + 1)}.` : zweistellig(datum.getDate())}
          </Text>
        ))}
      </View>
    </View>
  );
}

// Kopf und Zeilen stehen in einer eigenen Hülle: ein fester Kopf (fixed)
// erscheint auf jeder Seite, die seine Hülle berührt. Hinge er direkt an der
// Saison, stünde er schon am Ende der Seite davor, wenn die Überschrift auf
// die nächste Seite rutscht. minPresenceAhead zieht Überschrift und Diagramme
// mit auf die nächste Seite, wenn danach kein Platz mehr für die Tabelle ist.
function Saison({ saison, spalten }: { saison: StockkarteSaison; spalten: Spalte[] }) {
  return (
    <View>
      <View wrap={false} minPresenceAhead={60}>
        <Text style={stil.saisonTitel}>Saison {saison.jahr}</Text>
        <View style={stil.kennzahlen}>
          {saison.kennzahlen.map((kennzahl) => (
            <View key={kennzahl.titel} style={stil.kennzahl}>
              <Text style={stil.kennzahlTitel}>{kennzahl.titel}</Text>
              <Text style={stil.kennzahlWert}>{kennzahl.wert}</Text>
              {kennzahl.zusatz ? <Text style={stil.kennzahlZusatz}>{kennzahl.zusatz}</Text> : null}
            </View>
          ))}
        </View>
      </View>
      {(saison.diagramme.length > 0 || saison.bewertung) && (
        // Volksstärke und Ampel-Band nebeneinander, bei vielen Durchsichten
        // bricht das Band in die nächste Zeile um.
        <View style={stil.diagramme} minPresenceAhead={40}>
          {saison.diagramme.slice(0, 1).map((diagramm) => (
            <Diagramm key={diagramm.titel} diagramm={diagramm} jahr={saison.jahr} />
          ))}
          {saison.bewertung && <Bewertungsband bewertung={saison.bewertung} />}
          {saison.diagramme.slice(1).map((diagramm) => (
            <Diagramm key={diagramm.titel} diagramm={diagramm} jahr={saison.jahr} />
          ))}
        </View>
      )}
      <View>
        <View style={stil.kopfzeile} fixed>
          {spalten.map((spalte) => (
            <Text key={spalte.schluessel} style={[stil.kopfzelle, breiteStil(spalte)]}>
              {spalte.titel}
            </Text>
          ))}
        </View>
        {saison.zeilen.map((zeile, index) => (
          <TabellenZeile key={zeile.schluessel} zeile={zeile} gestreift={index % 2 === 1} spalten={spalten} />
        ))}
      </View>
    </View>
  );
}

function VolkSeite({
  volk,
  zeitraum,
  halter,
  erstelltAm,
}: {
  volk: StockkarteVolk;
  zeitraum: string;
  halter: string | null;
  erstelltAm: Date;
}) {
  const spalten = sichtbareSpalten(volk);
  const zeigt = (schluessel: SpaltenSchluessel) => spalten.some((spalte) => spalte.schluessel === schluessel);
  const legende = [
    zeigt("sichtung") && "Sichtung: K Königin, S Stifte, L Larven, B verdeckelte Brut, W Weiselzellen (gefüllt = gesehen).",
    zeigt("note") && "Note: Gesamteindruck, 1 sehr gut bis 6 ungenügend.",
    zeigt("waben") && "Waben: + gegeben, – entnommen.",
    "Linker Rand: grün Durchsicht, hellgrün Fütterung, orange Behandlung oder Verfahren, blau Königin.",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <Page size="A4" style={stil.seite}>
      <View style={stil.kopfZeile} fixed>
        <View style={{ flex: 1 }}>
          <Text style={stil.titel}>Stockkarte {volk.name}</Text>
          <Text style={stil.untertitel}>
            {volk.standName} · {zeitraum}
          </Text>
        </View>
        <View style={stil.kopfRechts}>
          {halter ? <Text>{halter}</Text> : null}
          <Text style={stil.gedaempft}>Stand {datumAnzeige(erstelltAm)}</Text>
        </View>
      </View>

      <View style={stil.steckbrief}>
        <View style={stil.steckbriefKasten}>
          <Text style={stil.kastenTitel}>Volk</Text>
          {volk.steckbrief.map((zeile) => (
            <View key={zeile.titel} style={stil.steckbriefZeile}>
              <Text style={stil.steckbriefName}>{zeile.titel}</Text>
              <Text style={stil.steckbriefWert}>{zeile.wert}</Text>
            </View>
          ))}
        </View>
        <View style={stil.steckbriefKasten}>
          <Text style={stil.kastenTitel}>Königin</Text>
          {volk.koenigin ? (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 2 }}>
                {volk.koenigin.farbe && (
                  <Svg width={8} height={8} viewBox="0 0 8 8">
                    <Circle cx={4} cy={4} r={3.5} fill={volk.koenigin.farbe} stroke={FARBE.grau} strokeWidth={0.5} />
                  </Svg>
                )}
                <Text style={{ fontFamily: "Helvetica-Bold" }}>{volk.koenigin.kennung}</Text>
              </View>
              {volk.koenigin.zeile ? <Text>{volk.koenigin.zeile}</Text> : null}
            </>
          ) : (
            <Text style={stil.gedaempft}>keine Königin eingetragen</Text>
          )}
          {volk.notizen ? (
            <>
              <Text style={[stil.kastenTitel, { marginTop: 6 }]}>Notizen</Text>
              <Text>{volk.notizen}</Text>
            </>
          ) : null}
        </View>
      </View>

      {/* Legende oben unter dem Steckbrief: am Ende stand sie sonst auch mal
          allein auf einer eigenen Seite. */}
      <Text style={stil.legende}>{legende}</Text>

      {volk.saisons.length === 0 ? (
        <Text style={stil.leer}>Für diesen Zeitraum gibt es keine Einträge.</Text>
      ) : (
        volk.saisons.map((saison) => <Saison key={saison.jahr} saison={saison} spalten={spalten} />)
      )}

      <View style={stil.fussnote} fixed>
        <Text>
          Stockkarte {volk.name} · {zeitraum} · erstellt mit der Imkereiverwaltung
        </Text>
        <Text render={({ pageNumber, totalPages }) => `Seite ${pageNumber} von ${totalPages}`} />
      </View>
    </Page>
  );
}

/// Ein PDF mit einer oder mehreren Stockkarten (je Volk ab einer neuen Seite).
export async function stockkartePdfErzeugen({
  voelker,
  zeitraum,
  titel,
  halter,
  erstelltAm,
}: {
  voelker: StockkarteVolk[];
  zeitraum: string;
  titel: string;
  halter: string | null;
  erstelltAm: Date;
}): Promise<Buffer> {
  return renderToBuffer(
    <Document title={`${titel} · ${zeitraum}`} author={halter ?? "Imkereiverwaltung"} subject="Stockkarte">
      {voelker.map((volk, index) => (
        <VolkSeite key={index} volk={volk} zeitraum={zeitraum} halter={halter} erstelltAm={erstelltAm} />
      ))}
    </Document>,
  );
}
