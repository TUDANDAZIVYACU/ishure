import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { calculerRemises, resteDu } from "@/lib/finance";

type Tx = Prisma.TransactionClient;

// Crée les lignes de frais manquantes d'une inscription à partir du barème de sa classe.
// Les lignes existantes ne sont jamais modifiées (des paiements peuvent y être imputés).
// Les frais optionnels (transport, cantine...) ne sont générés que si `optionnels` les inclut.
export async function genererEcheances(tx: Tx, inscriptionId: string, optionnels: string[] = []) {
  const inscription = await tx.inscription.findUniqueOrThrow({
    where: { id: inscriptionId },
    include: { echeances: true },
  });
  const baremes = await tx.bareme.findMany({
    where: { classeId: inscription.classeId, typeFrais: { actif: true } },
    include: { typeFrais: true, periode: true },
  });

  const cle = (t: string, p: string | null) => `${t}|${p ?? ""}`;
  const existantes = new Set(inscription.echeances.map((e) => cle(e.typeFraisId, e.periodeId)));

  const nouvelles = baremes
    .filter((b) => b.typeFrais.obligatoire || optionnels.includes(b.typeFraisId))
    .filter((b) => !existantes.has(cle(b.typeFraisId, b.periodeId)))
    .map((b) => ({
      inscriptionId,
      typeFraisId: b.typeFraisId,
      periodeId: b.periodeId,
      libelle: b.periode ? `${b.typeFrais.libelle} – ${b.periode.libelle}` : b.typeFrais.libelle,
      montantDu: b.montant,
      dateLimite: b.dateLimite ?? b.periode?.dateDebut ?? null,
    }));

  if (nouvelles.length) await tx.echeance.createMany({ data: nouvelles });
  await recalculerRemises(tx, inscriptionId);
  return nouvelles.length;
}

// Recalcule la remise de chaque ligne à partir des réductions validées.
export async function recalculerRemises(tx: Tx, inscriptionId: string) {
  // Requêtes séquentielles : une transaction n'utilise qu'une connexion.
  const echeances = await tx.echeance.findMany({ where: { inscriptionId }, include: { typeFrais: true } });
  const reductions = await tx.reduction.findMany({ where: { inscriptionId, statut: "VALIDEE" } });
  const remises = calculerRemises(
    echeances.map((e) => ({
      id: e.id,
      typeFraisId: e.typeFraisId,
      obligatoire: e.typeFrais.obligatoire,
      montantDu: e.montantDu,
      ordre: e.typeFrais.ordre,
      dateLimite: e.dateLimite,
    })),
    reductions,
  );
  for (const e of echeances) {
    if (remises.get(e.id) !== e.montantRemise) {
      await tx.echeance.update({ where: { id: e.id }, data: { montantRemise: remises.get(e.id)! } });
    }
  }
}

// Situation financière complète d'une inscription : lignes, totaux, avance disponible.
export async function situationInscription(inscriptionId: string, client: Tx | typeof prisma = prisma) {
  // Séquentiel : `client` peut être une transaction (une seule connexion).
  const echeances = await client.echeance.findMany({
    where: { inscriptionId },
    include: { typeFrais: true, periode: true, imputations: { select: { montant: true } } },
    orderBy: [{ dateLimite: "asc" }, { typeFrais: { ordre: "asc" } }],
  });
  const sommes = await client.paiement.aggregate({ where: { inscriptionId }, _sum: { montant: true } });
  const imputees = await client.imputation.aggregate({ where: { paiement: { inscriptionId } }, _sum: { montant: true } });

  const lignes = echeances.map((e) => {
    const paye = e.imputations.reduce((s, i) => s + i.montant, 0);
    return {
      id: e.id,
      libelle: e.libelle,
      typeFraisId: e.typeFraisId,
      typeFrais: e.typeFrais.libelle,
      periodeCloturee: e.periode?.cloturee ?? false,
      montantDu: e.montantDu,
      montantRemise: e.montantRemise,
      paye,
      reste: resteDu({ montantDu: e.montantDu, montantRemise: e.montantRemise, paye }),
      ordre: e.typeFrais.ordre,
      dateLimite: e.dateLimite,
    };
  });

  const totalDu = lignes.reduce((s, l) => s + l.montantDu - l.montantRemise, 0);
  const totalPaye = lignes.reduce((s, l) => s + l.paye, 0);
  const totalReste = lignes.reduce((s, l) => s + l.reste, 0);
  const avance = (sommes._sum.montant ?? 0) - (imputees._sum.montant ?? 0);
  return { lignes, totalDu, totalPaye, totalReste, avance, soldeNet: totalReste - avance };
}
