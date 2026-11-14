// Lädt TypeScript-Module der App für die Tests (node --test). jiti übersetzt
// beim Laden und bildet "@/" wie die App auf src/ ab. `ersatz` tauscht Module
// aus, die eine Datenbank oder Next.js brauchen, z.B.
// { "@/lib/prisma": "tests/mocks/prisma.ts" }; der geprüfte Code bleibt
// unverändert. Gleiches Vorgehen wie in der APIBIO Verwaltung.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function lader(ersatz = {}) {
  const alias = Object.fromEntries(Object.entries(ersatz).map(([name, ziel]) => [name, path.join(WEB, ziel)]));
  const jiti = createJiti(import.meta.url, { fsCache: false, jsx: { runtime: "automatic" }, alias: { ...alias, "@": path.join(WEB, "src") } });
  return (datei) => jiti.import(path.join(WEB, datei));
}

export async function laden(datei, ersatz = {}) {
  return lader(ersatz)(datei);
}
