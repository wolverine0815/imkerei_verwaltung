import Link from "next/link";
import { LoginFormular } from "@/components/login-formular";
import { helferMailBereit } from "@/lib/helfer-mail";
import { oeffentlichesImpressum } from "@/lib/impressum";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ weiter?: string }>;
}) {
  const { weiter } = await searchParams;
  // Den Link gibt es nur, wenn Mails überhaupt rausgehen können.
  const passwortVergessen = await helferMailBereit().catch(() => false);
  const impressum = await oeffentlichesImpressum();

  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center gap-6 bg-background px-4">
      <LoginFormular weiter={weiter && weiter.startsWith("/") ? weiter : "/"} passwortVergessen={passwortVergessen} />
      {impressum && (
        <Link href="/impressum" className="py-1 text-sm text-muted hover:text-accent hover:underline">
          Impressum
        </Link>
      )}
    </div>
  );
}
