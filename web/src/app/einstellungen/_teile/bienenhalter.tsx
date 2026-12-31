import { prisma } from "@/lib/prisma";
import { betriebSpeichern } from "@/lib/actions";
import { Button, Card, Input, Label, Select } from "@/components/ui";
import { BUNDESLAENDER } from "@/lib/bundeslaender";
import { TelefonFeld } from "@/components/telefon-feld";
import { MENUE_NAME_STANDARD } from "@/lib/menue-name";
import { aktuellesKonto } from "@/lib/konto";
import { istDemo } from "@/lib/demo";
import { impressumLuecken } from "@/lib/impressum";
import { entwicklerSeiten } from "@/lib/hauptzugang";
import { PasswortAendernFormular } from "@/components/passwort-aendern-formular";
import { KontoEmailKarte } from "@/components/konto-email-karte";
import { kontoEmailStand } from "@/lib/konto-email";
import { helferMailBereit } from "@/lib/helfer-mail";

// Halteranschrift und Betriebsdaten. Stehen bewusst in der Datenbank und nicht
// im Quelltext: sie gehören in den Kopf jedes Behandlungsnachweises (§ 2
// THAMNV) und sollen ohne Deployment änderbar sein.
// Steht auf /einstellungen/bienenhalter und am PC auch gleich auf /einstellungen.
export async function BienenhalterInhalt({ kopf }: { kopf?: React.ReactNode }) {
  const betrieb = await prisma.betrieb.findUnique({ where: { id: "standard" } });
  // Helfer sehen diese Seite nicht (proxy.ts), sie ändern ihr Passwort unter
  // Einstellungen -> Passwort. In der Demo gibt es kein Passwort.
  const konto = await aktuellesKonto();
  const impressumWahl = konto?.art === "admin" && !istDemo();
  const luecken = betrieb?.impressumZeigen ? impressumLuecken(betrieb) : [];
  const passwortKarte = konto && konto.art !== "nutzer" && !istDemo();

  return (
    <div className="flex flex-col gap-6">
      <div>
        {kopf}
        <h1 className="text-2xl font-semibold tracking-tight">Bienenhalter</h1>
        <p className="text-sm text-muted">
          Angaben zum Imkereibetrieb. Sie erscheinen im Kopf des Behandlungsnachweises.
        </p>
      </div>

      <Card>
        <p className="mb-4 text-sm text-muted">
          Name und Anschrift gehören ins Bestandsbuch. Ohne sie ist der Nachweis unvollständig.
        </p>

        <form action={betriebSpeichern} className="flex flex-col gap-4">
          <div>
            <Label htmlFor="halterName">Name des Bienenhalters</Label>
            <Input
              id="halterName"
              name="halterName"
              defaultValue={betrieb?.halterName ?? ""}
              placeholder="Vor- und Nachname"
              required
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="strasse">Straße und Hausnummer</Label>
              <Input
                id="strasse"
                name="strasse"
                defaultValue={betrieb?.strasse ?? ""}
                placeholder="z.B. Musterweg 3"
              />
            </div>
            <div>
              <Label htmlFor="plzOrt">PLZ und Ort</Label>
              <Input
                id="plzOrt"
                name="plzOrt"
                defaultValue={betrieb?.plzOrt ?? ""}
                placeholder="z.B. 12345 Musterstadt"
              />
            </div>
          </div>

          <div className="sm:w-1/2 sm:pr-1.5">
            <Label htmlFor="bundesland">Bundesland</Label>
            <Select id="bundesland" name="bundesland" defaultValue={betrieb?.bundesland ?? ""}>
              <option value="">– nicht angegeben –</option>
              {BUNDESLAENDER.map((land) => (
                <option key={land.kuerzel} value={land.kuerzel}>
                  {land.name}
                </option>
              ))}
            </Select>
            <p className="mt-1 text-xs text-muted">
              Die Velutina-Karte mit den LUBW-Meldungen gibt es nur für Baden-Württemberg.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="telefon">Telefon (optional)</Label>
              <TelefonFeld id="telefon" name="telefon" defaultValue={betrieb?.telefon ?? ""} />
            </div>
            <div>
              <Label htmlFor="email">E-Mail (optional)</Label>
              <Input id="email" name="email" type="email" defaultValue={betrieb?.email ?? ""} />
            </div>
          </div>

          <div>
            <Label htmlFor="registriernummer">Registriernummer (optional)</Label>
            <Input
              id="registriernummer"
              name="registriernummer"
              defaultValue={betrieb?.registriernummer ?? ""}
              placeholder="z.B. Betriebsnummer beim Veterinäramt"
            />
          </div>

          <div>
            <Label htmlFor="menueName">Name im Menü (optional)</Label>
            <Input
              id="menueName"
              name="menueName"
              defaultValue={betrieb?.menueName ?? ""}
              placeholder={MENUE_NAME_STANDARD}
            />
            <p className="mt-1 text-xs text-muted">
              Steht oben im Menü neben dem Logo. Leer lassen für „{MENUE_NAME_STANDARD}“.
            </p>
          </div>

          {impressumWahl && (
            <div>
              <input type="hidden" name="impressumWahl" value="1" />
              <label className="flex cursor-pointer items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  name="impressumZeigen"
                  defaultChecked={betrieb?.impressumZeigen ?? false}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]"
                />
                <span>
                  <span className="font-medium">Impressum auf der Anmeldeseite zeigen</span>
                  <span className="mt-0.5 block text-xs text-muted">
                    Name, Anschrift, E-Mail und Telefon von oben sind dann für jeden sichtbar, der die Adresse der App
                    aufruft. Ohne Telefon bleibt die Zeile weg.
                  </span>
                </span>
              </label>
              {luecken.length > 0 && (
                <p className="mt-2 rounded-md border border-gefahr-rand bg-gefahr-flaeche px-3 py-2 text-sm text-gefahr">
                  Das Impressum ist noch nicht sichtbar. Es fehlt: {luecken.join(", ")}.
                </p>
              )}
            </div>
          )}

          <div>
            <Button type="submit">Speichern</Button>
          </div>
        </form>
      </Card>

      {passwortKarte && (
        <Card>
          <h2 className="text-lg font-semibold tracking-tight">Passwort ändern</h2>
          <p className="mb-4 text-sm text-muted">
            Angemeldet als {konto.name}. Nach dem Ändern bist du auf deinen anderen Geräten abgemeldet.
            {konto.art === "admin" && entwicklerSeiten() &&
              " Das Passwort aus Coolify (ANMELDUNG_PASSWORT) gilt danach nicht mehr."}
          </p>
          <PasswortAendernFormular benutzername={konto.name} />
        </Card>
      )}

      {passwortKarte && konto.art === "admin" && (
        <Card>
          <h2 className="text-lg font-semibold tracking-tight">E-Mail für dein Konto</h2>
          <p className="mb-4 text-sm text-muted">
            Dorthin geht der Link, wenn du dein Passwort vergessen hast. Eine neue Adresse gilt erst, wenn du den Code aus
            der Mail eingibst. Die bisherige bekommt dann einen Hinweis.
          </p>
          <KontoEmailKarte
            stand={await kontoEmailStand()}
            mailBereit={await helferMailBereit()}
            vorschlag={betrieb?.email ?? ""}
            benutzername={konto.name}
          />
        </Card>
      )}
    </div>
  );
}
