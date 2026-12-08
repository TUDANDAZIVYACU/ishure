import "server-only";
import { prisma } from "@/lib/prisma";
import { journaliser } from "@/lib/audit";
import { ErreurMetier } from "@/lib/erreurs";
import { lireReleve, memeReference } from "@/lib/releve";

type U = { id: string; etablissementId: string };

async function compte(u: U, compteId: string) {
  const c = await prisma.compteBancaire.findFirst({ where: { id: compteId, etablissementId: u.etablissementId } });
  if (!c) throw new ErreurMetier("Compte introuvable");
  return c;
}

export async function importerReleve(u: U, compteId: string, texte: string) {
  await compte(u, compteId);
  const { lignes, erreurs } = lireReleve(texte);
  if (!lignes.length) throw new ErreurMetier(erreurs[0] ?? "Aucune ligne lisible");
  let importees = 0;
  let doublons = 0;
  await prisma.$transaction(async (tx) => {
    for (const l of lignes) {
      const existe = await tx.mouvementBancaire.findFirst({ where: { compteId, date: l.date, montant: l.montant, libelle: l.libelle, reference: l.reference } });
      if (existe) { doublons++; continue; }
      await tx.mouvementBancaire.create({ data: { compteId, ...l } });
      importees++;
    }
    await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: "IMPORT", entite: "CompteBancaire", entiteId: compteId, apres: { importees, doublons, erreurs: erreurs.length } });
  });
  const auto = await rapprocherAutomatiquement(u, compteId);
  return { importees, doublons, erreurs, rapproches: auto };
}

// Candidats pour un mouvement : paiements BANQUE valides, non rapprochés, même montant, ±7 jours.
export async function candidats(etablissementId: string, m: { date: Date; montant: number }) {
  return prisma.paiement.findMany({
    where: {
      etablissementId, mode: "BANQUE", statut: "VALIDE", montant: m.montant, rapprochement: null,
      date: { gte: new Date(m.date.getTime() - 7 * 86_400_000), lte: new Date(m.date.getTime() + 8 * 86_400_000) },
    },
    include: { recu: true, inscription: { include: { eleve: true } } },
    orderBy: { date: "asc" },
  });
}

// Rapproche automatiquement quand le choix est sans ambiguïté. Deux passes :
// 1) même référence (une seule correspondance) ; 2) un seul paiement du même montant dans la fenêtre de dates.
export async function rapprocherAutomatiquement(u: U, compteId: string) {
  let n = 0;
  for (const passe of ["reference", "montant"] as const) {
    const mouvements = await prisma.mouvementBancaire.findMany({ where: { compteId, paiementId: null, montant: { gt: 0 } }, orderBy: { date: "asc" } });
    const pris = new Set<string>();
    for (const m of mouvements) {
      const c = (await candidats(u.etablissementId, m)).filter((p) => !pris.has(p.id));
      const parRef = c.filter((p) => memeReference(p.reference, m));
      const choix = passe === "reference" ? (parRef.length === 1 ? parRef[0] : null) : c.length === 1 ? c[0] : null;
      if (!choix) continue;
      pris.add(choix.id);
      await lier(u, m.id, choix.id, "AUTO");
      n++;
    }
  }
  return n;
}

export async function lier(u: U, mouvementId: string, paiementId: string, origine: "AUTO" | "MANUEL" = "MANUEL") {
  return prisma.$transaction(async (tx) => {
    const m = await tx.mouvementBancaire.findFirst({ where: { id: mouvementId, compte: { etablissementId: u.etablissementId } } });
    const p = await tx.paiement.findFirst({ where: { id: paiementId, etablissementId: u.etablissementId }, include: { rapprochement: true } });
    if (!m || !p) throw new ErreurMetier("Mouvement ou paiement introuvable");
    if (m.paiementId) throw new ErreurMetier("Ce mouvement est déjà rapproché");
    if (p.rapprochement) throw new ErreurMetier("Ce paiement est déjà rapproché");
    if (p.statut !== "VALIDE") throw new ErreurMetier("Ce paiement est annulé");
    if (p.montant !== m.montant) throw new ErreurMetier("Les montants ne correspondent pas");
    await tx.mouvementBancaire.update({ where: { id: m.id }, data: { paiementId: p.id, rapprocheLe: new Date() } });
    await tx.paiement.update({ where: { id: p.id }, data: { compteBancaireId: m.compteId } });
    await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: `RAPPROCHEMENT_${origine}`, entite: "MouvementBancaire", entiteId: m.id, apres: { paiementId: p.id, montant: m.montant } });
  });
}

export async function delier(u: U, mouvementId: string) {
  return prisma.$transaction(async (tx) => {
    const m = await tx.mouvementBancaire.findFirst({ where: { id: mouvementId, compte: { etablissementId: u.etablissementId } } });
    if (!m?.paiementId) throw new ErreurMetier("Ce mouvement n'est pas rapproché");
    await tx.mouvementBancaire.update({ where: { id: m.id }, data: { paiementId: null, rapprocheLe: null } });
    await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: "ANNULATION_RAPPROCHEMENT", entite: "MouvementBancaire", entiteId: m.id, avant: { paiementId: m.paiementId } });
  });
}
