-- AlterTable
ALTER TABLE "CompteBancaire" ADD COLUMN     "actif" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "MouvementBancaire" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "rapprocheLe" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Relance" ADD COLUMN     "fournisseur" TEXT,
ADD COLUMN     "idExterne" TEXT;

-- CreateIndex
CREATE INDEX "Relance_etablissementId_createdAt_idx" ON "Relance"("etablissementId", "createdAt");

