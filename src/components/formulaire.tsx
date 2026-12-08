"use client";

import { useActionState, useEffect, useRef } from "react";

type Etat = { erreur?: string; ok?: string; jeton?: number };

export function Formulaire({
  action,
  children,
  bouton = "Enregistrer",
  className = "space-y-3",
  boutonClasse = "btn btn-primary",
  reinitialiser = false,
  confirmation,
}: {
  action: (etat: Etat, formData: FormData) => Promise<Etat>;
  children?: React.ReactNode;
  bouton?: string;
  className?: string;
  boutonClasse?: string;
  reinitialiser?: boolean; // vide le formulaire après succès
  confirmation?: string;
}) {
  const [etat, executer, enCours] = useActionState(action, {});
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (etat.ok && reinitialiser) ref.current?.reset();
  }, [etat.jeton, etat.ok, reinitialiser]);

  return (
    <form
      ref={ref}
      action={executer}
      className={className}
      onSubmit={(e) => {
        if (confirmation && !window.confirm(confirmation)) e.preventDefault();
      }}
    >
      {children}
      {etat.erreur && <div role="alert" className="alert alert-error alert-soft text-sm">{etat.erreur}</div>}
      {etat.ok && !etat.erreur && <div role="status" className="alert alert-success alert-soft text-sm">{etat.ok}</div>}
      <button className={boutonClasse} disabled={enCours}>
        {enCours ? "Patientez..." : bouton}
      </button>
    </form>
  );
}
