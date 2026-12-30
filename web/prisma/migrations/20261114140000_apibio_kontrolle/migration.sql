-- APIBIO: Stand der laufenden Kontrolle für das Senden von Stockkarten. Nur neue Spalten.
-- AlterTable
ALTER TABLE "ApibioEinstellung" ADD COLUMN     "kontrolleBedarf" TEXT,
ADD COLUMN     "kontrolleJahr" INTEGER,
ADD COLUMN     "kontrolleNimmtAn" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "kontrolleSeit" TEXT,
ADD COLUMN     "kontrolleStockkarten" INTEGER;

