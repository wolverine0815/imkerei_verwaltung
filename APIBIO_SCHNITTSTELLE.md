# Schnittstelle zur APIBIO Verwaltung (Version 1)

Anleitung für die Umsetzung in der Imkereiverwaltung. Geschrieben am 12.11.2026 in der Sitzung der APIBIO Verwaltung (Repository `apibio_goods_flow`, Plan dort in `IDEEN.md` unter A6/B12). Die APIBIO-Seite wird nach genau diesem Vertrag gebaut. Ändert sich etwas am Vertrag, dann in beiden Projekten und mit neuer Versionsnummer.

Für die Umsetzung gelten die Regeln aus `CLAUDE.md` dieses Projekts (Namen, Texte, Commits, vorher fragen).

## Ziel

Mitglieder des Vereins APIBIO, die ihre Imkerei mit der Imkereiverwaltung führen, sollen Bienenstände, Lager, Ernten und Abfüllungen nicht ein zweites Mal in die APIBIO Verwaltung tippen. Die Imkereiverwaltung schickt diese Daten an APIBIO.

**Umfang Version 1:** Bienenstände, Lager, Ernten, Abfüllungen. Dazu (ergänzt 14.11.2026, APIBIO IDEEN.md B18) Stockkarten je Volk als Unterlage für die laufende Kontrolle, nur auf ausdrücklichen Knopfdruck.
**Nicht in Version 1** (Option für später): Zertifikate, Rechnungen, Lieferscheine und andere Nachweise, Völker und Behandlungen als Daten (als Stockkarte für die Kontrolle schon), Verkäufe, Preise, Käufer.

## Entscheidungen (Pat, 12.11.2026)

1. **Der Schlüssel entsteht in APIBIO.** Das Mitglied erstellt ihn dort unter Einstellungen → „Verbindung zur Imkereiverwaltung“. Er wird einmal angezeigt und in der Imkereiverwaltung eingefügt. APIBIO speichert nur einen Prüfwert, kann ihn also nicht noch einmal zeigen. Ein Schlüssel je Mitglied; ein neuer ersetzt den alten. Der Vorstand von APIBIO sieht Verbindungen und kann sie sperren.
2. **Die Imkereiverwaltung liefert aktiv (Push).** APIBIO ruft nie bei der Imkereiverwaltung an, sie läuft ja beim Imker und ist nicht immer erreichbar. Gesendet wird per Knopf „An APIBIO senden“ und, wenn eingeschaltet, automatisch.
3. **Die Imkereiverwaltung fragt nur ab, was sie zur Anzeige braucht:** ob die Verbindung steht, den Bio-Status, Fristen und das Ergebnis jeder gesendeten Zeile.
4. **Bienenstände und Lager** übernimmt APIBIO direkt (anlegen oder ändern).
5. **Ernten und Abfüllungen** kommen in APIBIO als **Vorschlag** an. Das Mitglied bestätigt sie dort mit einem Tipp, erst dann sind sie Meldungen an den Verein (mit Korrekturstunde und Storno nach den Regeln von APIBIO). So bleibt die Meldung eine Erklärung des Mitglieds.
6. **Bio oder konventionell (ergänzt 13.11.2026):** Die Imkereiverwaltung schickt die Kategorie mit, wenn sie sie kennt (Feld `category`). Sie kennt sie über einen neuen Bio-Status je Volk (siehe „Was in der Imkereiverwaltung zu bauen ist“). Bisher steht das bei Pat nur frei im Kommentarfeld; daraus wird nichts abgeleitet.

## Ablauf für das Mitglied

1. APIBIO: Einstellungen → Verbindung zur Imkereiverwaltung → Schlüssel erstellen, kopieren.
2. Imkereiverwaltung: Einstellungen → APIBIO → Adresse der APIBIO Verwaltung (z. B. `https://apibio.example.de`) und Schlüssel einfügen → „Verbindung prüfen“ zeigt den Namen des APIBIO-Zugangs.
3. Imkereiverwaltung: „An APIBIO senden“. Die Seite zeigt vorher, was neu oder geändert ist, und danach je Zeile das Ergebnis (angenommen, als Vorschlag angekommen, abgelehnt mit Grund).
4. APIBIO: Die Vorschläge stehen auf der Übersicht, das Mitglied prüft und bestätigt sie.

