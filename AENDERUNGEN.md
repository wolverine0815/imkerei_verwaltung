# Änderungen

Was sich von Version zu Version ändert, in einfachen Worten. Daraus entsteht
beim Freigeben einer Version die Änderungsliste auf GitHub, und die App zeigt
sie unter "Was ist neu?" an (siehe `.github/workflows/release.yml`).

So sieht ein Abschnitt aus:

- Überschrift `## 1.4.0`, danach die Punkte als Liste.
- Ist es ein Sicherheitsupdate, steht das in der Überschrift:
  `## 1.4.1 (Sicherheitsupdate)`. Die App zeigt es dann rot an und bietet
  kein "Überspringen" an.
- Bei einer neuen Hauptversion (`## 2.0.0`) steht hier, was vorher zu tun ist.

Neue Abschnitte kommen oben hin.

## Unveröffentlicht

- Installation ohne Docker auf einem Uberspace: Skripte für Einrichtung und Update, gebaut wird auf dem eigenen Rechner, Beschreibung in `installation/LIESMICH.md`.
- Neu unter Einstellungen: **Waagen**. Einmal eingeschaltet, zeigt die Stockkarte die Werte einer Wolf-Bienenstockwaage der letzten 14 Tage, dazu gibt es den Menüpunkt Waagen und je Stand die Grünlandtemperatursumme. Die Werte holt der Server selbst, stündlich, von November bis Februar einmal am Tag. Tage ohne Messung und Stände ohne Waage füllt ein Wetterdienst (Open-Meteo) auf, dafür braucht der Stand Koordinaten.
- Stockkarte als PDF: Auf der Seite eines Volkes lässt sich die Stockkarte einer Saison oder des ganzen Verlaufs als PDF erstellen, mit Steckbrief, Kennzahlen je Saison, kleinen Diagrammen und allen Einträgen in einer Tabelle. Auf der Seite eines Stands gibt es das für alle Völker in einer Datei. Ein neuer Export derselben Saison ersetzt den alten, die Dateien liegen auch unter Dokumente.
- Bio-Status je Volk (Bio, in Umstellung, konventionell) unter Bearbeiten, sichtbar in der Völkerliste. Lagerbuchungen merken sich, ob die Ware Bio oder konventionell ist: beim Einlagern wählbar, bei der Ernte an der Stockkarte aus dem Volk vorbelegt, beim Abfüllen von der Quelle übernommen.
- Neu unter Einstellungen: **APIBIO**. Mitglieder des Vereins APIBIO schicken Bienenstände, Lager, Ernten und Abfüllungen an die APIBIO Verwaltung, von Hand oder automatisch. Ernten und Abfüllungen kommen dort als Vorschlag an. Völker, Behandlungen, Preise, Käufer, Notizen und Fotos bleiben in der App.
- Stockkarten an die APIBIO-Kontrolle: Läuft bei APIBIO die Kontrolle, schickt die App auf Knopfdruck je Volk die Stockkarte als PDF dorthin, ab dem Tag, den APIBIO nennt. Nie automatisch, die Seite weist darauf hin, dass Stockkarten Völker und Behandlungen zeigen.
- Bienenstand: Ohne Velutina-Status nutzt die Karte am PC die ganze Breite und ist höher. Bisher blieb links ein leeres Feld.
- Etiketten im Lager: Ist beim Einlagern Bio oder konventionell angegeben, steht das jetzt von selbst auf dem Etikett. Ist die Angabe unvollständig, bleibt die Zeile weg.
- Bienenstand: Unter der kleinen Karte steht jetzt ein Link zur Karte mit allen Ständen. Bisher sah der Hinweis nur so aus.
- Impressum: Unter Einstellungen → Bienenhalter lässt sich ein Impressum einschalten. Es steht dann als Link auf der Anmeldeseite und zeigt Name, Anschrift, E-Mail und Telefon von dort. Von Haus aus ist es aus.
- Suchmaschinen: Jede Seite der App sagt jetzt ausdrücklich, dass sie nicht in Suchergebnisse gehört. Bisher durften Suchmaschinen die Seiten nur nicht lesen, die bloße Adresse konnte trotzdem auftauchen.

## 1.3.0 (Sicherheitsupdate)

