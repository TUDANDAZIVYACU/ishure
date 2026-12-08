import Link from "next/link";
import { exigerPermission } from "@/lib/auth";
import { anneeActive } from "@/lib/annee";
import { lireMontant } from "@/lib/finance";
import { formatFBu } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { tableauClasses, tableauDebiteurs, tableauEcheancier } from "@/lib/services/rapports";
import { BoutonsExport, TableauDonnees } from "@/components/tableau-donnees";
import { Carte, EnTete, Vide } from "@/components/ui";

const VUES = { classes: "Par classe", debiteurs: "Débiteurs", echeancier: "Échéancier" } as const;
type Vue = keyof typeof VUES;

export default async function PageSoldes({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await exigerPermission("soldes");
  const annee = await anneeActive(u.etablissementId);
  if (!annee) return <Vide>Aucune année scolaire active.</Vide>;
  const sp = await searchParams;
  const vue: Vue = sp.vue && sp.vue in VUES ? (sp.vue as Vue) : "classes";
  const classeId = sp.classe || undefined;
  const min = sp.min;
  const echus = sp.echus === "1";

  const classes = await prisma.classe.findMany({ where: { anneeId: annee.id }, orderBy: [{ niveau: "asc" }, { nom: "asc" }] });
  const t =
    vue === "classes" ? await tableauClasses(u.etablissementId, annee)
    : vue === "echeancier" ? await tableauEcheancier(u.etablissementId, annee, classeId)
    : await tableauDebiteurs(u.etablissementId, annee, { classeId, minimum: lireMontant(min) ?? 1, echusSeulement: echus });

  const totalReste = vue === "debiteurs" ? (t.totaux?.soldeNet as number) : vue === "classes" ? (t.totaux?.reste as number) : null;

  return (
    <div className="space-y-4">
      <EnTete
        titre="Soldes et impayés"
        sousTitre={`Année ${annee.libelle}${totalReste != null ? ` · reste à recouvrer ${formatFBu(totalReste)}` : ""}`}
        actions={<BoutonsExport rapport={vue} params={{ classe: classeId, min, echus: echus ? "1" : undefined }} />}
      />
      <div role="tablist" className="tabs tabs-box w-fit">
        {(Object.keys(VUES) as Vue[]).map((v) => (
          <Link key={v} role="tab" href={`/soldes?vue=${v}`} className={`tab ${v === vue ? "tab-active" : ""}`}>{VUES[v]}</Link>
        ))}
      </div>
      <Carte titre={t.titre}>
        {vue !== "classes" && (
          <form className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="vue" value={vue} />
            <select name="classe" defaultValue={classeId ?? ""} className="select select-sm w-auto">
              <option value="">Toutes les classes</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
            </select>
            {vue === "debiteurs" && (
              <>
                <input name="min" defaultValue={min} inputMode="numeric" placeholder="Montant minimum" className="input input-sm w-40" />
                <label className="label text-sm"><input type="checkbox" name="echus" value="1" defaultChecked={echus} className="checkbox checkbox-sm" /> Échéances dépassées seulement</label>
              </>
            )}
            <button className="btn btn-sm">Filtrer</button>
          </form>
        )}
        {t.sousTitre && <p className="text-sm opacity-70">{t.sousTitre}</p>}
        <TableauDonnees t={t} vide={vue === "debiteurs" ? "Aucun débiteur : tout est à jour." : "Aucune donnée."} />
      </Carte>
    </div>
  );
}
