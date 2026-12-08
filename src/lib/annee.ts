import "server-only";
import { prisma } from "@/lib/prisma";

// Découpe une année en trois trimestres de durée égale (modifiables ensuite).
export function trimestres(debut: Date, fin: Date) {
  const pas = (fin.getTime() - debut.getTime()) / 3;
  return [1, 2, 3].map((n) => ({
    numero: n,
    libelle: n === 1 ? "1er trimestre" : `${n}e trimestre`,
    dateDebut: new Date(debut.getTime() + pas * (n - 1)),
    dateFin: n === 3 ? fin : new Date(debut.getTime() + pas * n - 86_400_000),
  }));
}

export function anneeActive(etablissementId: string) {
  return prisma.anneeScolaire.findFirst({
    where: { etablissementId, active: true },
    include: { periodes: { orderBy: { numero: "asc" } } },
  });
}
