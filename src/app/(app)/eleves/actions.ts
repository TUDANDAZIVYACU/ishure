"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ErreurMetier, verifierPermission, type UtilisateurCourant } from "@/lib/auth";
import { champ, executer, type EtatAction } from "@/lib/actions";
import { journaliser } from "@/lib/audit";
import { lireMontant } from "@/lib/finance";
import { prisma } from "@/lib/prisma";
import { genererEcheances, recalculerRemises } from "@/lib/services/frais";

const schemaEleve = z.object({
  nom: z.string({ message: "Nom requis" }).min(1, "Nom requis").transform((s) => s.toUpperCase()),
  prenom: z.string({ message: "Prénom requis" }).min(1, "Prénom requis"),
  sexe: z.enum(["M", "F"]).optional(),
  dateNaissance: z.coerce.date().optional(),
});

const schemaTuteur = z.object({
  nom: z.string({ message: "Nom du tuteur requis" }).min(2, "Nom du tuteur requis"),
  lien: z.string().default("Parent"),
  telephone: z.string().optional(),
  whatsapp: z.string().optional(),
  email: z.string().email("Email du tuteur invalide").optional(),
});

function lireEleve(f: FormData) {
  return schemaEleve.parse({ nom: champ(f, "nom"), prenom: champ(f, "prenom"), sexe: champ(f, "sexe"), dateNaissance: champ(f, "dateNaissance") });
}
function lireTuteur(f: FormData) {
  return schemaTuteur.parse({ nom: champ(f, "tuteurNom"), lien: champ(f, "tuteurLien"), telephone: champ(f, "tuteurTelephone"), whatsapp: champ(f, "tuteurWhatsapp"), email: champ(f, "tuteurEmail") });
}

async function classeDeLEtablissement(u: UtilisateurCourant, classeId: string | undefined) {
  if (!classeId) throw new ErreurMetier("Choisissez une classe");
  const c = await prisma.classe.findFirst({ where: { id: classeId, annee: { etablissementId: u.etablissementId } }, include: { annee: true } });
  if (!c) throw new ErreurMetier("Classe introuvable");
  if (c.annee.cloturee) throw new ErreurMetier("Année scolaire clôturée");
  return c;
}

async function optionnelsValides(u: UtilisateurCourant, f: FormData) {
  const ids = f.getAll("optionnels").filter((v): v is string => typeof v === "string");
  if (!ids.length) return [];
  const ok = await prisma.typeFrais.findMany({ where: { id: { in: ids }, etablissementId: u.etablissementId, obligatoire: false }, select: { id: true } });
  return ok.map((t) => t.id);
}

export async function creerEleve(_: EtatAction, f: FormData) {
  let id = "";
  const etat = await executer(async () => {
    const u = await verifierPermission("eleves");
    const eleve = lireEleve(f);
    const tuteur = lireTuteur(f);
    const classe = await classeDeLEtablissement(u, champ(f, "classeId"));
    const optionnels = await optionnelsValides(u, f);
    let matricule = champ(f, "matricule")?.toUpperCase();

    id = await prisma.$transaction(async (tx) => {
      if (!matricule) {
        const n = await tx.eleve.count({ where: { etablissementId: u.etablissementId } });
        matricule = `${u.etablissement.code}${String(n + 1).padStart(5, "0")}`;
      }
      if (await tx.eleve.findUnique({ where: { etablissementId_matricule: { etablissementId: u.etablissementId, matricule } } })) {
        throw new ErreurMetier(`Le matricule ${matricule} existe déjà`);
      }
      const e = await tx.eleve.create({ data: { ...eleve, matricule, etablissementId: u.etablissementId } });
      const t = await tx.tuteur.create({
        data: { etablissementId: u.etablissementId, nom: tuteur.nom, telephone: tuteur.telephone, whatsapp: tuteur.whatsapp ?? tuteur.telephone, email: tuteur.email },
      });
      await tx.eleveTuteur.create({ data: { eleveId: e.id, tuteurId: t.id, lien: tuteur.lien, principal: true } });
      const ins = await tx.inscription.create({ data: { eleveId: e.id, anneeId: classe.anneeId, classeId: classe.id } });
      await genererEcheances(tx, ins.id, optionnels);
      await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: "CREATION", entite: "Eleve", entiteId: e.id, apres: { matricule, ...eleve, dateNaissance: eleve.dateNaissance?.toISOString(), classe: classe.nom } });
      return e.id;
    });
  });
  if (etat.erreur) return etat;
  redirect(`/eleves/${id}`);
}

async function eleveDeLEtablissement(u: UtilisateurCourant, eleveId: string) {
  const e = await prisma.eleve.findFirst({ where: { id: eleveId, etablissementId: u.etablissementId } });
  if (!e) throw new ErreurMetier("Élève introuvable");
  return e;
}

