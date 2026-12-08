import { redirect } from "next/navigation";
import { getUtilisateurCourant } from "@/lib/auth";
import { FormulaireEtablissement } from "./formulaire";

export default async function Onboarding() {
  if (await getUtilisateurCourant()) redirect("/tableau-de-bord");

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="card w-full max-w-md bg-base-100 shadow">
        <div className="card-body">
          <h1 className="card-title text-2xl">Bienvenue</h1>
          <p className="text-sm opacity-70">
            Créez votre établissement. Vous en serez l&apos;administrateur. Si votre établissement
            existe déjà, demandez à son administrateur de vous ajouter.
          </p>
          <FormulaireEtablissement />
        </div>
      </div>
    </main>
  );
}
