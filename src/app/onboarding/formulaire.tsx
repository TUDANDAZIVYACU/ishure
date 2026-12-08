"use client";

import { useActionState } from "react";
import { creerEtablissement, type EtatFormulaire } from "./actions";

export function FormulaireEtablissement() {
  const [etat, action, enCours] = useActionState<EtatFormulaire, FormData>(creerEtablissement, {});
  const an = new Date().getFullYear();

  return (
    <form action={action} className="space-y-3">
      <fieldset className="fieldset">
        <legend className="fieldset-legend">Nom de l&apos;établissement</legend>
        <input name="nom" className="input w-full" required placeholder="Lycée ..." />
      </fieldset>
      <fieldset className="fieldset">
        <legend className="fieldset-legend">Code court (préfixe des reçus)</legend>
        <input name="code" className="input w-full uppercase" required maxLength={8} placeholder="LYC" />
      </fieldset>
      <fieldset className="fieldset">
        <legend className="fieldset-legend">Téléphone</legend>
        <input name="telephone" className="input w-full" type="tel" />
      </fieldset>
      <fieldset className="fieldset">
        <legend className="fieldset-legend">Année scolaire</legend>
        <input name="annee" className="input w-full" required defaultValue={`${an}-${an + 1}`} />
      </fieldset>
      <div className="grid grid-cols-2 gap-2">
        <fieldset className="fieldset">
          <legend className="fieldset-legend">Début</legend>
          <input name="dateDebut" type="date" className="input w-full" required defaultValue={`${an}-09-01`} />
        </fieldset>
        <fieldset className="fieldset">
          <legend className="fieldset-legend">Fin</legend>
          <input name="dateFin" type="date" className="input w-full" required defaultValue={`${an + 1}-06-30`} />
        </fieldset>
      </div>
      {etat.erreur && <div role="alert" className="alert alert-error">{etat.erreur}</div>}
      <button className="btn btn-primary w-full" disabled={enCours}>
        {enCours ? "Création..." : "Créer l'établissement"}
      </button>
    </form>
  );
}
