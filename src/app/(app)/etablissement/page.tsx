import { exigerPermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { dateInput, formatDate } from "@/lib/format";
import { Formulaire } from "@/components/formulaire";
import { Carte, Champ, EnTete } from "@/components/ui";
import {
  activerAnnee, ajouterClasse, ajouterCycle, ajouterSection, ajouterTypeFrais,
  basculerTypeFrais, creerAnnee, majEtablissement, majPeriode,
} from "./actions";

export default async function PageEtablissement() {
  const u = await exigerPermission("etablissement");
  const etablissementId = u.etablissementId;
  const [etab, annees, cycles, sections, types] = await Promise.all([
    prisma.etablissement.findUniqueOrThrow({ where: { id: etablissementId } }),
    prisma.anneeScolaire.findMany({
      where: { etablissementId },
      orderBy: { dateDebut: "desc" },
      include: {
        periodes: { orderBy: { numero: "asc" } },
        classes: { orderBy: [{ niveau: "asc" }, { nom: "asc" }], include: { cycle: true, section: true, _count: { select: { inscriptions: true } } } },
      },
    }),
    prisma.cycle.findMany({ where: { etablissementId }, orderBy: { ordre: "asc" } }),
    prisma.section.findMany({ where: { etablissementId }, orderBy: { nom: "asc" } }),
    prisma.typeFrais.findMany({ where: { etablissementId }, orderBy: { ordre: "asc" } }),
  ]);
  const active = annees.find((a) => a.active);

  return (
    <div className="space-y-4">
      <EnTete titre="Établissement" sousTitre={`Code des reçus : ${etab.code}`} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Carte titre="Informations">
          <Formulaire action={majEtablissement}>
            <Champ libelle="Nom"><input name="nom" className="input w-full" defaultValue={etab.nom} required /></Champ>
            <Champ libelle="Adresse"><input name="adresse" className="input w-full" defaultValue={etab.adresse ?? ""} /></Champ>
            <div className="grid grid-cols-2 gap-2">
              <Champ libelle="Téléphone"><input name="telephone" className="input w-full" defaultValue={etab.telephone ?? ""} /></Champ>
              <Champ libelle="Email"><input name="email" type="email" className="input w-full" defaultValue={etab.email ?? ""} /></Champ>
            </div>
          </Formulaire>
        </Carte>

        <Carte titre="Années scolaires">
          <ul className="space-y-2">
            {annees.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2">
                <span>
                  {a.libelle} <span className="text-xs opacity-60">({formatDate(a.dateDebut)} – {formatDate(a.dateFin)})</span>
                </span>
                {a.active ? (
                  <span className="badge badge-success">active</span>
                ) : (
                  <Formulaire action={activerAnnee.bind(null, a.id)} bouton="Activer" boutonClasse="btn btn-xs" className="flex items-center gap-2" />
                )}
              </li>
            ))}
          </ul>
          <div className="divider my-1">Nouvelle année</div>
          <Formulaire action={creerAnnee} bouton="Créer l'année" reinitialiser>
            <div className="grid grid-cols-3 gap-2">
              <Champ libelle="Libellé"><input name="libelle" className="input w-full" placeholder="2027-2028" required /></Champ>
              <Champ libelle="Début"><input name="dateDebut" type="date" className="input w-full" required /></Champ>
              <Champ libelle="Fin"><input name="dateFin" type="date" className="input w-full" required /></Champ>
            </div>
          </Formulaire>
        </Carte>
      </div>

      {active && (
        <>
          <Carte titre={`Trimestres ${active.libelle}`}>
            <p className="text-sm opacity-70">Une période clôturée n&apos;accepte plus aucun paiement sur ses frais.</p>
            <div className="grid gap-3 md:grid-cols-3">
              {active.periodes.map((p) => (
                <Formulaire key={p.id} action={majPeriode.bind(null, p.id)} className="space-y-2 rounded-box border border-base-300 p-3" boutonClasse="btn btn-sm">
                  <Champ libelle="Libellé"><input name="libelle" className="input input-sm w-full" defaultValue={p.libelle} /></Champ>
                  <div className="grid grid-cols-2 gap-2">
                    <Champ libelle="Début"><input name="dateDebut" type="date" className="input input-sm w-full" defaultValue={dateInput(p.dateDebut)} /></Champ>
                    <Champ libelle="Fin"><input name="dateFin" type="date" className="input input-sm w-full" defaultValue={dateInput(p.dateFin)} /></Champ>
                  </div>
                  <label className="label text-sm"><input type="checkbox" name="cloturee" className="checkbox checkbox-sm" defaultChecked={p.cloturee} /> Clôturée</label>
                </Formulaire>
              ))}
            </div>
          </Carte>

          <Carte titre={`Classes ${active.libelle}`}>
            <div className="overflow-x-auto">
              <table className="table table-sm">
                <thead><tr><th>Classe</th><th>Cycle</th><th>Section</th><th className="text-right">Élèves</th></tr></thead>
                <tbody>
                  {active.classes.map((c) => (
                    <tr key={c.id}><td className="font-medium">{c.nom}</td><td>{c.cycle?.nom ?? "–"}</td><td>{c.section?.nom ?? "–"}</td><td className="text-right">{c._count.inscriptions}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Formulaire action={ajouterClasse.bind(null, active.id)} bouton="Ajouter la classe" reinitialiser className="grid items-end gap-2 md:grid-cols-5">
              <Champ libelle="Nom"><input name="nom" className="input w-full" placeholder="7e A" required /></Champ>
              <Champ libelle="Niveau (tri)"><input name="niveau" type="number" className="input w-full" /></Champ>
              <Champ libelle="Cycle">
                <select name="cycleId" className="select w-full"><option value="">–</option>{cycles.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</select>
              </Champ>
              <Champ libelle="Section">
                <select name="sectionId" className="select w-full"><option value="">–</option>{sections.map((s) => <option key={s.id} value={s.id}>{s.nom}</option>)}</select>
              </Champ>
            </Formulaire>
          </Carte>
        </>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Carte titre="Cycles">
          <ul className="list-inside list-disc text-sm">{cycles.map((c) => <li key={c.id}>{c.nom}</li>)}</ul>
          <Formulaire action={ajouterCycle} bouton="Ajouter" boutonClasse="btn btn-sm" reinitialiser className="flex items-end gap-2">
            <input name="nom" className="input input-sm w-full" placeholder="Fondamental" required />
          </Formulaire>
        </Carte>
        <Carte titre="Sections">
          <ul className="list-inside list-disc text-sm">{sections.map((s) => <li key={s.id}>{s.nom}</li>)}</ul>
          <Formulaire action={ajouterSection} bouton="Ajouter" boutonClasse="btn btn-sm" reinitialiser className="flex items-end gap-2">
            <input name="nom" className="input input-sm w-full" placeholder="Scientifique" required />
          </Formulaire>
        </Carte>
        <Carte titre="Types de frais">
          <ul className="space-y-1 text-sm">
            {types.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-2">
                <span className={t.actif ? "" : "line-through opacity-50"}>
                  {t.libelle} {!t.obligatoire && <span className="badge badge-ghost badge-xs">optionnel</span>}
                </span>
                <Formulaire action={basculerTypeFrais.bind(null, t.id)} bouton={t.actif ? "Désactiver" : "Activer"} boutonClasse="btn btn-ghost btn-xs" className="flex" />
              </li>
            ))}
          </ul>
          <Formulaire action={ajouterTypeFrais} bouton="Ajouter" boutonClasse="btn btn-sm" reinitialiser className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <input name="code" className="input input-sm w-full uppercase" placeholder="CODE" required />
              <input name="libelle" className="input input-sm w-full" placeholder="Libellé" required />
            </div>
            <label className="label text-sm"><input type="checkbox" name="obligatoire" className="checkbox checkbox-sm" defaultChecked /> Obligatoire</label>
          </Formulaire>
        </Carte>
      </div>
    </div>
  );
}
