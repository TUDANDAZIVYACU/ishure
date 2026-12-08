import "server-only";
import { prisma } from "@/lib/prisma";
import { situationInscription } from "@/lib/services/frais";
import type { DonneesRecu } from "@/lib/services/recu-pdf";

export async function chargerRecu(recuId: string, etablissementId: string) {
  return prisma.recu.findFirst({
    where: { id: recuId, etablissementId },
    include: {
      etablissement: true,
      paiement: {
        include: {
          caissier: true,
          imputations: { include: { echeance: true } },
          inscription: { include: { eleve: true, classe: true, annee: true } },
        },
      },
    },
  });
}

export async function donneesRecu(recu: NonNullable<Awaited<ReturnType<typeof chargerRecu>>>, duplicata: boolean): Promise<DonneesRecu> {
  const p = recu.paiement;
  const s = await situationInscription(p.inscriptionId);
  const impute = p.imputations.reduce((t, i) => t + i.montant, 0);
  return {
    etablissement: recu.etablissement,
    numero: recu.numero,
    date: p.date,
    eleve: p.inscription.eleve,
    classe: p.inscription.classe.nom,
    annee: p.inscription.annee.libelle,
    payeur: p.payeur,
    mode: p.mode,
    reference: p.reference,
    montant: p.montant,
    lignes: p.imputations.map((i) => ({ libelle: i.echeance.libelle, montant: i.montant })),
    avance: p.montant - impute,
    resteAPayer: Math.max(s.soldeNet, 0),
    caissier: p.caissier.nom,
    duplicata,
    annule: p.statut === "ANNULE",
  };
}