export async function modifierEleve(eleveId: string, _: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("eleves");
    const avant = await eleveDeLEtablissement(u, eleveId);
    const d = lireEleve(f);
    await prisma.$transaction(async (tx) => {
      await tx.eleve.update({ where: { id: eleveId }, data: { ...d, sexe: d.sexe ?? null, dateNaissance: d.dateNaissance ?? null } });
      await journaliser(tx, {
        etablissementId: u.etablissementId, utilisateurId: u.id, action: "MODIFICATION", entite: "Eleve", entiteId: eleveId,
        avant: { nom: avant.nom, prenom: avant.prenom, sexe: avant.sexe, dateNaissance: avant.dateNaissance?.toISOString() ?? null },
        apres: { ...d, dateNaissance: d.dateNaissance?.toISOString() ?? null },
      });
    });
    revalidatePath(`/eleves/${eleveId}`);
  });
}

export async function ajouterTuteur(eleveId: string, _: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("eleves");
    await eleveDeLEtablissement(u, eleveId);
    const t = lireTuteur(f);
    const principal = f.get("principal") === "on";
    await prisma.$transaction(async (tx) => {
      if (principal) await tx.eleveTuteur.updateMany({ where: { eleveId }, data: { principal: false } });
      const nt = await tx.tuteur.create({ data: { etablissementId: u.etablissementId, nom: t.nom, telephone: t.telephone, whatsapp: t.whatsapp ?? t.telephone, email: t.email } });
      await tx.eleveTuteur.create({ data: { eleveId, tuteurId: nt.id, lien: t.lien, principal } });
      await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: "CREATION", entite: "Tuteur", entiteId: nt.id, apres: { eleveId, ...t } });
    });
    revalidatePath(`/eleves/${eleveId}`);
    return "Tuteur ajouté";
  });
}

export async function inscrireEleve(eleveId: string, _: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("eleves");
    const e = await eleveDeLEtablissement(u, eleveId);
    if (e.statut === "SORTI") throw new ErreurMetier("Cet élève est sorti : réactivez-le d'abord");
    const classe = await classeDeLEtablissement(u, champ(f, "classeId"));
    const optionnels = await optionnelsValides(u, f);
    await prisma.$transaction(async (tx) => {
      if (await tx.inscription.findUnique({ where: { eleveId_anneeId: { eleveId, anneeId: classe.anneeId } } })) {
        throw new ErreurMetier("Déjà inscrit pour cette année");
      }
      const ins = await tx.inscription.create({ data: { eleveId, anneeId: classe.anneeId, classeId: classe.id } });
      await genererEcheances(tx, ins.id, optionnels);
      await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: "CREATION", entite: "Inscription", entiteId: ins.id, apres: { eleveId, classe: classe.nom } });
    });
    revalidatePath(`/eleves/${eleveId}`);
    return "Élève inscrit";
  });
}

// Changement de classe en cours d'année : seules les lignes sans paiement sont recalculées.
export async function changerClasse(inscriptionId: string, _: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("eleves");
    const ins = await prisma.inscription.findFirst({ where: { id: inscriptionId, eleve: { etablissementId: u.etablissementId } }, include: { classe: true } });
    if (!ins) throw new ErreurMetier("Inscription introuvable");
    const classe = await classeDeLEtablissement(u, champ(f, "classeId"));
    if (classe.anneeId !== ins.anneeId) throw new ErreurMetier("La nouvelle classe doit être de la même année");
    if (classe.id === ins.classeId) return "Aucun changement";
    await prisma.$transaction(async (tx) => {
      const optionnels = (await tx.echeance.findMany({ where: { inscriptionId, typeFrais: { obligatoire: false } }, select: { typeFraisId: true } })).map((e) => e.typeFraisId);
      await tx.echeance.deleteMany({ where: { inscriptionId, imputations: { none: {} } } });
      await tx.inscription.update({ where: { id: inscriptionId }, data: { classeId: classe.id } });
      await genererEcheances(tx, inscriptionId, optionnels);
      await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: "MODIFICATION", entite: "Inscription", entiteId: inscriptionId, avant: { classe: ins.classe.nom }, apres: { classe: classe.nom } });
    });
    revalidatePath(`/eleves/${ins.eleveId}`);
    return `Classe changée : ${classe.nom}`;
  });
}

export async function ajouterService(inscriptionId: string, _: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("eleves");
    const ins = await prisma.inscription.findFirst({ where: { id: inscriptionId, eleve: { etablissementId: u.etablissementId } } });
    if (!ins) throw new ErreurMetier("Inscription introuvable");
    const optionnels = await optionnelsValides(u, f);
    if (!optionnels.length) throw new ErreurMetier("Choisissez au moins un service");
    const n = await prisma.$transaction((tx) => genererEcheances(tx, inscriptionId, optionnels));
    revalidatePath(`/eleves/${ins.eleveId}`);
    return n ? `${n} ligne(s) de frais ajoutée(s)` : "Aucun montant au barème pour ce service";
  });
}

