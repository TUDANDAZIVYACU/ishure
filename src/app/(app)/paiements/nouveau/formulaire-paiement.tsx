"use client";

import { useActionState, useMemo, useState } from "react";

type Ligne = { id: string; libelle: string; reste: number };
type Etat = { erreur?: string };

const fbu = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n)} FBu`;
const lire = (s: string) => {
  const n = Number(s.replace(/[\s  .,]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

export function FormulairePaiement({ action, lignes, payeurDefaut }: { action: (e: Etat, f: FormData) => Promise<Etat>; lignes: Ligne[]; payeurDefaut: string }) {
  const [etat, executer, enCours] = useActionState(action, {});
  const [montant, setMontant] = useState("");
  const [mode, setMode] = useState("ESPECES");
  const [manuel, setManuel] = useState(false);
  const [repartition, setRepartition] = useState<Record<string, string>>({});

  const ouvertes = lignes.filter((l) => l.reste > 0);
  const total = lire(montant);
  const totalReparti = Object.values(repartition).reduce((s, v) => s + lire(v), 0);

  // Aperçu de l'imputation automatique (même règle que le serveur : ordre des échéances).
  const apercu = useMemo(() => {
    const resultat: (Ligne & { impute: number })[] = [];
    for (const l of ouvertes) {
      const dejaImpute = resultat.reduce((s, x) => s + x.impute, 0);
      resultat.push({ ...l, impute: Math.min(l.reste, Math.max(total - dejaImpute, 0)) });
    }
    return resultat;
  }, [total, ouvertes]);
  const avance = manuel ? total - totalReparti : Math.max(total - ouvertes.reduce((s, l) => s + l.reste, 0), 0);

  return (
    <form action={executer} className="space-y-4" onSubmit={(e) => {
      if (!window.confirm(`Confirmer l'encaissement de ${fbu(total)} ?`)) e.preventDefault();
    }}>
      <div className="grid gap-3 md:grid-cols-4">
        <fieldset className="fieldset py-0">
          <legend className="fieldset-legend">Montant reçu (FBu)</legend>
          <input name="montant" inputMode="numeric" autoFocus required className="input input-lg w-full" value={montant} onChange={(e) => setMontant(e.target.value)} />
        </fieldset>
        <fieldset className="fieldset py-0">
          <legend className="fieldset-legend">Mode</legend>
          <select name="mode" className="select select-lg w-full" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="ESPECES">Espèces</option><option value="LUMICASH">Lumicash</option><option value="ECOCASH">Ecocash</option><option value="BANQUE">Banque</option>
          </select>
        </fieldset>
        <fieldset className="fieldset py-0">
          <legend className="fieldset-legend">{mode === "BANQUE" ? "N° de bordereau" : "Référence transaction"}</legend>
          <input name="reference" className="input input-lg w-full" required={mode !== "ESPECES"} disabled={mode === "ESPECES"} />
        </fieldset>
        <fieldset className="fieldset py-0">
          <legend className="fieldset-legend">Payé par</legend>
          <input name="payeur" className="input input-lg w-full" defaultValue={payeurDefaut} />
        </fieldset>
      </div>

      <label className="label text-sm">
        <input type="checkbox" name="manuel" className="toggle toggle-sm" checked={manuel} onChange={(e) => setManuel(e.target.checked)} />
        Choisir moi-même la répartition sur les frais
      </label>

      <div className="overflow-x-auto">
        <table className="table table-sm">
          <thead><tr><th>Frais</th><th className="text-right">Reste dû</th><th className="text-right">Imputé</th></tr></thead>
          <tbody>
            {apercu.map((l) => (
              <tr key={l.id}>
                <td>{l.libelle}</td>
                <td className="text-right">{fbu(l.reste)}</td>
                <td className="text-right">
                  {manuel ? (
                    <input name={`l_${l.id}`} inputMode="numeric" className="input input-sm w-32 text-right" value={repartition[l.id] ?? ""} placeholder="0"
                      onChange={(e) => setRepartition({ ...repartition, [l.id]: e.target.value })} />
                  ) : l.impute ? fbu(l.impute) : "–"}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan={2}>Avance (au crédit de l&apos;élève)</td><td className={`text-right ${avance < 0 ? "text-error" : ""}`}>{fbu(avance)}</td></tr>
          </tfoot>
        </table>
      </div>
      {ouvertes.length === 0 && <p className="text-sm opacity-70">Tous les frais sont soldés : le montant sera enregistré comme avance.</p>}

      <fieldset className="fieldset py-0">
        <legend className="fieldset-legend">Note (facultatif)</legend>
        <input name="note" className="input w-full" />
      </fieldset>

      {etat.erreur && <div role="alert" className="alert alert-error alert-soft">{etat.erreur}</div>}
      <button className="btn btn-primary btn-lg w-full md:w-auto" disabled={enCours || total <= 0 || avance < 0}>
        {enCours ? "Enregistrement..." : `Encaisser ${total ? fbu(total) : ""} et émettre le reçu`}
      </button>
    </form>
  );
}
