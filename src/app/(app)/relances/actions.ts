"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ErreurMetier, verifierPermission } from "@/lib/auth";
import { champ, executer, type EtatAction } from "@/lib/actions";
import { anneeActive } from "@/lib/annee";
import { lireMontant } from "@/lib/finance";
import { MODELES_PAR_DEFAUT } from "@/lib/messagerie/modeles";
import { prisma } from "@/lib/prisma";
import { envoyerRelances, type BilanRelances } from "@/lib/services/relances";
import { tableauDebiteurs } from "@/lib/services/rapports";

function resume(b: BilanRelances) {
  const ign = b.ignorees.map((i) => `${i.nb} ${i.raison}`).join(", ");
  return `${b.envoyees} envoyée(s), ${b.echecs} échec(s)${ign ? ` · ignorées : ${ign}` : ""}`;
}

export async function creerModelesParDefaut(_: EtatAction, _f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("relances");
    await prisma.modeleRelance.createMany({ data: MODELES_PAR_DEFAUT.map((m) => ({ ...m, etablissementId: u.etablissementId })) });
    revalidatePath("/relances");
    return "Modèles créés";
  });
}

const schemaModele = z.object({
  nom: z.string({ message: "Nom requis" }).min(2, "Nom requis"),
  canal: z.enum(["SMS", "WHATSAPP", "EMAIL"]),
  contenu: z.string({ message: "Texte requis" }).min(10, "Texte trop court").max(1000, "Texte trop long"),
});

export async function enregistrerModele(id: string | null, _: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("relances");
    const d = schemaModele.parse({ nom: champ(f, "nom"), canal: champ(f, "canal"), contenu: champ(f, "contenu") });
    if (id) {
      const m = await prisma.modeleRelance.findFirst({ where: { id, etablissementId: u.etablissementId } });
      if (!m) throw new ErreurMetier("Modèle introuvable");
      await prisma.modeleRelance.update({ where: { id }, data: d });
    } else {
      await prisma.modeleRelance.create({ data: { ...d, etablissementId: u.etablissementId } });
    }
    revalidatePath("/relances");
    return "Modèle enregistré";
  });
}

export async function relancerDebiteurs(_: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("relances");
    const annee = await anneeActive(u.etablissementId);
    if (!annee) throw new ErreurMetier("Aucune année active");
    const t = await tableauDebiteurs(u.etablissementId, annee, {
      classeId: champ(f, "classe"),
      minimum: lireMontant(champ(f, "min")) ?? 1,
      echusSeulement: champ(f, "echus") === "1",
    });
    const modeleId = champ(f, "modeleId");
    if (!modeleId) throw new ErreurMetier("Choisissez un modèle");
    const b = await envoyerRelances(u, t.inscriptions, modeleId);
    revalidatePath("/relances");
    return resume(b);
  });
}

export async function relancerEleve(inscriptionId: string, _: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("relances");
    const modeleId = champ(f, "modeleId");
    if (!modeleId) throw new ErreurMetier("Choisissez un modèle");
    const b = await envoyerRelances(u, [inscriptionId], modeleId, 0);
    revalidatePath("/relances");
    return resume(b);
  });
}
