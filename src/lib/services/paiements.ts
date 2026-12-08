import "server-only";
import type { ModePaiement, Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { journaliser } from "@/lib/audit";
import { ErreurMetier } from "@/lib/erreurs";
import { formaterNumeroRecu, imputerAutomatiquement, verifierImputationManuelle } from "@/lib/finance";
import { situationInscription } from "@/lib/services/frais";

type Tx = Prisma.TransactionClient;

// Journée comptable (fuseau du Burundi, UTC+2).
export function journeeComptable(d = new Date()): Date {
  const local = new Date(d.getTime() + 2 * 3600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
}

// Verrou de la journée de caisse : partagé par les paiements, exclusif pour la clôture.
// Une clôture attend donc la fin des encaissements en cours, et inversement.
export async function verrouJournee(tx: Tx, etablissementId: string, jour: Date, exclusif: boolean) {
  const cle = `caisse:${etablissementId}:${jour.toISOString().slice(0, 10)}`;
  if (exclusif) await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${cle}))`;
  else await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock_shared(hashtext(${cle}))`;
}

async function verifierCaisseOuverte(tx: Tx, etablissementId: string) {
  await verrouJournee(tx, etablissementId, journeeComptable(), false);
  const cloture = await tx.clotureCaisse.findUnique({
    where: { etablissementId_date: { etablissementId, date: journeeComptable() } },
  });
  if (cloture) throw new ErreurMetier("La caisse du jour est clôturée : aucune écriture possible aujourd'hui");
}

async function prochainNumeroRecu(tx: Tx, etablissementId: string, code: string) {
  const annee = journeeComptable().getUTCFullYear();
  // L'upsert verrouille la ligne du compteur jusqu'à la fin de la transaction : pas de doublon.
  const c = await tx.compteurRecu.upsert({
    where: { etablissementId_annee: { etablissementId, annee } },
    create: { etablissementId, annee, dernier: 1 },
    update: { dernier: { increment: 1 } },
  });
  return formaterNumeroRecu(code, annee, c.dernier);
}

export type SaisiePaiement = {
  inscriptionId: string;
  montant: number;
  mode: ModePaiement;
  reference?: string;
  payeur?: string;
  note?: string;
  repartition?: { echeanceId: string; montant: number }[]; // absente = imputation automatique
};

export async function enregistrerPaiement(
  utilisateur: { id: string; etablissementId: string; etablissement: { code: string } },
  s: SaisiePaiement,
) {
  if ((s.mode === "LUMICASH" || s.mode === "ECOCASH" || s.mode === "BANQUE") && !s.reference) {
    throw new ErreurMetier("La référence de la transaction est obligatoire pour ce mode de paiement");
  }

  return prisma.$transaction(async (tx) => {
    const inscription = await tx.inscription.findUnique({
      where: { id: s.inscriptionId },
      include: { eleve: true, annee: true },
    });
    if (!inscription || inscription.eleve.etablissementId !== utilisateur.etablissementId) {
      throw new ErreurMetier("Inscription introuvable");
    }
    if (inscription.annee.cloturee) throw new ErreurMetier("Cette année scolaire est clôturée");
    await verifierCaisseOuverte(tx, utilisateur.etablissementId);
    // Sérialise les paiements d'un même élève : les restes dus lus ci-dessous restent exacts.
    await tx.$queryRaw`SELECT id FROM "Inscription" WHERE id = ${s.inscriptionId} FOR UPDATE`;

    if (s.reference) {
      const doublon = await tx.paiement.findFirst({
        where: { etablissementId: utilisateur.etablissementId, mode: s.mode, reference: s.reference, statut: "VALIDE" },
      });
      if (doublon) throw new ErreurMetier("Cette référence de transaction a déjà été enregistrée");
    }

    const situation = await situationInscription(s.inscriptionId, tx);
    const ouvertes = situation.lignes.filter((l) => !l.periodeCloturee);
    let resultat;
    try {
      resultat = s.repartition
        ? verifierImputationManuelle(s.montant, s.repartition, ouvertes)
        : imputerAutomatiquement(s.montant, ouvertes);
    } catch (e) {
      throw new ErreurMetier((e as Error).message);
    }

    const numero = await prochainNumeroRecu(tx, utilisateur.etablissementId, utilisateur.etablissement.code);
    const paiement = await tx.paiement.create({
      data: {
        etablissementId: utilisateur.etablissementId,
        inscriptionId: s.inscriptionId,
        montant: s.montant,
        mode: s.mode,
        reference: s.reference,
        payeur: s.payeur,
        note: s.note,
        caissierId: utilisateur.id,
        imputations: { create: resultat.imputations },
        recu: { create: { etablissementId: utilisateur.etablissementId, numero } },
      },
      include: { recu: true },
    });

    await journaliser(tx, {
      etablissementId: utilisateur.etablissementId,
      utilisateurId: utilisateur.id,
      action: "CREATION",
      entite: "Paiement",
      entiteId: paiement.id,
      apres: { numero, montant: s.montant, mode: s.mode, imputations: resultat.imputations, avance: resultat.avance },
    });
    return paiement;
  });
}

// Annulation : le paiement d'origine reste, une écriture inverse (montant négatif) est créée et tracée.
export async function annulerPaiement(
  utilisateur: { id: string; etablissementId: string },
  paiementId: string,
  motif: string,
) {
  if (motif.trim().length < 5) throw new ErreurMetier("Indiquez le motif de l'annulation (5 caractères minimum)");

  return prisma.$transaction(async (tx) => {
    const p = await tx.paiement.findUnique({ where: { id: paiementId }, include: { imputations: true } });
    if (!p || p.etablissementId !== utilisateur.etablissementId) throw new ErreurMetier("Paiement introuvable");
    if (p.statut !== "VALIDE") throw new ErreurMetier("Ce paiement est déjà annulé ou est une contrepassation");
    await tx.$queryRaw`SELECT id FROM "Inscription" WHERE id = ${p.inscriptionId} FOR UPDATE`;
    await verifierCaisseOuverte(tx, utilisateur.etablissementId);

    // Verrou optimiste : échoue si une autre annulation est passée entre-temps.
    const maj = await tx.paiement.updateMany({
      where: { id: p.id, statut: "VALIDE" },
      data: { statut: "ANNULE", motifAnnulation: motif },
    });
    if (maj.count !== 1) throw new ErreurMetier("Ce paiement vient d'être annulé");

    const inverse = await tx.paiement.create({
      data: {
        etablissementId: p.etablissementId,
        inscriptionId: p.inscriptionId,
        montant: -p.montant,
        mode: p.mode,
        reference: p.reference,
        payeur: p.payeur,
        statut: "CONTREPASSATION",
        caissierId: utilisateur.id,
        annulationDeId: p.id,
        motifAnnulation: motif,
        imputations: { create: p.imputations.map((i) => ({ echeanceId: i.echeanceId, montant: -i.montant })) },
      },
    });

    await journaliser(tx, {
      etablissementId: p.etablissementId,
      utilisateurId: utilisateur.id,
      action: "ANNULATION",
      entite: "Paiement",
      entiteId: p.id,
      avant: { statut: "VALIDE", montant: p.montant },
      apres: { statut: "ANNULE", contrepassation: inverse.id },
      motif,
    });
    return inverse;
  });
}
