import "server-only";
import { auth, currentUser } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { peut, type Permission } from "@/lib/roles";
import { ErreurMetier } from "@/lib/erreurs";

export { ErreurMetier };

// Utilisateur applicatif courant (avec son établissement), ou null s'il n'est rattaché à aucun établissement.
// Un utilisateur invité par l'administrateur (même email, pas encore connecté) est rattaché à sa première connexion.
export const getUtilisateurCourant = cache(async () => {
  const { userId } = await auth();
  if (!userId) return null;

  const existant = await prisma.utilisateur.findUnique({
    where: { clerkUserId: userId },
    include: { etablissement: true },
  });
  if (existant) return existant;

  const clerk = await currentUser();
  const email = clerk?.emailAddresses
    .find((e) => e.id === clerk.primaryEmailAddressId && e.verification?.status === "verified")
    ?.emailAddress.toLowerCase();
  if (!email) return null;

  const invitation = await prisma.utilisateur.findFirst({
    where: { email, clerkUserId: null, actif: true },
    orderBy: { createdAt: "asc" },
  });
  if (!invitation) return null;

  return prisma.utilisateur.update({
    where: { id: invitation.id },
    data: { clerkUserId: userId },
    include: { etablissement: true },
  });
});

export type UtilisateurCourant = NonNullable<Awaited<ReturnType<typeof getUtilisateurCourant>>>;

// À appeler en tête de chaque page ou action serveur protégée.
export async function exigerUtilisateur(): Promise<UtilisateurCourant> {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");
  const utilisateur = await getUtilisateurCourant();
  if (!utilisateur) redirect("/onboarding");
  if (!utilisateur.actif) redirect("/acces-refuse");
  return utilisateur;
}

export async function exigerPermission(permission: Permission): Promise<UtilisateurCourant> {
  const utilisateur = await exigerUtilisateur();
  if (!peut(utilisateur.role, permission)) redirect("/acces-refuse");
  return utilisateur;
}

// Variante pour les actions serveur : lève une erreur lisible au lieu de rediriger.

export async function verifierPermission(permission: Permission): Promise<UtilisateurCourant> {
  const { userId } = await auth();
  if (!userId) throw new ErreurMetier("Session expirée, reconnectez-vous");
  const u = await getUtilisateurCourant();
  if (!u || !u.actif || !peut(u.role, permission)) throw new ErreurMetier("Action non autorisée pour votre rôle");
  return u;
}
