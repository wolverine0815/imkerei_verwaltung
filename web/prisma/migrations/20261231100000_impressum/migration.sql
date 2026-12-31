-- Impressum auf der Anmeldeseite, nur auf Wunsch (Einstellungen -> Bienenhalter).
ALTER TABLE "Betrieb" ADD COLUMN "impressumZeigen" BOOLEAN NOT NULL DEFAULT false;
