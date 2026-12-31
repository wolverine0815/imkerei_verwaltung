import type { MetadataRoute } from "next";
import { istDemo } from "@/lib/demo";

// Suchmaschinen: Eine eigene Installation ist privat und gehört in keinen
// Suchindex. Dafür sorgt der Kopf "X-Robots-Tag: noindex" (proxy.ts). Lesen
// dürfen müssen sie die Seiten trotzdem: Ein "disallow" hielte sie nur vom
// Lesen ab, sie sähen das noindex nie und könnten die bloße Adresse weiter
// anzeigen. Zu sehen gibt es ohne Anmeldung nur die Anmeldeseite. In der öffentlichen Demo dürfen Startseite, Impressum und
// Datenschutz gefunden werden, die Spielwiesen dahinter nicht.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  if (!istDemo()) return { rules: { userAgent: "*", allow: "/" } };
  return { rules: { userAgent: "*", allow: ["/demo", "/impressum", "/datenschutz"], disallow: "/" } };
}