## Vertrag

### Allgemein

- Basis: die eingetragene Adresse plus `/api/v1/…`. Nur HTTPS, außer `localhost` und `127.0.0.1` zum Testen.
- Kopf: `Authorization: Bearer <Schlüssel>`, `Content-Type: application/json; charset=utf-8`. Ausnahme `inspection-documents`: `multipart/form-data`, den Content-Type setzt `fetch` beim `FormData` selbst.
- Schlüssel: beginnt mit `apibio_`, danach 43 Zeichen (32 Bytes, base64url). Nie in Logs oder Fehlermeldungen ausgeben.
- Datum: `JJJJ-MM-TT` als Kalendertag in Europe/Berlin. Zahlen als JSON-Zahlen mit Punkt (`12.5`), Gewichte in kg, Glasgrößen in g.
- Jede Zeile trägt `sourceId`: die feste Kennung des Datensatzes in der Imkereiverwaltung (die `id`, cuid). APIBIO gleicht darüber ab (`@@unique([userId, sourceId])` je Art). Dieselbe Zeile zweimal zu senden ist unschädlich.
- Grenzen: höchstens 200 Zeilen je Anfrage, höchstens 1 MB, höchstens 60 Anfragen je Minute und Schlüssel. Mehr Zeilen in mehreren Anfragen.
- Texte (`error`) kommen auf Deutsch und sind so formuliert, dass sie dem Imker direkt angezeigt werden können.

### Antworten im Fehlerfall (ganze Anfrage)

| Status | Bedeutung | Was die Imkereiverwaltung tut |
|---|---|---|
| 401 `{"error": "…"}` | Schlüssel falsch, zurückgezogen oder vom Vorstand gesperrt | Hinweis „Schlüssel ungültig, bitte in APIBIO einen neuen erstellen“, nicht automatisch wiederholen |
| 403 | Zugang in APIBIO gesperrt oder ausgetreten | Hinweis anzeigen, nicht wiederholen |
| 413 | zu groß | in kleinere Pakete teilen |
| 422 `{"error": "…"}` | Inhalt nicht lesbar (kein JSON, Pflichtfeld der Anfrage fehlt) | Fehler anzeigen, ist ein Programmfehler |
| 429 mit `Retry-After` | zu viele Anfragen | nach der angegebenen Zeit wiederholen |
| 5xx oder kein Netz | APIBIO gerade nicht erreichbar | später wiederholen (Warteschlange) |

Einzelne abgelehnte Zeilen stehen in der normalen Antwort (Status 200) mit `result: "rejected"` und `error`.

### `GET /api/v1/status`

Zum Prüfen der Verbindung und für Hinweise in der Imkereiverwaltung.

```json
{
  "version": 1,
  "account": { "name": "Schmidt, Jonas" },
  "organic": { "status": "ORGANIC", "since": "2024-05-01" },
  "rules": { "harvestReportDays": 14, "yearReportDeadline": "2027-03-15" },
  "proposals": { "harvests": 2, "packagings": 0 },
  "inspection": { "year": 2026, "acceptsDocuments": true, "since": "2025-08-20", "documentsRequest": "Bitte noch die Stockkarte von Volk 4.", "stockCards": 3 }
}
```

`organic.status`: `ORGANIC`, `CONVERSION` (in Umstellung) oder `CONVENTIONAL`. `proposals`: Vorschläge, die in APIBIO noch auf Bestätigung warten.

`inspection` (ergänzt 14.11.2026): `null` ohne laufende Kontrolle. Sonst `year`, `acceptsDocuments` (nur dann Stockkarten schicken), `since` (Stockkarten ab diesem Tag erzeugen), `documentsRequest` (was der Kontrolleur noch braucht, zum Anzeigen) und `stockCards` (so viele liegen schon dort).

### `POST /api/v1/inspection-documents` (Stockkarten an die Kontrolle)