- **Vor dem Update wichtig:** Nach dem Update fragt die App den Admin einmal nach dem E-Mail-Versand (mit Testmail) und nach einer eigenen Konto-E-Mail, die per Code bestätigt wird. Erst danach geht es weiter. Halte die Zugangsdaten deines Mailservers bereit. Ohne Mail hilft im Notfall weiter `scripts/hauptzugang-zuruecksetzen.mjs`.
- Sicherheitsupdate: Next.js 16.4.6 statt 16.3.8, dazu neuere Fassungen von Nodemailer und zwei Hilfspaketen. Next.js 16.3.8 hatte Lücken, über die sich die App ohne Anmeldung angreifen ließ.
- Kleinigkeiten: Der Knopf zum Auswählen einer Datei ist deutlicher zu erkennen, auch im dunklen Design. Beschriftungen der Knöpfe brechen am Handy sauberer um. Zugeklappte Saisons im Verlauf eines Volkes bleiben auf dem Gerät zu.
- Fütterung: Die Menge lässt sich in Litern oder Kilogramm eintragen, neu sind Zuckerwasser 0,7:1 und 2:1. Die Stockkarte zeigt dazu die Zuckermenge als Näherung, damit Fütterungen vergleichbar sind. Bei Zuckerwasser in Kilogramm gilt die Zuckermenge selbst. Der BeeInTouch-Import übernimmt Liter-Angaben jetzt in die Felder statt in die Notiz.
- Neu unter Einstellungen: **Import aus BeeInTouch**. Du lädst die Stockkarten als PDF hoch (eine je Volk), siehst vorab, was angelegt wird, und die App übernimmt Durchschauen, Fütterungen, Behandlungen, Honigernten, Varroakontrollen und auf Wunsch die Königin. Die Einträge lassen sich einem Helfer zuschreiben. Derselbe Import lässt sich gefahrlos wiederholen, nichts wird doppelt angelegt.
- Fotos verkleinert jetzt ein eigener kurzer Prozess statt der App selbst. Stürzt das Verkleinern einmal ab, läuft die App weiter.
- Passwort ändern und "Passwort vergessen" gibt es jetzt für alle Konten, auch für den Admin. Passwörter brauchen mindestens 8 Zeichen und dürfen keine Allerweltspasswörter sein. Nach dem Ändern werden alle anderen Geräte abgemeldet.
- Helfer bestätigen eine neue E-Mail-Adresse per Link. Die alte Adresse bekommt einen Hinweis.
- Lager: Ein Tipp auf einen Posten öffnet ein Fenster mit Auslagern, Abfüllen, Umlagern und Nachwiegen. Umlagern bringt Ware an einen anderen Lagerort, auch als Teilmenge.
- Lager: Am PC und Tablet gibt es neben der Liste eine Kachelansicht. Die Liste lässt sich auch nach Lagerort sortieren.
- Lager: Jeder Eimer hat eine eigene, lesbare Kennung wie FRÜ-2026-003. Ältere Eimer bekommen sie beim ersten Öffnen des Lagers.
- Etiketten mit QR-Code für Eimer und Hobbocks, in drei Größen. Erstellte Etiketten liegen unter Dokumente → Etiketten zum späteren Drucken. Der QR-Code öffnet den Posten im Lager.
- Danke an Patrick Dathe für das Next.js-Update, den BeeInTouch-Import, die Fütterung in Litern oder Kilogramm, die Kleinigkeiten an der Oberfläche und das Foto-Verkleinern.

## 1.2.1

- Die Anleitung beschreibt jetzt den Wabenbestand: Waben beim Anlegen eines Volkes, Nachtragen bei älteren Völkern, Waben geben und entnehmen in der Durchsicht. Mit neuen Bildern.

## 1.2.0

- Beim Anlegen eines Volkes werden die Waben im Brutraum erfasst, getrennt nach Brutwaben, Futterwaben, Leerwaben und Mittelwänden. Mindestens eine Wabe, höchstens so viele, wie in den Brutraum passen.
- Bei bestehenden Völkern weist die Volk-Seite darauf hin, die Waben nachzutragen. Unter Bearbeiten lässt sich der Ist-Stand jederzeit neu erfassen.
- In der Durchsicht lassen sich Waben jetzt auch entnehmen: +2 heißt gegeben, −2 entnommen. Die App zeigt, wie viele Waben danach in der Beute sind, und lässt nicht mehr entnehmen, als da sind.
- Die Stockkarte zeigt gegebene und entnommene Waben an.
- Das Update erweitert die Datenbank um den Wabenbestand. Vorhandene Daten bleiben erhalten, ältere Durchsichten zählen als gegebene Waben. Vorher wird wie immer eine Sicherung angelegt.

## 1.1.1

- Der Hell-/Dunkel-Schalter zeigt beim ersten Öffnen den richtigen Zustand. Bisher stand er auf Hell, obwohl die Seite dem dunklen Handy folgte, und brauchte zwei Klicks.
- Suchmaschinen nehmen eine eigene Installation nicht mehr in ihren Index auf (`robots.txt`).
- Neuer Schalter `DEMO_MODUS` für eine öffentliche Demo-Instanz mit Fantasiedaten. Nur für eine eigene Instanz mit eigener Datenbank gedacht, nie bei echten Daten. Beschreibung in `web/.env.example`.

## 1.1.0

- Neue Seite Lager → Verkäufe: alles Verkaufte auf einen Blick, mit Erlös, Käufer, Suche und Jahresfilter.
- Beim Auslagern mit Grund "Verkauf" lassen sich Erlös und Käufer eintragen. Ohne Erlös schätzt die App nach der Preisliste.
- Verkaufte Völker, Ableger und Königinnen erscheinen ebenfalls in der Verkaufsliste. Schon verkaufte Völker und Königinnen werden beim Update nachgetragen.
- Unter dem Warenwert steht, was im laufenden Jahr verkauft wurde (kg, Gebinde, Euro).
- Sammelmaßnahmen lassen sich als Ganzes bearbeiten. Auf der Seite eines Volks gibt es dafür einen Stift.
- Die Volkskachel zeigt Stärke und Futter aus der letzten Durchsicht, mit Datum. Werte älter als drei Wochen sind grau hinterlegt.
- Das Update erweitert die Datenbank um die Verkäufe. Vorhandene Daten bleiben erhalten, vorher wird wie immer eine Sicherung angelegt.

## 1.0.1

- Testzugänge und Styleguide sind Werkzeuge für die Entwicklung. Sie erscheinen bei selbst installierten Instanzen nicht mehr in den Einstellungen.
- Nach `sudo imkerei-update --zurueck` zeigt die App jetzt "Von Hand zurückgegangen" statt "Update hat nicht geklappt". Das gilt für Server, die ab dieser Version installiert werden.

## 1.0.0

- Erste öffentliche Version.
- Bienenstände, Völker und Stockkarten mit Fotos, Bewertung und Verlauf.
- Königinnen, Zucht und Belegstellen.
- Behandlungen mit Nachweis, Maßnahmen, Kalender.
- Lager für Material und Honig.
- Helfer-Zugänge mit Lese- oder Schreibrecht.
- Speichern ohne Netz am Stand.
- Installation per Skript, Updates per Knopf.
