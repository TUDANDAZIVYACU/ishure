"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ErreurMetier, verifierPermission } from "@/lib/auth";
import { champ, executer, type EtatAction } from "@/lib/actions";
import { journaliser } from "@/lib/audit";
import { trimestres } from "@/lib/annee";
import { prisma } from "@/lib/prisma";

const chemin = "/etablissement";

export async function majEtablissement(_: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("etablissement");
    const d = z
      .object({ nom: z.string().min(2, "Nom trop court"), adresse: z.string().optional(), telephone: z.string().optional(), email: z.string().email("Email invalide").optional() })
      .parse({ nom: champ(f, "nom"), adresse: champ(f, "adresse"), telephone: champ(f, "telephone"), email: champ(f, "email") });
    await prisma.$transaction(async (tx) => {
      const avant = await tx.etablissement.findUniqueOrThrow({ where: { id: u.etablissementId } });
      await tx.etablissement.update({ where: { id: u.etablissementId }, data: { ...d, adresse: d.adresse ?? null, telephone: d.telephone ?? null, email: d.email ?? null } });
      await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: "MODIFICATION", entite: "Etablissement", entiteId: u.etablissementId, avant: { nom: avant.nom, adresse: avant.adresse, telephone: avant.telephone }, apres: d });
    });
    revalidatePath("/", "layout");
  });
}

export async function creerAnnee(_: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("etablissement");
    const d = z
      .object({ libelle: z.string().regex(/^\d{4}-\d{4}$/, "Format attendu : 2027-2028"), dateDebut: z.coerce.date(), dateFin: z.coerce.date() })
      .refine((x) => x.dateFin > x.dateDebut, "La date de fin doit suivre la date de début")
      .parse({ libelle: champ(f, "libelle"), dateDebut: champ(f, "dateDebut"), dateFin: champ(f, "dateFin") });
    if (await prisma.anneeScolaire.findUnique({ where: { etablissementId_libelle: { etablissementId: u.etablissementId, libelle: d.libelle } } })) {
      throw new ErreurMetier("Cette année existe déjà");
    }
    await prisma.$transaction(async (tx) => {
      const a = await tx.anneeScolaire.create({ data: { etablissementId: u.etablissementId, ...d, periodes: { create: trimestres(d.dateDebut, d.dateFin) } } });
      await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: "CREATION", entite: "AnneeScolaire", entiteId: a.id, apres: d });
    });
    revalidatePath(chemin);
    return "Année créée. Activez-la quand vous êtes prêt.";
  });
}

export async function activerAnnee(anneeId: string, _: EtatAction, _f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("etablissement");
    const a = await prisma.anneeScolaire.findFirst({ where: { id: anneeId, etablissementId: u.etablissementId } });
    if (!a) throw new ErreurMetier("Année introuvable");
    await prisma.$transaction(async (tx) => {
      await tx.anneeScolaire.updateMany({ where: { etablissementId: u.etablissementId }, data: { active: false } });
      await tx.anneeScolaire.update({ where: { id: a.id }, data: { active: true } });
      await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: "ACTIVATION", entite: "AnneeScolaire", entiteId: a.id });
    });
    revalidatePath("/", "layout");
    return `Année ${a.libelle} active`;
  });
}

export async function majPeriode(periodeId: string, _: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("etablissement");
    const p = await prisma.periode.findFirst({ where: { id: periodeId, annee: { etablissementId: u.etablissementId } } });
    if (!p) throw new ErreurMetier("Période introuvable");
    const d = z
      .object({ libelle: z.string().min(2), dateDebut: z.coerce.date(), dateFin: z.coerce.date(), cloturee: z.boolean() })
      .refine((x) => x.dateFin >= x.dateDebut, "La date de fin doit suivre la date de début")
      .parse({ libelle: champ(f, "libelle"), dateDebut: champ(f, "dateDebut"), dateFin: champ(f, "dateFin"), cloturee: f.get("cloturee") === "on" });
    await prisma.$transaction(async (tx) => {
      await tx.periode.update({ where: { id: p.id }, data: d });
      await journaliser(tx, {
        etablissementId: u.etablissementId, utilisateurId: u.id,
        action: p.cloturee !== d.cloturee ? (d.cloturee ? "CLOTURE" : "REOUVERTURE") : "MODIFICATION",
        entite: "Periode", entiteId: p.id,
        avant: { libelle: p.libelle, dateDebut: p.dateDebut.toISOString(), dateFin: p.dateFin.toISOString(), cloturee: p.cloturee },
        apres: { ...d, dateDebut: d.dateDebut.toISOString(), dateFin: d.dateFin.toISOString() },
      });
    });
    revalidatePath(chemin);
  });
}