Ausführlich in der APIBIO Verwaltung unter `/api-docs#inspection-documents` und in `/api/v1/openapi.json`. `multipart/form-data`, je Anfrage eine Datei:

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `file` | ja | PDF, JPEG oder PNG, höchstens 10 MB. Erkannt am Inhalt, Word wird abgelehnt. |
| `sourceId` | ja | `Volk.id`, höchstens 64 Zeichen. Daran erkennt APIBIO neue Fassungen derselben Stockkarte. |
| `note` | nein | höchstens 200 Zeichen, z. B. „Volk 4 · Hausstand, seit 20.08.2025“ |

Antwort (Status 200): `{ "result": "created" | "replaced" | "unchanged" | "rejected", "error"?: "…", "documentId"?: "…" }`.

- `unchanged`: dieselbe Datei liegt schon dort.
- `replaced`: neue Fassung desselben Volks, solange der Kontrolleur die alte nicht geprüft hat; danach `created`, die neue kommt dazu.
- `rejected`: keine laufende Kontrolle, Unterlagen schon abgeschlossen, falsche Dateiart oder mehr als 100 Unterlagen. `error` ist deutsch und zum Anzeigen gedacht.
- Fehler der ganzen Anfrage wie oben: 401, 403, 413, 422, 429.

Regeln: nur auf ausdrücklichen Knopfdruck, nie automatisch und nicht in der täglichen Sendung. Je Volk eine Datei. Auf der Seite erklären, dass Stockkarten Völker und Behandlungen zeigen. Je Volk merken, was zuletzt gesendet wurde (Prüfwert, Ergebnis).

### `POST /api/v1/sites` (Bienenstände und Lager)

```json
{
  "sites": [
    { "sourceId": "clx1…", "kind": "APIARY", "name": "Hausstand", "street": "Am Lindenberg 7", "postalCode": "79199", "city": "Kirchzarten", "latitude": 47.967, "longitude": 7.954, "isMigratory": false, "archived": false },
    { "sourceId": "clx2…", "kind": "STORAGE", "name": "Schleuderraum", "archived": false }
  ]
}
```

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `sourceId` | ja | `Bienenstand.id` bzw. `Lagerort.id` |
| `kind` | ja | `APIARY` (Bienenstand) oder `STORAGE` (Lager, Schleuderraum) |
| `name` | ja | höchstens 80 Zeichen |
| `street`, `postalCode`, `city` | nein | höchstens 120, 10, 80 Zeichen |
| `latitude`, `longitude` | nein | WGS84, beide oder keins |
| `isMigratory` | nein | nur bei `APIARY`: Wanderstand |
| `archived` | nein | nicht mehr genutzt; APIBIO archiviert, löscht nie |
| `remark` | nein | höchstens 500 Zeichen |

Regeln in APIBIO: anlegen, wenn die `sourceId` neu ist, sonst ändern. **Nur gesendete Felder überschreiben.** Fehlt ein Feld oder ist es `null`, bleibt der Wert in APIBIO stehen. So geht z. B. die Adresse nicht verloren, die das Mitglied in APIBIO für ein Lager nachträgt (die Imkereiverwaltung kennt beim Lagerort keine Adresse). Ein Stand, der nicht mitkommt, bleibt in APIBIO unverändert.

Antwort:

```json
{ "results": [ { "sourceId": "clx1…", "result": "created" }, { "sourceId": "clx2…", "result": "rejected", "error": "Der Name fehlt." } ] }
```

`result`: `created`, `updated`, `unchanged` oder `rejected`.

### `POST /api/v1/harvests` (Ernten, als Vorschlag)

```json
{
  "harvests": [
    { "sourceId": "clx3…", "date": "2026-07-12", "product": "HONEY", "category": "ORGANIC", "quantityKg": 18.4, "variety": "Rapshonig", "remark": "Volk 4 und 7" },
    { "sourceId": "clx4…", "withdrawn": true }
  ]
}
```

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `sourceId` | ja | `ErzeugnisBuchung.id` |
| `date` | ja | Tag der Ernte |
| `product` | ja | `HONEY`, `WAX`, `POLLEN`, `PROPOLIS`, `BEE_BREAD` |
| `quantityKg` | ja | größer 0, höchstens 3 Nachkommastellen |
| `variety` | nein | Sorte, kommt in APIBIO in die Bemerkung |
| `remark` | nein | höchstens 500 Zeichen |
| `category` | nein | `ORGANIC` oder `CONVENTIONAL`; weglassen, wenn unbekannt |
| `withdrawn` | nein | `true`: die Ernte gibt es nicht mehr (in der Imkereiverwaltung gelöscht) |

