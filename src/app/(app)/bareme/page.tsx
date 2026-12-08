import Link from "next/link";
import { exigerPermission } from "@/lib/auth";
import { anneeActive } from "@/lib/annee";
import { formatFBu } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { Formulaire } from "@/components/formulaire";
import { Carte, EnTete, Vide } from "@/components/ui";
import { appliquerBareme, copierBareme, enregistrerBareme } from "./actions";

export default async function PageBareme({ searchParams }: { searchParams: Promise<{ classe?: string }> }) {
  const u = await exigerPermission("bareme");
  const annee = await anneeActive(u.etablissementId);
  if (!annee) return <Vide>Aucune année scolaire active.</Vide>;

  const [classes, types] = await Promise.all([
    prisma.classe.findMany({ where: { anneeId: annee.id }, orderBy: [{ niveau: "asc" }, { nom: "asc" }], include: { baremes: { select: { montant: true } } } }),
    prisma.typeFrais.findMany({ where: { etablissementId: u.etablissementId, actif: true }, orderBy: { ordre: "asc" } }),
  ]);
  if (!classes.length) {
    return <Carte titre="Barème des frais"><p>Créez d&apos;abord les classes.</p><Link href="/etablissement" className="btn btn-sm w-fit">Établissement</Link></Carte>;
  }

  const { classe: classeParam } = await searchParams;
  const classe = classes.find((c) => c.id === classeParam) ?? classes[0];
  const baremes = await prisma.bareme.findMany({ where: { classeId: classe.id } });
  const valeur = (t: string, p: string | null) => baremes.find((b) => b.typeFraisId === t && b.periodeId === p)?.montant;
  const colonnes = [{ id: null as string | null, libelle: "Annuel / unique" }, ...annee.periodes.map((p) => ({ id: p.id as string | null, libelle: p.libelle }))];
  const totalObligatoire = baremes.filter((b) => types.find((t) => t.id === b.typeFraisId)?.obligatoire).reduce((s, b) => s + b.montant, 0);

  return (
    <div className="space-y-4">
      <EnTete titre="Barème des frais" sousTitre={`Année ${annee.libelle} · montants en FBu`} />
      <div role="tablist" className="tabs tabs-box flex-wrap">
        {classes.map((c) => (
          <Link key={c.id} role="tab" href={`/bareme?classe=${c.id}`} className={`tab ${c.id === classe.id ? "tab-active" : ""}`}>
            {c.nom}{c.baremes.length === 0 && " ⚠"}
          </Link>
        ))}
      </div>

      <Carte titre={`Classe ${classe.nom}`}>
        <p className="text-sm opacity-70">
          Saisissez le montant par trimestre (minerval, cantine...) ou en une fois (inscription, uniforme). Total des frais obligatoires : <b>{formatFBu(totalObligatoire)}</b>
        </p>
        <Formulaire key={classe.id} action={enregistrerBareme.bind(null, classe.id)} bouton="Enregistrer le barème">
          <div className="overflow-x-auto">
            <table className="table table-sm">
              <thead><tr><th>Frais</th>{colonnes.map((c) => <th key={c.id ?? "a"}>{c.libelle}</th>)}</tr></thead>
              <tbody>
                {types.map((t) => (
                  <tr key={t.id}>
                    <td className="whitespace-nowrap">{t.libelle} {!t.obligatoire && <span className="badge badge-ghost badge-xs">optionnel</span>}</td>
                    {colonnes.map((c) => (
                      <td key={c.id ?? "a"}>
                        <input name={`m_${t.id}_${c.id ?? "ANNUEL"}`} inputMode="numeric" className="input input-sm w-32" defaultValue={valeur(t.id, c.id) ?? ""} placeholder="0" />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Formulaire>
      </Carte>

      <div className="grid gap-4 lg:grid-cols-2">
        <Carte titre="Appliquer aux élèves inscrits">
          <p className="text-sm opacity-70">Ajoute les frais manquants aux élèves de {classe.nom}. Les lignes déjà payées ne sont jamais modifiées.</p>
          <Formulaire key={`a${classe.id}`} action={appliquerBareme.bind(null, classe.id)} bouton="Appliquer" boutonClasse="btn btn-sm">
            <label className="label text-sm"><input type="checkbox" name="majMontants" className="checkbox checkbox-sm" /> Mettre aussi à jour les montants des lignes sans paiement</label>
          </Formulaire>
        </Carte>
        <Carte titre="Copier ce barème vers">
          <Formulaire key={`c${classe.id}`} action={copierBareme.bind(null, classe.id)} bouton="Copier" boutonClasse="btn btn-sm" confirmation="Le barème des classes cochées sera remplacé. Continuer ?">
            <div className="flex flex-wrap gap-3">
              {classes.filter((c) => c.id !== classe.id).map((c) => (
                <label key={c.id} className="label text-sm"><input type="checkbox" name="cibles" value={c.id} className="checkbox checkbox-sm" /> {c.nom}</label>
              ))}
            </div>
          </Formulaire>
        </Carte>
      </div>
    </div>
  );
}
