import Link from "next/link";

// Rahmen des Impressums einer eigenen Installation: ohne Anmeldung schlicht in
// der Mitte mit dem Weg zurück zur Anmeldung, sonst mitten in der App.
export function ImpressumRahmen({ angemeldet, children }: { angemeldet: boolean; children: React.ReactNode }) {
  const inhalt = (
    <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 shadow-md [&_a]:text-accent [&_a]:underline [&_h2]:mt-2 [&_h2]:text-lg [&_h2]:font-semibold">
      {children}
    </div>
  );
  if (angemeldet) return <div className="mx-auto max-w-3xl">{inhalt}</div>;
  return (
    <div className="flex min-h-screen w-full flex-col items-center bg-background px-4 py-10">
      <div className="w-full max-w-xl">
        {inhalt}
        <p className="mt-6 text-center text-sm">
          <Link href="/login" className="text-muted hover:text-accent hover:underline">
            Zur Anmeldung
          </Link>
        </p>
      </div>
    </div>
  );
}