Kategorie: Ist `category` gesetzt, setzt APIBIO sie im Vorschlag vor. Fehlt sie, setzt APIBIO sie nach dem Bio-Status des Mitglieds vor. In beiden Fällen sieht das Mitglied sie beim Bestätigen und kann sie ändern. Eine andere `category` bei gleicher `sourceId` ändert einen offenen Vorschlag (`updated`).

Antwort je Zeile, `result`:

- `proposed`: neu als Vorschlag angekommen
- `updated`: offener Vorschlag geändert
- `unchanged`
- `withdrawn`: offener Vorschlag entfernt
- `locked`: schon bestätigt, ist eine Meldung. Änderungen gehen nur noch in APIBIO (Korrekturstunde, sonst Storno). Mit `error`, der das sagt. Die Imkereiverwaltung zeigt das an und schickt diese Zeile nicht immer wieder.
- `rejected`: mit `error` (z. B. „Das Datum liegt in der Zukunft.“, „Die Menge ist größer als die Grenze des Vereins (5.000 kg).“). Geprüft wird wie im Formular von APIBIO.

### `POST /api/v1/packagings` (Abfüllungen, als Vorschlag)

```json
{
  "packagings": [
    { "sourceId": "clx5…", "date": "2026-07-20", "product": "HONEY", "variety": "Frühtracht", "unitCount": 30, "unitSizeG": 500, "bestBefore": "2028-07-20", "lossKg": 0.3, "remark": "gerührt" }
  ]
}
```

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `sourceId` | ja | `ErzeugnisBuchung.id` der Zugangsbuchung ins Gebinde |
| `date` | ja | Tag der Abfüllung |
| `product` | ja | wie bei den Ernten |
| `variety` | nein | Sorte; fehlt sie, trägt das Mitglied sie beim Bestätigen ein |
| `unitCount` | ja | Anzahl Gläser oder Gebinde, ganze Zahl größer 0 |
| `unitSizeG` | ja | Inhalt eines Gebindes in Gramm, ganze Zahl |
| `bestBefore` | nein | MHD; nicht bei Wachs |
| `lossKg` | nein | Schwund beim Abfüllen |
| `remark` | nein | z. B. „gerührt“ |
| `category` | nein | `ORGANIC` oder `CONVENTIONAL`; weglassen, wenn unbekannt |
| `withdrawn` | nein | wie bei den Ernten |

Antwort wie bei den Ernten.

## Zuordnung aus dem Datenmodell der Imkereiverwaltung

### Bienenstände: `Bienenstand` → `kind: "APIARY"`

- `name` → `name`, `strasse` → `street`.
- `ort` → `postalCode` und `city`: Beginnt `ort` mit fünf Ziffern und einem Leerzeichen („79199 Kirchzarten“), die Ziffern als `postalCode`, der Rest als `city`, sonst alles als `city`.
- `breitengrad`, `laengengrad` → `latitude`, `longitude` (nur wenn beide gesetzt).
- `standtyp === "WANDER"` → `isMigratory: true`.
- `archiviert` → `archived`.
- `notizen` nicht senden (oft Privates), Fotos nicht.

### Lager: `Lagerort` → `kind: "STORAGE"`

- `name` → `name`. Keine Adresse (gibt es dort nicht), das Mitglied ergänzt sie in APIBIO. `notizen` nicht senden.

### Ernten: `ErzeugnisBuchung` mit `grund = "Ernte"` und `menge > 0`

