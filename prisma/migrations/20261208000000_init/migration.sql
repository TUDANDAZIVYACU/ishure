-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'COMPTABLE', 'SECRETAIRE', 'PARENT');

-- CreateEnum
CREATE TYPE "StatutEleve" AS ENUM ('ACTIF', 'SORTI');

-- CreateEnum
CREATE TYPE "Sexe" AS ENUM ('M', 'F');

-- CreateEnum
CREATE TYPE "ModePaiement" AS ENUM ('ESPECES', 'BANQUE', 'LUMICASH', 'ECOCASH');

-- CreateEnum
CREATE TYPE "StatutPaiement" AS ENUM ('VALIDE', 'ANNULE', 'CONTREPASSATION');

-- CreateEnum
CREATE TYPE "TypeReduction" AS ENUM ('FRATRIE', 'BOURSE', 'AUTRE');

-- CreateEnum
CREATE TYPE "StatutValidation" AS ENUM ('EN_ATTENTE', 'VALIDEE', 'REFUSEE');

-- CreateEnum
CREATE TYPE "CanalRelance" AS ENUM ('SMS', 'WHATSAPP', 'EMAIL');

-- CreateEnum
CREATE TYPE "StatutRelance" AS ENUM ('EN_ATTENTE', 'ENVOYEE', 'ECHEC');

