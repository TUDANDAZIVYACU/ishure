import "server-only";
import { prisma } from "@/lib/prisma";

// Élèves visibles par un compte parent : ceux dont un tuteur est lié au compte ou porte son email.
export async function elevesDuParent(u: { id: string; etablissementId: string; email: string }) {
  const liens = await prisma.eleveTuteur.findMany({
    where: {
      tuteur: { etablissementId: u.etablissementId, OR: [{ utilisateurId: u.id }, { email: { equals: u.email, mode: "insensitive" } }] },
      eleve: { etablissementId: u.etablissementId },
    },
    select: { eleveId: true },
  });
  return [...new Set(liens.map((l) => l.eleveId))];
}
