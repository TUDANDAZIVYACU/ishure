"use server";

import { auth, currentUser } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { journaliser } from "@/lib/audit";

const TYPES_FRAIS_PAR_DEFAUT = [
  { code: "INSCRIPTION", libelle: "Inscription", obligatoire: true },
  { code: "MINERVAL", libelle: "Minerval", obligatoire: true },
  { code: "UNIFORME", libelle: "Uniforme", obligatoire: false },
  { code: "TRANSPORT", libelle: "Transport", obligatoire: false },
  { code: "CANTINE", libelle: "Cantine", obligatoire: false },
  { code: "EXAMEN", libelle: "Frais d'examen", obligatoire: true },
];

const schema = z
  .object({
    nom: z.string().trim().min(2, "Nom trop court"),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{2,8}$/, "2 à 8 lettres ou chiffres"),
    telephone: z.string().trim().optional(),
    annee: z.string().trim().regex(/^\d{4}-\d{4}$/, "Format attendu : 2026-2027"),
    dateDebut: z.coerce.date(),
    dateFin: z.coerce.date(),
  })
  .refine((d) => d.dateFin > d.dateDebut, { message: "La date de fin doit suivre la date de début", path: ["dateFin"] });

export type EtatFormulaire = { erreur?: string };

// Découpe l'année en trois trimestres de durée égale (modifiables ensuite).
function trimestres(debut: Date, fin: Date) {
  const pas = (fin.getTime() - debut.getTime()) / 3;
  return [1, 2, 3].map((n) => ({
    numero: n,
    libelle: n === 1 ? "1er trimestre" : `${n}e trimestre`,
    dateDebut: new Date(debut.getTime() + pas * (n - 1)),
    dateFin: n === 3 ? fin : new Date(debut.getTime() + pas * n - 86_400_000),
  }));
}

export async function creerEtablissement(_: EtatFormulaire, formData: FormData): Promise<EtatFormulaire> {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  const existant = await prisma.utilisateur.findUnique({ where: { clerkUserId: userId } });
  if (existant) redirect("/tableau-de-bord");

  const parse = schema.safeParse(Object.fromEntries(formData));
  if (!parse.success) return { erreur: parse.error.issues[0]?.message ?? "Formulaire invalide" };
  const d = parse.data;

  if (await prisma.etablissement.findUnique({ where: { code: d.code } })) {
    return { erreur: "Ce code est déjà utilisé par un autre établissement" };
  }

  const clerk = await currentUser();
  const email = clerk?.primaryEmailAddress?.emailAddress ?? "";
  const nomUtilisateur = [clerk?.firstName, clerk?.lastName].filter(Boolean).join(" ") || email;

  await prisma.$transaction(async (tx) => {
    const etab = await tx.etablissement.create({
      data: { nom: d.nom, code: d.code, telephone: d.telephone || null },
    });
    const admin = await tx.utilisateur.create({
      data: { clerkUserId: userId, etablissementId: etab.id, email, nom: nomUtilisateur, role: "ADMIN" },
    });
    await tx.typeFrais.createMany({
      data: TYPES_FRAIS_PAR_DEFAUT.map((t, i) => ({ ...t, ordre: i, etablissementId: etab.id })),
    });
    await tx.anneeScolaire.create({
      data: {
        etablissementId: etab.id,
        libelle: d.annee,
        dateDebut: d.dateDebut,
        dateFin: d.dateFin,
        active: true,
        periodes: { create: trimestres(d.dateDebut, d.dateFin) },
      },
    });
    await journaliser(tx, {
      etablissementId: etab.id,
      utilisateurId: admin.id,
      action: "CREATION",
      entite: "Etablissement",
      entiteId: etab.id,
      apres: { nom: etab.nom, code: etab.code },
    });
  });

  redirect("/tableau-de-bord");
}