- `erzeugnistyp.name` → `product` über eine feste Tabelle, Groß- und Kleinschreibung egal: „Honig“ → `HONEY`, „Wachs“ → `WAX`, „Pollen“ → `POLLEN`, „Propolis“ → `PROPOLIS`, „Perga“ oder „Bienenbrot“ → `BEE_BREAD`. Andere Erzeugnistypen und Einheiten außer „kg“ werden nicht gesendet; die Seite „An APIBIO senden“ sagt, welche übersprungen wurden und warum.
- `datum` → `date` (Berliner Kalendertag), `menge` → `quantityKg`, `sorte.name` → `variety`.
- `kategorie` der Buchung (neu, siehe unten) → `category`: `BIO` → `ORGANIC`, `KONVENTIONELL` → `CONVENTIONAL`, leer → Feld weglassen.
- Gelöschte Ernte-Buchungen, die schon gesendet waren → `{ sourceId, withdrawn: true }`. Dafür muss die Imkereiverwaltung sich merken, was sie gesendet hat (siehe unten).

### Abfüllungen: `ErzeugnisBuchung` mit `grund = "Abfüllen"`, `gebindeId` gesetzt und `menge > 0`

Ein Abfüllen erzeugt dort mehrere Buchungen: einen Abgang aus der losen Menge oder dem Eimer (negativ) und je Gebinde einen Zugang (positiv, mit `gebindeId` und `anzahl`), dazu eventuell „Schwund“ und „Rest aus Abfüllen“ (`actions.ts`, um Zeile 4500).

- Je positiver Gebinde-Buchung eine Abfüllung, `kategorie` → `category` wie bei den Ernten: `anzahl` → `unitCount`, `gebinde.inhalt` (in der Einheit des Erzeugnistyps, bei kg mal 1000) → `unitSizeG`, `sorte.name` → `variety`, `datum` → `date`, `zustand` („GERUEHRT“) als `remark` „gerührt“.
- Die Schwund-Buchung desselben Abfüllvorgangs (gleicher Tag, gleiche Sorte) als `lossKg` an die erste Abfüllung dieses Vorgangs hängen, nicht doppelt.
- Ein MHD hat die Imkereiverwaltung nach meinem Stand nicht; dann `bestBefore` weglassen.

## Was in der Imkereiverwaltung zu bauen ist

1. **Einstellungen → APIBIO** (nur Hauptzugang, nicht für Testzugänge, im Demo-Modus gesperrt wie andere Verbindungen nach außen):
   - Adresse der APIBIO Verwaltung, Schlüssel (Eingabefeld, nach dem Speichern nur „gespeichert, endet auf …“ zeigen), Schalter „automatisch senden“, Knopf „Verbindung prüfen“ (`GET /status`, zeigt Name und Bio-Status).
   - Schlüssel verschlüsselt speichern wie das Mail-Passwort (`lib/geheim.ts`, `verschluesseln`). Nie zurück in den Browser geben.