-- CreateTable
CREATE TABLE "Etablissement" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "adresse" TEXT,
    "telephone" TEXT,
    "email" TEXT,
    "logoUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Etablissement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Utilisateur" (
    "id" TEXT NOT NULL,
    "clerkUserId" TEXT NOT NULL,
    "etablissementId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Utilisateur_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnneeScolaire" (
    "id" TEXT NOT NULL,
    "etablissementId" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "dateDebut" DATE NOT NULL,
    "dateFin" DATE NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "cloturee" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnneeScolaire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Periode" (
    "id" TEXT NOT NULL,
    "anneeId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "libelle" TEXT NOT NULL,
    "dateDebut" DATE NOT NULL,
    "dateFin" DATE NOT NULL,
    "cloturee" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Periode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cycle" (
    "id" TEXT NOT NULL,
    "etablissementId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Cycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Section" (
    "id" TEXT NOT NULL,
    "etablissementId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,

    CONSTRAINT "Section_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Classe" (
    "id" TEXT NOT NULL,
    "anneeId" TEXT NOT NULL,
    "cycleId" TEXT,
    "sectionId" TEXT,
    "nom" TEXT NOT NULL,
    "niveau" INTEGER,
    "capacite" INTEGER,

    CONSTRAINT "Classe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Eleve" (
    "id" TEXT NOT NULL,
    "etablissementId" TEXT NOT NULL,
    "matricule" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "prenom" TEXT NOT NULL,
    "sexe" "Sexe",
    "dateNaissance" DATE,
    "statut" "StatutEleve" NOT NULL DEFAULT 'ACTIF',
    "dateSortie" DATE,
    "motifSortie" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Eleve_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tuteur" (
    "id" TEXT NOT NULL,
    "etablissementId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "telephone" TEXT,
    "whatsapp" TEXT,
    "email" TEXT,
    "adresse" TEXT,
    "utilisateurId" TEXT,

    CONSTRAINT "Tuteur_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EleveTuteur" (
    "eleveId" TEXT NOT NULL,
    "tuteurId" TEXT NOT NULL,
    "lien" TEXT NOT NULL,
    "principal" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "EleveTuteur_pkey" PRIMARY KEY ("eleveId","tuteurId")
);

-- CreateTable
CREATE TABLE "Inscription" (
    "id" TEXT NOT NULL,
    "eleveId" TEXT NOT NULL,
    "anneeId" TEXT NOT NULL,
    "classeId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Inscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TypeFrais" (
    "id" TEXT NOT NULL,
    "etablissementId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "obligatoire" BOOLEAN NOT NULL DEFAULT true,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "actif" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "TypeFrais_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bareme" (
    "id" TEXT NOT NULL,
    "classeId" TEXT NOT NULL,
    "typeFraisId" TEXT NOT NULL,
    "periodeId" TEXT,
    "montant" INTEGER NOT NULL,
    "dateLimite" DATE,

    CONSTRAINT "Bareme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Echeance" (
    "id" TEXT NOT NULL,
    "inscriptionId" TEXT NOT NULL,
    "typeFraisId" TEXT NOT NULL,
    "periodeId" TEXT,
    "libelle" TEXT NOT NULL,
    "montantDu" INTEGER NOT NULL,
    "montantRemise" INTEGER NOT NULL DEFAULT 0,
    "dateLimite" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Echeance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reduction" (
    "id" TEXT NOT NULL,
    "inscriptionId" TEXT NOT NULL,
    "typeFraisId" TEXT,
    "type" "TypeReduction" NOT NULL,
    "pourcentage" INTEGER,
    "montant" INTEGER,
    "motif" TEXT,
    "statut" "StatutValidation" NOT NULL DEFAULT 'EN_ATTENTE',
    "demandeParId" TEXT NOT NULL,
    "valideParId" TEXT,
    "valideLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Reduction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Paiement" (
    "id" TEXT NOT NULL,
    "etablissementId" TEXT NOT NULL,
    "inscriptionId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "montant" INTEGER NOT NULL,
    "mode" "ModePaiement" NOT NULL,
    "reference" TEXT,
    "payeur" TEXT,
    "note" TEXT,
    "statut" "StatutPaiement" NOT NULL DEFAULT 'VALIDE',
    "caissierId" TEXT NOT NULL,
    "annulationDeId" TEXT,
    "motifAnnulation" TEXT,
    "clotureId" TEXT,
    "compteBancaireId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Paiement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Imputation" (
    "id" TEXT NOT NULL,
    "paiementId" TEXT NOT NULL,
    "echeanceId" TEXT NOT NULL,
    "montant" INTEGER NOT NULL,

    CONSTRAINT "Imputation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Recu" (
    "id" TEXT NOT NULL,
    "etablissementId" TEXT NOT NULL,
    "paiementId" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "emisLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nbImpressions" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Recu_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompteurRecu" (
    "etablissementId" TEXT NOT NULL,
    "annee" INTEGER NOT NULL,
    "dernier" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CompteurRecu_pkey" PRIMARY KEY ("etablissementId","annee")
);

-- CreateTable
CREATE TABLE "ClotureCaisse" (
    "id" TEXT NOT NULL,
    "etablissementId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "totalEspeces" INTEGER NOT NULL,
    "totalBanque" INTEGER NOT NULL,
    "totalLumicash" INTEGER NOT NULL,
    "totalEcocash" INTEGER NOT NULL,
    "especesComptees" INTEGER,
    "ecart" INTEGER,
    "commentaire" TEXT,
    "clotureParId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClotureCaisse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompteBancaire" (
    "id" TEXT NOT NULL,
    "etablissementId" TEXT NOT NULL,
    "banque" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "libelle" TEXT,

    CONSTRAINT "CompteBancaire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MouvementBancaire" (
    "id" TEXT NOT NULL,
    "compteId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "libelle" TEXT NOT NULL,
    "montant" INTEGER NOT NULL,
    "reference" TEXT,
    "paiementId" TEXT,

    CONSTRAINT "MouvementBancaire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModeleRelance" (
    "id" TEXT NOT NULL,
    "etablissementId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "canal" "CanalRelance" NOT NULL,
    "contenu" TEXT NOT NULL,

    CONSTRAINT "ModeleRelance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Relance" (
    "id" TEXT NOT NULL,
    "etablissementId" TEXT NOT NULL,
    "inscriptionId" TEXT NOT NULL,
    "modeleId" TEXT,
    "canal" "CanalRelance" NOT NULL,
    "destinataire" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "soldeAuMoment" INTEGER NOT NULL,
    "statut" "StatutRelance" NOT NULL DEFAULT 'EN_ATTENTE',
    "erreur" TEXT,
    "envoyeParId" TEXT NOT NULL,
    "envoyeLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Relance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalAudit" (
    "id" TEXT NOT NULL,
    "etablissementId" TEXT NOT NULL,
    "utilisateurId" TEXT,
    "action" TEXT NOT NULL,
    "entite" TEXT NOT NULL,
    "entiteId" TEXT NOT NULL,
    "avant" JSONB,
    "apres" JSONB,
    "motif" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JournalAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Etablissement_code_key" ON "Etablissement"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Utilisateur_clerkUserId_key" ON "Utilisateur"("clerkUserId");

-- CreateIndex
CREATE INDEX "Utilisateur_etablissementId_idx" ON "Utilisateur"("etablissementId");

-- CreateIndex
CREATE UNIQUE INDEX "AnneeScolaire_etablissementId_libelle_key" ON "AnneeScolaire"("etablissementId", "libelle");

-- CreateIndex
CREATE UNIQUE INDEX "Periode_anneeId_numero_key" ON "Periode"("anneeId", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "Cycle_etablissementId_nom_key" ON "Cycle"("etablissementId", "nom");

-- CreateIndex
CREATE UNIQUE INDEX "Section_etablissementId_nom_key" ON "Section"("etablissementId", "nom");

-- CreateIndex
CREATE UNIQUE INDEX "Classe_anneeId_nom_key" ON "Classe"("anneeId", "nom");

-- CreateIndex
CREATE INDEX "Eleve_etablissementId_nom_prenom_idx" ON "Eleve"("etablissementId", "nom", "prenom");

-- CreateIndex
CREATE UNIQUE INDEX "Eleve_etablissementId_matricule_key" ON "Eleve"("etablissementId", "matricule");

-- CreateIndex
CREATE UNIQUE INDEX "Tuteur_utilisateurId_key" ON "Tuteur"("utilisateurId");

-- CreateIndex
CREATE INDEX "Tuteur_etablissementId_telephone_idx" ON "Tuteur"("etablissementId", "telephone");

-- CreateIndex
CREATE INDEX "Inscription_classeId_idx" ON "Inscription"("classeId");

-- CreateIndex
CREATE UNIQUE INDEX "Inscription_eleveId_anneeId_key" ON "Inscription"("eleveId", "anneeId");

-- CreateIndex
CREATE UNIQUE INDEX "TypeFrais_etablissementId_code_key" ON "TypeFrais"("etablissementId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Bareme_classeId_typeFraisId_periodeId_key" ON "Bareme"("classeId", "typeFraisId", "periodeId");

-- CreateIndex
CREATE INDEX "Echeance_inscriptionId_idx" ON "Echeance"("inscriptionId");

-- CreateIndex
CREATE INDEX "Echeance_dateLimite_idx" ON "Echeance"("dateLimite");

-- CreateIndex
CREATE UNIQUE INDEX "Paiement_annulationDeId_key" ON "Paiement"("annulationDeId");

-- CreateIndex
CREATE INDEX "Paiement_etablissementId_date_idx" ON "Paiement"("etablissementId", "date");

-- CreateIndex
CREATE INDEX "Paiement_inscriptionId_idx" ON "Paiement"("inscriptionId");

-- CreateIndex
CREATE INDEX "Paiement_clotureId_idx" ON "Paiement"("clotureId");

-- CreateIndex
CREATE INDEX "Imputation_echeanceId_idx" ON "Imputation"("echeanceId");

-- CreateIndex
CREATE INDEX "Imputation_paiementId_idx" ON "Imputation"("paiementId");

-- CreateIndex
CREATE UNIQUE INDEX "Recu_paiementId_key" ON "Recu"("paiementId");

-- CreateIndex
CREATE UNIQUE INDEX "Recu_etablissementId_numero_key" ON "Recu"("etablissementId", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "ClotureCaisse_etablissementId_date_key" ON "ClotureCaisse"("etablissementId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "MouvementBancaire_paiementId_key" ON "MouvementBancaire"("paiementId");

-- CreateIndex
CREATE INDEX "MouvementBancaire_compteId_date_idx" ON "MouvementBancaire"("compteId", "date");

-- CreateIndex
CREATE INDEX "Relance_inscriptionId_idx" ON "Relance"("inscriptionId");

-- CreateIndex
CREATE INDEX "JournalAudit_etablissementId_entite_entiteId_idx" ON "JournalAudit"("etablissementId", "entite", "entiteId");

-- CreateIndex
CREATE INDEX "JournalAudit_etablissementId_createdAt_idx" ON "JournalAudit"("etablissementId", "createdAt");

-- AddForeignKey
ALTER TABLE "Utilisateur" ADD CONSTRAINT "Utilisateur_etablissementId_fkey" FOREIGN KEY ("etablissementId") REFERENCES "Etablissement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnneeScolaire" ADD CONSTRAINT "AnneeScolaire_etablissementId_fkey" FOREIGN KEY ("etablissementId") REFERENCES "Etablissement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Periode" ADD CONSTRAINT "Periode_anneeId_fkey" FOREIGN KEY ("anneeId") REFERENCES "AnneeScolaire"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cycle" ADD CONSTRAINT "Cycle_etablissementId_fkey" FOREIGN KEY ("etablissementId") REFERENCES "Etablissement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Section" ADD CONSTRAINT "Section_etablissementId_fkey" FOREIGN KEY ("etablissementId") REFERENCES "Etablissement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Classe" ADD CONSTRAINT "Classe_anneeId_fkey" FOREIGN KEY ("anneeId") REFERENCES "AnneeScolaire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Classe" ADD CONSTRAINT "Classe_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "Cycle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Classe" ADD CONSTRAINT "Classe_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Eleve" ADD CONSTRAINT "Eleve_etablissementId_fkey" FOREIGN KEY ("etablissementId") REFERENCES "Etablissement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tuteur" ADD CONSTRAINT "Tuteur_etablissementId_fkey" FOREIGN KEY ("etablissementId") REFERENCES "Etablissement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tuteur" ADD CONSTRAINT "Tuteur_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EleveTuteur" ADD CONSTRAINT "EleveTuteur_eleveId_fkey" FOREIGN KEY ("eleveId") REFERENCES "Eleve"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EleveTuteur" ADD CONSTRAINT "EleveTuteur_tuteurId_fkey" FOREIGN KEY ("tuteurId") REFERENCES "Tuteur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inscription" ADD CONSTRAINT "Inscription_eleveId_fkey" FOREIGN KEY ("eleveId") REFERENCES "Eleve"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inscription" ADD CONSTRAINT "Inscription_anneeId_fkey" FOREIGN KEY ("anneeId") REFERENCES "AnneeScolaire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inscription" ADD CONSTRAINT "Inscription_classeId_fkey" FOREIGN KEY ("classeId") REFERENCES "Classe"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TypeFrais" ADD CONSTRAINT "TypeFrais_etablissementId_fkey" FOREIGN KEY ("etablissementId") REFERENCES "Etablissement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bareme" ADD CONSTRAINT "Bareme_classeId_fkey" FOREIGN KEY ("classeId") REFERENCES "Classe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bareme" ADD CONSTRAINT "Bareme_typeFraisId_fkey" FOREIGN KEY ("typeFraisId") REFERENCES "TypeFrais"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bareme" ADD CONSTRAINT "Bareme_periodeId_fkey" FOREIGN KEY ("periodeId") REFERENCES "Periode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Echeance" ADD CONSTRAINT "Echeance_inscriptionId_fkey" FOREIGN KEY ("inscriptionId") REFERENCES "Inscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Echeance" ADD CONSTRAINT "Echeance_typeFraisId_fkey" FOREIGN KEY ("typeFraisId") REFERENCES "TypeFrais"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Echeance" ADD CONSTRAINT "Echeance_periodeId_fkey" FOREIGN KEY ("periodeId") REFERENCES "Periode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reduction" ADD CONSTRAINT "Reduction_inscriptionId_fkey" FOREIGN KEY ("inscriptionId") REFERENCES "Inscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reduction" ADD CONSTRAINT "Reduction_typeFraisId_fkey" FOREIGN KEY ("typeFraisId") REFERENCES "TypeFrais"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reduction" ADD CONSTRAINT "Reduction_demandeParId_fkey" FOREIGN KEY ("demandeParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reduction" ADD CONSTRAINT "Reduction_valideParId_fkey" FOREIGN KEY ("valideParId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Paiement" ADD CONSTRAINT "Paiement_etablissementId_fkey" FOREIGN KEY ("etablissementId") REFERENCES "Etablissement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Paiement" ADD CONSTRAINT "Paiement_inscriptionId_fkey" FOREIGN KEY ("inscriptionId") REFERENCES "Inscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Paiement" ADD CONSTRAINT "Paiement_caissierId_fkey" FOREIGN KEY ("caissierId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Paiement" ADD CONSTRAINT "Paiement_annulationDeId_fkey" FOREIGN KEY ("annulationDeId") REFERENCES "Paiement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Paiement" ADD CONSTRAINT "Paiement_clotureId_fkey" FOREIGN KEY ("clotureId") REFERENCES "ClotureCaisse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Paiement" ADD CONSTRAINT "Paiement_compteBancaireId_fkey" FOREIGN KEY ("compteBancaireId") REFERENCES "CompteBancaire"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Imputation" ADD CONSTRAINT "Imputation_paiementId_fkey" FOREIGN KEY ("paiementId") REFERENCES "Paiement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Imputation" ADD CONSTRAINT "Imputation_echeanceId_fkey" FOREIGN KEY ("echeanceId") REFERENCES "Echeance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recu" ADD CONSTRAINT "Recu_etablissementId_fkey" FOREIGN KEY ("etablissementId") REFERENCES "Etablissement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recu" ADD CONSTRAINT "Recu_paiementId_fkey" FOREIGN KEY ("paiementId") REFERENCES "Paiement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompteurRecu" ADD CONSTRAINT "CompteurRecu_etablissementId_fkey" FOREIGN KEY ("etablissementId") REFERENCES "Etablissement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClotureCaisse" ADD CONSTRAINT "ClotureCaisse_etablissementId_fkey" FOREIGN KEY ("etablissementId") REFERENCES "Etablissement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClotureCaisse" ADD CONSTRAINT "ClotureCaisse_clotureParId_fkey" FOREIGN KEY ("clotureParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompteBancaire" ADD CONSTRAINT "CompteBancaire_etablissementId_fkey" FOREIGN KEY ("etablissementId") REFERENCES "Etablissement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MouvementBancaire" ADD CONSTRAINT "MouvementBancaire_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "CompteBancaire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MouvementBancaire" ADD CONSTRAINT "MouvementBancaire_paiementId_fkey" FOREIGN KEY ("paiementId") REFERENCES "Paiement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModeleRelance" ADD CONSTRAINT "ModeleRelance_etablissementId_fkey" FOREIGN KEY ("etablissementId") REFERENCES "Etablissement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Relance" ADD CONSTRAINT "Relance_etablissementId_fkey" FOREIGN KEY ("etablissementId") REFERENCES "Etablissement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Relance" ADD CONSTRAINT "Relance_inscriptionId_fkey" FOREIGN KEY ("inscriptionId") REFERENCES "Inscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Relance" ADD CONSTRAINT "Relance_modeleId_fkey" FOREIGN KEY ("modeleId") REFERENCES "ModeleRelance"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Relance" ADD CONSTRAINT "Relance_envoyeParId_fkey" FOREIGN KEY ("envoyeParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalAudit" ADD CONSTRAINT "JournalAudit_etablissementId_fkey" FOREIGN KEY ("etablissementId") REFERENCES "Etablissement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalAudit" ADD CONSTRAINT "JournalAudit_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

