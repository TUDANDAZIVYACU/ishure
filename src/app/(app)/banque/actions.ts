"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ErreurMetier, verifierPermission } from "@/lib/auth";
import { champ, executer, type EtatAction } from "@/lib/actions";
import { prisma } from "@/lib/prisma";
import { delier, importerReleve, lier, rapprocherAutomatiquement } from "@/lib/services/banque";

export async function ajouterCompte(_: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("banque");
    const d = z.object({ banque: z.string({ message: "Banque requise" }).min(2, "Banque requise"), numero: z.string({ message: "Numéro requis" }).min(3, "Numéro requis"), libelle: z.string().optional() })
      .parse({ banque: champ(f, "banque"), numero: champ(f, "numero"), libelle: champ(f, "libelle") });
    await prisma.compteBancaire.create({ data: { ...d, etablissementId: u.etablissementId } });
    revalidatePath("/banque");
    return "Compte ajouté";
  });
}

export async function importer(compteId: string, _: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("banque");
    const fichier = f.get("fichier");
    let texte = champ(f, "texte") ?? "";
    if (fichier instanceof File && fichier.size > 0) {
      if (fichier.size > 2_000_000) throw new ErreurMetier("Fichier trop volumineux (2 Mo maximum)");
      texte = await fichier.text();
    }
    if (!texte.trim()) throw new ErreurMetier("Choisissez un fichier CSV ou collez le relevé");
    const r = await importerReleve(u, compteId, texte);
    revalidatePath("/banque");
    return `${r.importees} ligne(s) importée(s), ${r.doublons} doublon(s) ignoré(s), ${r.rapproches} rapprochée(s) automatiquement${r.erreurs.length ? ` · ${r.erreurs.length} ligne(s) illisible(s)` : ""}`;
  });
}

export async function rapprocherAuto(compteId: string, _: EtatAction, _f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("banque");
    const n = await rapprocherAutomatiquement(u, compteId);
    revalidatePath("/banque");
    return `${n} mouvement(s) rapproché(s)`;
  });
}

export async function lierManuel(mouvementId: string, _: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("banque");
    const paiementId = champ(f, "paiementId");
    if (!paiementId) throw new ErreurMetier("Choisissez un paiement");
    await lier(u, mouvementId, paiementId);
    revalidatePath("/banque");
    return "Rapproché";
  });
}

export async function delierMouvement(mouvementId: string, _: EtatAction, _f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("banque");
    await delier(u, mouvementId);
    revalidatePath("/banque");
    return "Rapprochement annulé";
  });
}