export async function changerStatut(eleveId: string, _: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("eleves");
    const e = await eleveDeLEtablissement(u, eleveId);
    const sortir = e.statut === "ACTIF";
    const motif = champ(f, "motif");
    if (sortir && !motif) throw new ErreurMetier("Indiquez le motif de sortie");
    await prisma.$transaction(async (tx) => {
      await tx.eleve.update({ where: { id: eleveId }, data: sortir ? { statut: "SORTI", dateSortie: new Date(), motifSortie: motif } : { statut: "ACTIF", dateSortie: null, motifSortie: null } });
      await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: sortir ? "SORTIE" : "REACTIVATION", entite: "Eleve", entiteId: eleveId, motif });
    });
    revalidatePath(`/eleves/${eleveId}`);
    return sortir ? "Élève marqué comme sorti" : "Élève réactivé";
  });
}

// ───── Réductions : demandées par le personnel, validées par l'administrateur ─────

export async function demanderReduction(inscriptionId: string, _: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("reductionsDemande");
    const ins = await prisma.inscription.findFirst({ where: { id: inscriptionId, eleve: { etablissementId: u.etablissementId } } });
    if (!ins) throw new ErreurMetier("Inscription introuvable");
    const type = z.enum(["FRATRIE", "BOURSE", "AUTRE"]).parse(champ(f, "type"));
    const typeFraisId = champ(f, "typeFraisId") ?? null;
    if (typeFraisId && !(await prisma.typeFrais.findFirst({ where: { id: typeFraisId, etablissementId: u.etablissementId } }))) throw new ErreurMetier("Type de frais invalide");
    const valeur = lireMontant(champ(f, "valeur"));
    const enPourcentage = champ(f, "unite") !== "FBU";
    if (!valeur) throw new ErreurMetier("Indiquez la valeur de la réduction");
    if (enPourcentage && valeur > 100) throw new ErreurMetier("Un pourcentage ne peut pas dépasser 100");
    await prisma.$transaction(async (tx) => {
      const r = await tx.reduction.create({
        data: { inscriptionId, typeFraisId, type, pourcentage: enPourcentage ? valeur : null, montant: enPourcentage ? null : valeur, motif: champ(f, "motif"), demandeParId: u.id },
      });
      await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: "DEMANDE", entite: "Reduction", entiteId: r.id, apres: { type, valeur, enPourcentage } });
    });
    revalidatePath(`/eleves/${ins.eleveId}`);
    revalidatePath("/reductions");
    return "Demande envoyée à l'administrateur";
  });
}

export async function deciderReduction(reductionId: string, decision: "VALIDEE" | "REFUSEE", _: EtatAction, _f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("reductionsValidation");
    const r = await prisma.reduction.findFirst({ where: { id: reductionId, inscription: { eleve: { etablissementId: u.etablissementId } } }, include: { inscription: true } });
    if (!r) throw new ErreurMetier("Réduction introuvable");
    if (r.statut !== "EN_ATTENTE") throw new ErreurMetier("Cette demande a déjà été traitée");
    await prisma.$transaction(async (tx) => {
      await tx.reduction.update({ where: { id: r.id }, data: { statut: decision, valideParId: u.id, valideLe: new Date() } });
      if (decision === "VALIDEE") await recalculerRemises(tx, r.inscriptionId);
      await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: decision === "VALIDEE" ? "VALIDATION" : "REFUS", entite: "Reduction", entiteId: r.id });
    });
    revalidatePath(`/eleves/${r.inscription.eleveId}`);
    revalidatePath("/reductions");
    return decision === "VALIDEE" ? "Réduction validée" : "Réduction refusée";
  });
}

// Ouvre le portail parents à un tuteur : crée un compte PARENT (invitation par email).
export async function donnerAccesPortail(tuteurId: string, eleveId: string, _: EtatAction, _f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("utilisateurs");
    const t = await prisma.tuteur.findFirst({ where: { id: tuteurId, etablissementId: u.etablissementId } });
    if (!t) throw new ErreurMetier("Tuteur introuvable");
    if (!t.email) throw new ErreurMetier("Ajoutez d'abord l'email du tuteur");
    if (t.utilisateurId) return "Accès déjà ouvert";
    const email = t.email.toLowerCase();
    const existant = await prisma.utilisateur.findFirst({ where: { email } });
    if (existant && (existant.etablissementId !== u.etablissementId || existant.role !== "PARENT")) {
      throw new ErreurMetier("Cet email est déjà utilisé par un autre compte");
    }
    await prisma.$transaction(async (tx) => {
      const parent = existant ?? (await tx.utilisateur.create({ data: { etablissementId: u.etablissementId, email, nom: t.nom, role: "PARENT" } }));
      // Un même compte parent voit tous les enfants dont un tuteur porte son email.
      if (!(await tx.tuteur.findFirst({ where: { utilisateurId: parent.id } }))) {
        await tx.tuteur.update({ where: { id: t.id }, data: { utilisateurId: parent.id } });
      }
      await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: "ACCES_PORTAIL", entite: "Tuteur", entiteId: t.id, apres: { email } });
    });
    revalidatePath(`/eleves/${eleveId}`);
    return `${t.nom} peut créer son compte avec ${email} pour suivre le solde et les reçus`;
  });
}
