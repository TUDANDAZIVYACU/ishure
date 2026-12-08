import "server-only";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { peut, type Permission } from "@/lib/roles";

// Utilisateur applicatif courant (avec son établissement), ou null s'il n'est pas encore rattaché.
export const getUtilisateurCourant = cache(async () => {
  const { userId } = await auth();
  if (!userId) return null;
  return prisma.utilisateur.findUnique({
    where: { clerkUserId: userId },
    include: { etablissement: true },
  });
});

// À appeler en tête de chaque page ou action serveur protégée.
export async function exigerUtilisateur() {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");
  const utilisateur = await getUtilisateurCourant();
  if (!utilisateur) redirect("/onboarding");
  if (!utilisateur.actif) redirect("/acces-refuse");
  return utilisateur;
}

export async function exigerPermission(permission: Permission) {
  const utilisateur = await exigerUtilisateur();
  if (!peut(utilisateur.role, permission)) redirect("/acces-refuse");
  return utilisateur;
}
