-- Stockkarte als PDF: eine neue Tabelle, bestehende Daten bleiben unberührt.
CREATE TABLE "StockkarteDatei" (
    "id" TEXT NOT NULL,
    "volkId" TEXT,
    "bienenstandId" TEXT,
    "jahr" INTEGER,
    "bezeichnung" TEXT NOT NULL,
    "dateiname" TEXT NOT NULL,
    "originalDateiname" TEXT NOT NULL,
    "groesse" INTEGER NOT NULL,
    "anzahlVoelker" INTEGER NOT NULL DEFAULT 1,
    "anzahlEintraege" INTEGER NOT NULL DEFAULT 0,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockkarteDatei_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "StockkarteDatei_volkId_idx" ON "StockkarteDatei"("volkId");

CREATE INDEX "StockkarteDatei_bienenstandId_idx" ON "StockkarteDatei"("bienenstandId");

ALTER TABLE "StockkarteDatei" ADD CONSTRAINT "StockkarteDatei_volkId_fkey" FOREIGN KEY ("volkId") REFERENCES "Volk"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "StockkarteDatei" ADD CONSTRAINT "StockkarteDatei_bienenstandId_fkey" FOREIGN KEY ("bienenstandId") REFERENCES "Bienenstand"("id") ON DELETE SET NULL ON UPDATE CASCADE;
