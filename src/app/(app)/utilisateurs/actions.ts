"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ErreurMetier, verifierPermission } from "@/lib/auth";
import { champ, executer, type EtatAction } from "@/lib/actions";
import { journaliser } from "@/lib/audit";
import { prisma } from "@/lib/prisma";

const roles = z.enum(["ADMIN", "COMPTABLE", "SECRETAIRE", "PARENT"], { message: "Rôle invalide" });

export async function inviterUtilisateur(_: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("utilisateurs");
    const d = z
      .object({ email: z.string().email("Email invalide").transform((e) => e.toLowerCase()), nom: z.string().min(2, "Nom requis"), role: roles })
      .parse({ email: champ(f, "email"), nom: champ(f, "nom"), role: champ(f, "role") });
    if (await prisma.utilisateur.findFirst({ where: { email: d.email } })) {
      throw new ErreurMetier("Un compte avec cet email existe déjà");
    }
    await prisma.$transaction(async (tx) => {
      const n = await tx.utilisateur.create({ data: { ...d, etablissementId: u.etablissementId } });
      await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: "CREATION", entite: "Utilisateur", entiteId: n.id, apres: d });
    });
    revalidatePath("/utilisateurs");
    return `${d.nom} pourra se connecter avec ${d.email}`;
  });
}

async function verifierCible(adminId: string, etablissementId: string, id: string) {
  const cible = await prisma.utilisateur.findFirst({ where: { id, etablissementId } });
  if (!cible) throw new ErreurMetier("Utilisateur introuvable");
  if (cible.id === adminId) throw new ErreurMetier("Vous ne pouvez pas modifier votre propre compte");
  return cible;
}

export async function changerRole(id: string, _: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("utilisateurs");
    const cible = await verifierCible(u.id, u.etablissementId, id);
    const role = roles.parse(champ(f, "role"));
    await prisma.$transaction(async (tx) => {
      await tx.utilisateur.update({ where: { id }, data: { role } });
      await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: "MODIFICATION", entite: "Utilisateur", entiteId: id, avant: { role: cible.role }, apres: { role } });
    });
    revalidatePath("/utilisateurs");
    return "Rôle modifié";
  });
}

export async function basculerActif(id: string, _: EtatAction, _f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("utilisateurs");
    const cible = await verifierCible(u.id, u.etablissementId, id);
    await prisma.$transaction(async (tx) => {
      await tx.utilisateur.update({ where: { id }, data: { actif: !cible.actif } });
      await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: cible.actif ? "DESACTIVATION" : "ACTIVATION", entite: "Utilisateur", entiteId: id });
    });
    revalidatePath("/utilisateurs");
    return cible.actif ? "Compte désactivé" : "Compte réactivé";
  });
}
