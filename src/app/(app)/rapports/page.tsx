import Link from "next/link";
import { exigerPermission } from "@/lib/auth";
import { anneeActive } from "@/lib/annee";
import { dateInput, formatFBu } from "@/lib/format";
import { journeeComptable } from "@/lib/services/paiements";
import { tableauClasses, tableauRecettes, type Regroupement } from "@/lib/services/rapports";
import { BoutonsExport, TableauDonnees } from "@/components/tableau-donnees";
import { Carte, EnTete } from "@/components/ui";

const GROUPES: Record<Regroupement, string> = { jour: "Par jour", classe: "Par classe", mode: "Par mode de paiement", frais: "Par type de frais" };
const JOUR = /^\d{4}-\d{2}-\d{2}$/;

export default async function PageRapports({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await exigerPermission("rapports");
  const sp = await searchParams;
  const auj = journeeComptable();
  const debutMois = dateInput(new Date(Date.UTC(auj.getUTCFullYear(), auj.getUTCMonth(), 1)));
  const du = JOUR.test(sp.du ?? "") ? sp.du! : debutMois;
  const au = JOUR.test(sp.au ?? "") ? sp.au! : dateInput(auj);
  const groupe: Regroupement = sp.groupe && sp.groupe in GROUPES ? (sp.groupe as Regroupement) : "jour";

  const annee = await anneeActive(u.etablissementId);
  const [recettes, classes] = await Promise.all([
    tableauRecettes(u.etablissementId, du, au, groupe),
    annee ? tableauClasses(u.etablissementId, annee) : null,
  ]);
  const raccourcis = [
    { libelle: "Aujourd'hui", du: dateInput(auj), au: dateInput(auj) },
    { libelle: "Ce mois", du: debutMois, au: dateInput(auj) },
    ...(annee ? [{ libelle: "Année scolaire", du: dateInput(annee.dateDebut), au: dateInput(auj) }] : []),
  ];

  return (
    <div className="space-y-4">
      <EnTete titre="Rapports" />
      {classes && (
        <div className="stats stats-vertical w-full bg-base-100 shadow-sm md:stats-horizontal">
          <div className="stat py-3"><div className="stat-title">Attendu ({annee?.libelle})</div><div className="stat-value text-xl">{formatFBu(classes.totaux!.du as number)}</div></div>
          <div className="stat py-3"><div className="stat-title">Encaissé</div><div className="stat-value text-xl text-success">{formatFBu(classes.totaux!.paye as number)}</div></div>
          <div className="stat py-3"><div className="stat-title">Reste à recouvrer</div><div className="stat-value text-xl text-error">{formatFBu(classes.totaux!.reste as number)}</div></div>
          <div className="stat py-3"><div className="stat-title">Taux de recouvrement</div><div className="stat-value text-xl">{String(classes.totaux!.taux)} %</div></div>
        </div>
      )}

      <Carte titre="Recettes">
        <form className="flex flex-wrap items-end gap-2">
          <label className="text-sm">Du <input type="date" name="du" defaultValue={du} className="input input-sm" /></label>
          <label className="text-sm">au <input type="date" name="au" defaultValue={au} className="input input-sm" /></label>
          <select name="groupe" defaultValue={groupe} className="select select-sm w-auto">
            {Object.entries(GROUPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <button className="btn btn-sm">Afficher</button>
          <span className="flex-1" />
          <BoutonsExport rapport="recettes" params={{ du, au, groupe }} />
        </form>
        <div className="flex flex-wrap gap-1">
          {raccourcis.map((r) => <Link key={r.libelle} className="btn btn-ghost btn-xs" href={`/rapports?du=${r.du}&au=${r.au}&groupe=${groupe}`}>{r.libelle}</Link>)}
        </div>
        <p className="text-sm opacity-70">{recettes.sousTitre}</p>
        <TableauDonnees t={recettes} vide="Aucun encaissement sur la période." />
      </Carte>

      {classes && (
        <Carte titre="Taux de recouvrement par classe">
          <div className="flex justify-end"><BoutonsExport rapport="classes" params={{}} /></div>
          <TableauDonnees t={classes} />
        </Carte>
      )}
    </div>
  );
}
