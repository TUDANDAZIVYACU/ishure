import "server-only";
import type { ModePaiement } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { journaliser } from "@/lib/audit";
import { ErreurMetier } from "@/lib/erreurs";
import { journeeComptable, verrouJournee } from "@/lib/services/paiements";
import { bornes } from "@/lib/services/rapports";

export const MODES: ModePaiement[] = ["ESPECES", "BANQUE", "LUMICASH", "ECOCASH"];

// Journal de caisse d'une journée (AAAA-MM-JJ, heure de Bujumbura).
export async function journalCaisse(etablissementId: string, jour: string) {
  const { debut, fin } = bornes(jour, jour);
  const [paiements, cloture] = await Promise.all([
    prisma.paiement.findMany({
      where: { etablissementId, date: { gte: debut, lt: fin } },
      orderBy: { date: "asc" },
      include: { recu: true, caissier: true, inscription: { include: { eleve: true, classe: true } } },
    }),
    prisma.clotureCaisse.findUnique({
      where: { etablissementId_date: { etablissementId, date: new Date(`${jour}T00:00:00Z`) } },
      include: { cloturePar: true },
    }),
  ]);
  const totaux = Object.fromEntries(MODES.map((m) => [m, 0])) as Record<ModePaiement, number>;
  for (const p of paiements) totaux[p.mode] += p.montant;
  const total = MODES.reduce((s, m) => s + totaux[m], 0);
  return { paiements, cloture, totaux, total };
}

export async function cloturerCaisse(
  u: { id: string; etablissementId: string },
  jour: string,
  especesComptees: number | null,
  commentaire: string | undefined,
) {
  const date = new Date(`${jour}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) throw new ErreurMetier("Date invalide");
  if (date > journeeComptable()) throw new ErreurMetier("Impossible de clôturer une journée future");
  const { debut, fin } = bornes(jour, jour);

  return prisma.$transaction(async (tx) => {
    await verrouJournee(tx, u.etablissementId, date, true);
    if (await tx.clotureCaisse.findUnique({ where: { etablissementId_date: { etablissementId: u.etablissementId, date } } })) {
      throw new ErreurMetier("Cette journée est déjà clôturée");
    }
    // Crée la clôture d'abord : à partir de là, aucun nouveau paiement n'est accepté ce jour-là.
    const cloture = await tx.clotureCaisse.create({
      data: { etablissementId: u.etablissementId, date, totalEspeces: 0, totalBanque: 0, totalLumicash: 0, totalEcocash: 0, clotureParId: u.id, commentaire },
    });
    const parMode = await tx.paiement.groupBy({ by: ["mode"], where: { etablissementId: u.etablissementId, date: { gte: debut, lt: fin } }, _sum: { montant: true } });
    const t = (m: ModePaiement) => parMode.find((x) => x.mode === m)?._sum.montant ?? 0;
    const ecart = especesComptees == null ? null : especesComptees - t("ESPECES");
    const maj = await tx.clotureCaisse.update({
      where: { id: cloture.id },
      data: { totalEspeces: t("ESPECES"), totalBanque: t("BANQUE"), totalLumicash: t("LUMICASH"), totalEcocash: t("ECOCASH"), especesComptees, ecart },
    });
    await tx.paiement.updateMany({ where: { etablissementId: u.etablissementId, date: { gte: debut, lt: fin }, clotureId: null }, data: { clotureId: cloture.id } });
    await journaliser(tx, {
      etablissementId: u.etablissementId, utilisateurId: u.id, action: "CLOTURE", entite: "ClotureCaisse", entiteId: cloture.id,
      apres: { jour, especes: maj.totalEspeces, banque: maj.totalBanque, lumicash: maj.totalLumicash, ecocash: maj.totalEcocash, especesComptees, ecart },
      motif: commentaire,
    });
    return maj;
  });
}

export async function tableauCaisse(etablissementId: string, jour: string): Promise<import("@/lib/tableau").Tableau> {
  const { LIBELLES_MODES } = await import("@/lib/format");
  const j = await journalCaisse(etablissementId, jour);
  const libelleJour = new Date(`${jour}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC", dateStyle: "full" });
  return {
    titre: "Journal de caisse",
    sousTitre: `${libelleJour}${j.cloture ? ` · clôturé par ${j.cloture.cloturePar.nom}` : " · non clôturé"} · ${MODES.map((m) => `${LIBELLES_MODES[m]} ${new Intl.NumberFormat("fr-FR").format(j.totaux[m])}`).join(" · ")}`,
    colonnes: [
      { cle: "heure", libelle: "Heure" },
      { cle: "recu", libelle: "Reçu" },
      { cle: "eleve", libelle: "Élève" },
      { cle: "classe", libelle: "Classe" },
      { cle: "mode", libelle: "Mode" },
      { cle: "reference", libelle: "Référence" },
      { cle: "caissier", libelle: "Caissier" },
      { cle: "montant", libelle: "Montant", type: "fbu" },
    ],
    lignes: j.paiements.map((p) => ({
      heure: p.date.toLocaleTimeString("fr-FR", { timeZone: "Africa/Bujumbura", timeStyle: "short" }),
      recu: p.recu?.numero ?? (p.statut === "CONTREPASSATION" ? "Annulation" : null),
      eleve: `${p.inscription.eleve.nom} ${p.inscription.eleve.prenom}`,
      classe: p.inscription.classe.nom,
      mode: LIBELLES_MODES[p.mode],
      reference: p.reference,
      caissier: p.caissier.nom,
      montant: p.montant,
    })),
    totaux: { heure: "Total net", montant: j.total },
    liens: j.paiements.map((p) => `/paiements/${p.id}`),
  };
}
