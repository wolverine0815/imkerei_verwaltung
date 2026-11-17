// Kalender-Feed im iCalendar-Format (lib/kalender.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { laden } from "./load.mjs";

const kalender = await laden("src/lib/kalender.ts");

const jetzt = new Date(Date.UTC(2026, 10, 17, 8, 0, 0));
const angelegt = new Date(Date.UTC(2026, 10, 1, 9, 0, 0));

function massnahme(id, volkName, bienenstandName, weiteres = {}) {
  return { id, text: "Varroa kontrollieren", faelligAm: new Date(2026, 10, 20), createdAt: angelegt, volkName, bienenstandName, bienenstandOrt: "Dachtel", ...weiteres };
}

function ereignisse(ics) {
  return ics.split("BEGIN:VEVENT").slice(1);
}

// Gefaltete Zeilen wieder zusammensetzen.
function entfalten(ics) {
  return ics.replace(/\r\n /g, "");
}

test("Titel aus dem Muster", () => {
  const werte = { massnahme: "Füttern", volk: "Volk 3", stand: "Garten" };
  assert.equal(kalender.titelBauen(null, werte), "Füttern – Volk 3");
  assert.equal(kalender.titelBauen("{stand}: {massnahme}", werte), "Garten: Füttern");
  assert.equal(kalender.titelBauen("   ", werte), "Füttern – Volk 3");
});

test("Rahmen des Kalenders und Zeilenenden", () => {
  const ics = kalender.kalenderErzeugen([], {}, jetzt);
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  assert.equal(ereignisse(ics).length, 0);
  assert.doesNotMatch(ics.replace(/\r\n/g, ""), /\n/);
});

test("Einzelner Termin: ganztägig, Erinnerung, Farbe", () => {
  const ics = kalender.kalenderErzeugen([massnahme("m1", "Volk 3", "Garten")], { erinnerung: "TAG_07", farbe: "ROT" }, jetzt);
  const [termin] = ereignisse(ics);
  assert.match(termin, /UID:massnahme-m1@imkereiverwaltung/);
  assert.match(termin, /DTSTAMP:20261117T080000Z/);
  assert.match(termin, /DTSTART;VALUE=DATE:20261120/);
  assert.match(termin, /DTEND;VALUE=DATE:20261121/);
  assert.match(termin, /SUMMARY:Varroa kontrollieren – Volk 3/);
  assert.match(termin, /LOCATION:Garten\\, Dachtel/);
  assert.match(termin, /TRIGGER:PT7H/);
  assert.match(ics, /X-APPLE-CALENDAR-COLOR:#DC143C/);
});

test("Ohne Erinnerung kein Alarm, unbekannte Einstellung nimmt den Standard", () => {
  assert.doesNotMatch(kalender.kalenderErzeugen([massnahme("m1", "V", "S")], { erinnerung: "KEINE" }, jetzt), /VALARM/);
  assert.match(kalender.kalenderErzeugen([massnahme("m1", "V", "S")], { erinnerung: "QUATSCH" }, jetzt), /TRIGGER:-PT14H/);
});

test("Sammelmaßnahme wird ein Termin mit allen Völkern", () => {
  const liste = [
    massnahme("m3", "Volk 10", "Garten"),
    massnahme("m2", "Volk 2", "Garten"),
    massnahme("m4", "Volk 1", "Wald"),
  ];
  const ics = entfalten(kalender.kalenderErzeugen(liste, {}, jetzt));
  const termine = ereignisse(ics);
  assert.equal(termine.length, 1);
  assert.match(termine[0], /UID:massnahmen-m2@imkereiverwaltung/);
  assert.match(termine[0], /SUMMARY:Varroa kontrollieren – 3 Völker/);
  assert.match(termine[0], /DESCRIPTION:Garten: Volk 2\\, Volk 10\\nWald: Volk 1/);
  assert.match(termine[0], /LOCATION:Garten\\, Wald/);
});

test("Lange Zeilen werden nach 75 Byte gefaltet, ohne Umlaute zu zerschneiden", () => {
  const lang = massnahme("m1", "Völkchen", "Stand", { text: "Ä".repeat(60) });
  const ics = kalender.kalenderErzeugen([lang], {}, jetzt);
  for (const zeile of ics.split("\r\n")) assert.ok(Buffer.byteLength(zeile, "utf8") <= 75, zeile);
  assert.ok(!ics.includes("�"));
  assert.match(entfalten(ics), new RegExp(`SUMMARY:${"Ä".repeat(60)} – Völkchen`));
});

test("Sonderzeichen werden maskiert", () => {
  const ics = entfalten(kalender.kalenderErzeugen([massnahme("m1", "A;B", "S", { text: "Zeile 1\nZeile 2, mit \\" })], {}, jetzt));
  assert.match(ics, /SUMMARY:Zeile 1\\nZeile 2\\, mit \\\\ – A\\;B/);
});
