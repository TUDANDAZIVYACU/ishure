"use server";

import { revalidatePath } from "next/cache";
import { ErreurMetier, verifierPermission } from "@/lib/auth";
import { champ, executer, type EtatAction } from "@/lib/actions";
import { lireMontant } from "@/lib/finance";
import { formatFBu } from "@/lib/format";
import { cloturerCaisse } from "@/lib/services/caisse";

export async function cloturer(jour: string, _: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("clotureCaisse");
    const saisie = champ(f, "especesComptees");
    const comptees = saisie ? lireMontant(saisie) : null;
    if (saisie && comptees == null) throw new ErreurMetier("Montant compté invalide");
    const c = await cloturerCaisse(u, jour, comptees, champ(f, "commentaire"));
    revalidatePath("/caisse");
    return c.ecart ? `Caisse clôturée. Écart espèces : ${formatFBu(c.ecart)}` : "Caisse clôturée";
  });
}
