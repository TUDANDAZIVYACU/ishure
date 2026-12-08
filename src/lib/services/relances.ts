import "server-only";
import { prisma } from "@/lib/prisma";
import { journaliser } from "@/lib/audit";
import { ErreurMetier } from "@/lib/erreurs";
import { formatFBu } from "@/lib/format";
import { fournisseur } from "@/lib/messagerie/fournisseurs";
import { normaliserTelephone, remplir } from "@/lib/messagerie/modeles";
import { soldesAnnee } from "@/lib/services/soldes";

export const MAX_PAR_ENVOI = 300;

export type BilanRelances = { envoyees: number; echecs: number; ignorees: { raison: string; nb: number }[] };

// Envoie une relance au parent principal de chaque inscription, avec le modèle choisi.
// Ignore les élèves sans dette, sans contact pour ce canal, ou déjà relancés récemment.
export async function envoyerRelances(
  u: { id: string; etablissementId: string; etablissement: { nom: string } },
  inscriptionIds: string[],
  modeleId: string,
  delaiJours = 3,
): Promise<BilanRelances> {
  if (!inscriptionIds.length) throw new ErreurMetier("Aucun élève sélectionné");
  if (inscriptionIds.length > MAX_PAR_ENVOI) throw new ErreurMetier(`Maximum ${MAX_PAR_ENVOI} relances par envoi : affinez le filtre`);
  const modele = await prisma.modeleRelance.findFirst({ where: { id: modeleId, etablissementId: u.etablissementId } });
  if (!modele) throw new ErreurMetier("Modèle introuvable");
  const f = fournisseur(modele.canal);
  if (!f) throw new ErreurMetier(`Aucun fournisseur ${modele.canal} configuré : voir les variables d'environnement dans le README`);

  const inscriptions = await prisma.inscription.findMany({
    where: { id: { in: inscriptionIds }, eleve: { etablissementId: u.etablissementId } },
    include: { eleve: { include: { tuteurs: { include: { tuteur: true }, orderBy: { principal: "desc" } } } } },
  });
  const anneeIds = [...new Set(inscriptions.map((i) => i.anneeId))];
  const soldes = new Map((await Promise.all(anneeIds.map((a) => soldesAnnee(u.etablissementId, a)))).flat().map((s) => [s.inscriptionId, s]));
  const recentes = new Set(
    (await prisma.relance.findMany({
      where: { inscriptionId: { in: inscriptionIds }, canal: modele.canal, statut: "ENVOYEE", envoyeLe: { gte: new Date(Date.now() - delaiJours * 86_400_000) } },
      select: { inscriptionId: true },
    })).map((r) => r.inscriptionId),
  );

  const ignorees = new Map<string, number>();
  const ignorer = (raison: string) => ignorees.set(raison, (ignorees.get(raison) ?? 0) + 1);
  const aEnvoyer: { relanceId: string; destinataire: string; message: string; variables: Record<string, string> }[] = [];

  for (const ins of inscriptions) {
    const s = soldes.get(ins.id);
    if (!s || s.soldeNet <= 0) { ignorer("à jour"); continue; }
    if (recentes.has(ins.id)) { ignorer(`déjà relancé ces ${delaiJours} derniers jours`); continue; }
    const t = ins.eleve.tuteurs[0]?.tuteur;
    const destinataire =
      modele.canal === "EMAIL" ? t?.email ?? null
      : normaliserTelephone(modele.canal === "WHATSAPP" ? t?.whatsapp ?? t?.telephone : t?.telephone);
    if (!destinataire) { ignorer("pas de contact pour ce canal"); continue; }
    const variables = {
      eleve: `${s.prenom} ${s.nom}`,
      classe: s.classe,
      solde: formatFBu(s.soldeNet).replace(/ /g, " "),
      echu: formatFBu(Math.max(s.echu - s.avance, 0)).replace(/ /g, " "),
      dateLimite: (s.prochaineEcheance ?? new Date()).toLocaleDateString("fr-FR", { timeZone: "UTC" }),
      etablissement: u.etablissement.nom,
      tuteur: t?.nom ?? "parent",
    };
    const message = remplir(modele.contenu, variables);
    const r = await prisma.relance.create({
      data: { etablissementId: u.etablissementId, inscriptionId: ins.id, modeleId: modele.id, canal: modele.canal, destinataire, message, soldeAuMoment: s.soldeNet, envoyeParId: u.id, fournisseur: f.nom },
    });
    aEnvoyer.push({ relanceId: r.id, destinataire, message, variables });
  }

  let envoyees = 0;
  let echecs = 0;
  // 5 envois en parallèle au maximum, pour ménager les limites des fournisseurs.
  for (let i = 0; i < aEnvoyer.length; i += 5) {
    await Promise.all(aEnvoyer.slice(i, i + 5).map(async (e) => {
      const res = await f.envoyer({ destinataire: e.destinataire, message: e.message, variables: e.variables, sujet: `Frais scolaires de ${e.variables.eleve}` })
        .catch((err: unknown) => ({ ok: false as const, erreur: err instanceof Error ? err.message : "Erreur réseau" }));
      if (res.ok) envoyees++; else echecs++;
      await prisma.relance.update({
        where: { id: e.relanceId },
        data: res.ok ? { statut: "ENVOYEE", envoyeLe: new Date(), idExterne: res.idExterne } : { statut: "ECHEC", erreur: res.erreur },
      });
    }));
  }

  await prisma.$transaction((tx) => journaliser(tx, {
    etablissementId: u.etablissementId, utilisateurId: u.id, action: "RELANCE", entite: "ModeleRelance", entiteId: modele.id,
    apres: { canal: modele.canal, fournisseur: f.nom, envoyees, echecs, ignorees: Object.fromEntries(ignorees) },
  }));
  return { envoyees, echecs, ignorees: [...ignorees].map(([raison, nb]) => ({ raison, nb })) };
}