export async function ajouterCycle(_: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("etablissement");
    const nom = z.string({ message: "Nom requis" }).min(2, "Nom requis").parse(champ(f, "nom"));
    await prisma.cycle.create({ data: { etablissementId: u.etablissementId, nom, ordre: Number(champ(f, "ordre") ?? 0) || 0 } }).catch(() => {
      throw new ErreurMetier("Ce cycle existe déjà");
    });
    revalidatePath(chemin);
    return "Cycle ajouté";
  });
}

export async function ajouterSection(_: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("etablissement");
    const nom = z.string({ message: "Nom requis" }).min(2, "Nom requis").parse(champ(f, "nom"));
    await prisma.section.create({ data: { etablissementId: u.etablissementId, nom } }).catch(() => {
      throw new ErreurMetier("Cette section existe déjà");
    });
    revalidatePath(chemin);
    return "Section ajoutée";
  });
}

export async function ajouterClasse(anneeId: string, _: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("etablissement");
    const annee = await prisma.anneeScolaire.findFirst({ where: { id: anneeId, etablissementId: u.etablissementId } });
    if (!annee) throw new ErreurMetier("Année introuvable");
    const nom = z.string({ message: "Nom requis" }).min(1, "Nom requis").parse(champ(f, "nom"));
    const cycleId = champ(f, "cycleId");
    const sectionId = champ(f, "sectionId");
    if (cycleId && !(await prisma.cycle.findFirst({ where: { id: cycleId, etablissementId: u.etablissementId } }))) throw new ErreurMetier("Cycle invalide");
    if (sectionId && !(await prisma.section.findFirst({ where: { id: sectionId, etablissementId: u.etablissementId } }))) throw new ErreurMetier("Section invalide");
    const niveau = champ(f, "niveau");
    await prisma.$transaction(async (tx) => {
      const c = await tx.classe
        .create({ data: { anneeId, nom, cycleId: cycleId ?? null, sectionId: sectionId ?? null, niveau: niveau ? Number(niveau) : null } })
        .catch(() => { throw new ErreurMetier("Cette classe existe déjà pour cette année"); });
      await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: "CREATION", entite: "Classe", entiteId: c.id, apres: { nom } });
    });
    revalidatePath(chemin);
    return "Classe ajoutée";
  });
}

export async function ajouterTypeFrais(_: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("bareme");
    const d = z
      .object({ code: z.string().regex(/^[A-Z0-9_]{2,20}$/, "Code : majuscules, chiffres ou _"), libelle: z.string().min(2, "Libellé requis"), obligatoire: z.boolean() })
      .parse({ code: champ(f, "code")?.toUpperCase(), libelle: champ(f, "libelle"), obligatoire: f.get("obligatoire") === "on" });
    const ordre = await prisma.typeFrais.count({ where: { etablissementId: u.etablissementId } });
    await prisma.typeFrais.create({ data: { ...d, ordre, etablissementId: u.etablissementId } }).catch(() => {
      throw new ErreurMetier("Ce code existe déjà");
    });
    revalidatePath(chemin);
    revalidatePath("/bareme");
    return "Type de frais ajouté";
  });
}

export async function basculerTypeFrais(id: string, _: EtatAction, _f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("bareme");
    const t = await prisma.typeFrais.findFirst({ where: { id, etablissementId: u.etablissementId } });
    if (!t) throw new ErreurMetier("Type introuvable");
    await prisma.typeFrais.update({ where: { id }, data: { actif: !t.actif } });
    revalidatePath(chemin);
    return t.actif ? "Désactivé" : "Activé";
  });
}
