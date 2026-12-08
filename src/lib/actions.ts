import "server-only";
import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { ErreurMetier } from "@/lib/erreurs";

export type EtatAction = { erreur?: string; ok?: string; jeton?: number };

// Exécute une action serveur et transforme les erreurs métier en message pour le formulaire.
export async function executer(fn: () => Promise<string | void>): Promise<EtatAction> {
  try {
    const ok = await fn();
    return { ok: ok ?? "Enregistré", jeton: Date.now() };
  } catch (e) {
    unstable_rethrow(e); // laisse passer redirect() et notFound()
    if (e instanceof ErreurMetier) return { erreur: e.message };
    if (e instanceof ZodError) return { erreur: e.issues[0]?.message ?? "Formulaire invalide" };
    if (e instanceof Error && e.message && process.env.NODE_ENV !== "production") return { erreur: e.message };
    console.error(e);
    return { erreur: "Une erreur est survenue. Réessayez." };
  }
}

// Champs de formulaire : chaîne vide → undefined.
export function champ(formData: FormData, nom: string): string | undefined {
  const v = formData.get(nom);
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return t === "" ? undefined : t;
}
