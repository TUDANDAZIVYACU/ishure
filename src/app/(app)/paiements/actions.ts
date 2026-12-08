"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ErreurMetier, verifierPermission } from "@/lib/auth";
import { champ, executer, type EtatAction } from "@/lib/actions";
import { lireMontant } from "@/lib/finance";
import { annulerPaiement, enregistrerPaiement } from "@/lib/services/paiements";

export async function encaisser(inscriptionId: string, _: EtatAction, f: FormData) {
  let recuId = "";
  const etat = await executer(async () => {
    const u = await verifierPermission("paiements");
    const montant = lireMontant(champ(f, "montant"));
    if (!montant) throw new ErreurMetier("Indiquez un montant valide");
    const mode = z.enum(["ESPECES", "BANQUE", "LUMICASH", "ECOCASH"], { message: "Mode de paiement invalide" }).parse(champ(f, "mode"));

    let repartition: { echeanceId: string; montant: number }[] | undefined;
    if (f.get("manuel") === "on") {
      repartition = [];
      for (const [cle, val] of f.entries()) {
        if (!cle.startsWith("l_") || typeof val !== "string" || val.trim() === "") continue;
        const m = lireMontant(val);
        if (m == null) throw new ErreurMetier("Montant de ligne invalide");
        if (m > 0) repartition.push({ echeanceId: cle.slice(2), montant: m });
      }
    }

    const p = await enregistrerPaiement(u, {
      inscriptionId, montant, mode, repartition,
      reference: champ(f, "reference"), payeur: champ(f, "payeur"), note: champ(f, "note"),
    });
    recuId = p.recu!.id;
  });
  if (etat.erreur) return etat;
  revalidatePath("/paiements");
  redirect(`/recus/${recuId}?nouveau=1`);
}

export async function annuler(paiementId: string, _: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("annulationPaiement");
    await annulerPaiement(u, paiementId, champ(f, "motif") ?? "");
    revalidatePath(`/paiements/${paiementId}`);
    revalidatePath("/paiements");
    return "Paiement annulé. Une écriture inverse a été enregistrée.";
  });
}
