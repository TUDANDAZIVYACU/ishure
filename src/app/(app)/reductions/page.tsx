import Link from "next/link";
import { exigerPermission } from "@/lib/auth";
import { formatDate, formatFBu } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { Formulaire } from "@/components/formulaire";
import { Carte, EnTete, Vide } from "@/components/ui";
import { deciderReduction } from "../eleves/actions";

export default async function PageReductions() {
  const u = await exigerPermission("reductionsValidation");
  const demandes = await prisma.reduction.findMany({
    where: { statut: "EN_ATTENTE", inscription: { eleve: { etablissementId: u.etablissementId } } },
    include: { inscription: { include: { eleve: true, classe: true } }, typeFrais: true, demandePar: true },
    orderBy: { createdAt: "asc" },
  });

  return (
    <div>
      <EnTete titre="Réductions à valider" sousTitre="Fratrie, bourses et autres remises demandées par le personnel." />
      <Carte>
        {demandes.length === 0 ? <Vide>Aucune demande en attente.</Vide> : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Élève</th><th>Réduction</th><th>Motif</th><th>Demandé par</th><th /></tr></thead>
              <tbody>
                {demandes.map((r) => (
                  <tr key={r.id}>
                    <td><Link className="link" href={`/eleves/${r.inscription.eleveId}`}>{r.inscription.eleve.nom} {r.inscription.eleve.prenom}</Link><div className="text-xs opacity-60">{r.inscription.classe.nom}</div></td>
                    <td>{r.type.toLowerCase()} · {r.pourcentage != null ? `${r.pourcentage} %` : formatFBu(r.montant ?? 0)} sur {r.typeFrais?.libelle ?? "frais obligatoires"}</td>
                    <td className="text-sm">{r.motif ?? "–"}</td>
                    <td className="text-sm">{r.demandePar.nom}<div className="text-xs opacity-60">{formatDate(r.createdAt)}</div></td>
                    <td>
                      <div className="flex gap-1">
                        <Formulaire action={deciderReduction.bind(null, r.id, "VALIDEE")} bouton="Valider" boutonClasse="btn btn-success btn-xs" className="flex" />
                        <Formulaire action={deciderReduction.bind(null, r.id, "REFUSEE")} bouton="Refuser" boutonClasse="btn btn-ghost btn-xs" className="flex" />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Carte>
    </div>
  );
}