2. **Merken, was gesendet wurde**, ein eigenes Modell, z. B. `ApibioUebertragung`: Art (`stand`, `lager`, `ernte`, `abfuellung`), `quelleId`, Prüfwert des zuletzt gesendeten Inhalts, letztes Ergebnis (`result`), Fehlertext, `gesendetAm`. Darüber erkennt die App „neu“, „geändert“, „gelöscht“ und schickt nur das. Ergebnis `locked` heißt: diese Zeile nicht mehr senden, bis sich der Inhalt ändert, und dann den Hinweis zeigen, dass die Änderung in APIBIO gemacht werden muss.
3. **Seite „An APIBIO senden“** (z. B. unter Lager oder Einstellungen): Vorschau (so viele Stände, Lager, Ernten, Abfüllungen neu oder geändert, so viele übersprungen mit Grund), Knopf „Jetzt senden“, danach die Ergebnisse je Zeile mit den Texten von APIBIO. Hinweis: „Ernten und Abfüllungen bestätigst du danach in der APIBIO Verwaltung.“
4. **Senden selbst** in einer Server-Funktion (nicht im Browser, der Schlüssel bleibt auf dem Server): erst Stände und Lager, dann Ernten, dann Abfüllungen, in Paketen bis 200 Zeilen, Zeitlimit je Anfrage 30 s, `fetch` mit `redirect: "manual"`.
5. **Automatisch senden** (wenn eingeschaltet): einmal am Tag über `instrumentation.ts` (Regeln dort beachten) und kurz nach dem Speichern einer Ernte oder Abfüllung, ohne das Speichern aufzuhalten. Bei 5xx, 429 oder ohne Netz später erneut (steigende Wartezeit), bei 401/403 aufhören und den Hinweis auf der Seite zeigen.
6. **Bio-Status je Volk und Kategorie je Buchung (ergänzt 13.11.2026, Idee von Pat angenommen):**
   - Neues Feld am `Volk`, z. B. `bioStatus` mit Enum `VolkBioStatus { BIO, UMSTELLUNG, KONVENTIONELL }`, leer erlaubt (unbekannt). Warum am Volk: Die Umstellung läuft je Volk (Wachstausch, Zukauf), nicht je Ernte. Einstellbar in der Bearbeitung des Volks, in der Völkerliste sichtbar (kleine Marke).
   - Neues Feld an `ErzeugnisBuchung`: `kategorie` mit Enum `BIO` / `KONVENTIONELL`, leer erlaubt. Eine feste Kopie zum Zeitpunkt der Buchung, nicht bei jedem Lesen aus dem Volk berechnet: Ändert sich später der Status des Volks (Umstellung fertig), bleibt die alte Ernte, was sie war.
   - Vorbelegung bei einer Ernte: aus den beteiligten Völkern (`volkId` der Buchung, sonst das Volk des Stockkarten-Eintrags). Alle `BIO` → `BIO`. Ein Volk `UMSTELLUNG` oder `KONVENTIONELL` dabei → `KONVENTIONELL` (Ware aus der Umstellung gilt nicht als Bio). Kein Volk oder Status unbekannt → leer. Im Formular sichtbar und von Hand änderbar.
   - Abfüllen und Umfüllen (Eimer, lose Menge) übernehmen die Kategorie der Quelle. Gemischte Quellen → `KONVENTIONELL`, mit Hinweis.
   - Altdaten bleiben leer. Bisher steht die Kategorie nur frei im Kommentarfeld, daraus wird nichts geraten; APIBIO setzt dann nach dem Bio-Status des Mitglieds vor, das Mitglied prüft beim Bestätigen.
   - Auch ohne APIBIO nützlich: Lager und Verkäufe lassen sich nach Bio und konventionell trennen (Bio-Kontrolle). Das ist aber nicht Teil dieser Schnittstelle.
7. **Datenschutz:** Nur die Felder oben gehen raus. Keine Völker, Königinnen, Behandlungen, Preise, Käufer, Notizen, Fotos als Daten. Ausnahme (ergänzt 14.11.2026): Stockkarten für die Kontrolle. Sie zeigen Völker, Durchsichten, Fütterungen, Behandlungen und Notizen ab `inspection.since` und gehen nur auf ausdrücklichen Knopfdruck raus, mit Hinweis auf der Seite. In der Anleitung der Imkereiverwaltung erklären, was gesendet wird.
8. **Doku** nach den Regeln dieses Projekts: Änderungsprotokoll, Anleitung, Migration.

## Testen

- Die Zuordnung als reine Funktionen bauen (Buchungen → Zeilen der Schnittstelle) und ohne Datenbank testen.
- Gegen die APIBIO Verwaltung testen, sobald deren Seite steht: dort lokal `node scripts/start-local.mjs demo` (Port 3001), als `mitglied@demo.test` einen Schlüssel erstellen, in der Imkereiverwaltung `http://localhost:3001` eintragen. Bis dahin reicht ein Test gegen die Beispiele in diesem Dokument.
- Vorbelegung der Kategorie als reine Funktion testen (alle Völker Bio, eines in Umstellung, kein Volk, gemischte Quellen beim Abfüllen).
- Prüfen: zweimal senden legt nichts doppelt an; Ernte löschen → `withdrawn`; bestätigte Ernte ändern → `locked` mit Hinweis; falscher Schlüssel → 401-Hinweis; APIBIO aus → Warteschlange, später gesendet.

## Offen, später

- Nachweise (Zertifikate, Rechnungen, Lieferscheine) als Unterlagen zur Kontrolle (APIBIO B6). Bewusst nicht in Version 1.
- Zahlen für die Jahresmeldung (Völker zum Jahreswechsel, Bestand) als Vorschlag.
