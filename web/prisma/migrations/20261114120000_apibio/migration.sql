-- APIBIO-Schnittstelle: Bio-Status je Volk, Kategorie je Lagerbuchung, Verbindung und
-- Übertragungsprotokoll. Neue Felder sind leer erlaubt, bestehende Daten bleiben unberührt.
-- CreateEnum
CREATE TYPE "VolkBioStatus" AS ENUM ('BIO', 'UMSTELLUNG', 'KONVENTIONELL');

-- CreateEnum
CREATE TYPE "ErzeugnisKategorie" AS ENUM ('BIO', 'KONVENTIONELL');

-- AlterTable
ALTER TABLE "Volk" ADD COLUMN     "bioStatus" "VolkBioStatus";

-- AlterTable
ALTER TABLE "ErzeugnisBuchung" ADD COLUMN     "kategorie" "ErzeugnisKategorie";

-- CreateTable
CREATE TABLE "ApibioEinstellung" (
    "id" TEXT NOT NULL DEFAULT 'standard',
    "adresse" TEXT NOT NULL,
    "schluesselVerschluesselt" TEXT NOT NULL,
    "schluesselEnde" TEXT NOT NULL,
    "automatisch" BOOLEAN NOT NULL DEFAULT false,
    "geprueftAm" TIMESTAMP(3),
    "kontoName" TEXT,
    "bioStatus" TEXT,
    "bioSeit" TEXT,
    "offeneVorschlaege" INTEGER,
    "letzterLauf" TIMESTAMP(3),
    "letzterFehler" TEXT,
    "gesperrt" BOOLEAN NOT NULL DEFAULT false,
    "naechsterVersuch" TIMESTAMP(3),
    "fehlversuche" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApibioEinstellung_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApibioUebertragung" (
    "id" TEXT NOT NULL,
    "art" TEXT NOT NULL,
    "quelleId" TEXT NOT NULL,
    "pruefwert" TEXT NOT NULL,
    "ergebnis" TEXT NOT NULL,
    "fehler" TEXT,
    "gesendetAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApibioUebertragung_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ApibioUebertragung_art_quelleId_key" ON "ApibioUebertragung"("art", "quelleId");

