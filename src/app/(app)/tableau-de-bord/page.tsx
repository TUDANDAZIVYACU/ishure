import Link from "next/link";
import { redirect } from "next/navigation";
import { exigerPermission, exigerUtilisateur } from "@/lib/auth";
import { peut } from "@/lib/roles";
import { prisma } from "@/lib/prisma";
import { formatFBu } from "@/lib/format";
import { journeeComptable } from "@/lib/services/paiements";

export default async function TableauDeBord() {
  const courant = await exigerUtilisateur();
  if (courant.role === "PARENT") redirect("/mon-espace");
  const u = await exigerPermission("tableauDeBord");
  const etablissementId = u.etablissementId;

  const annee = await prisma.anneeScolaire.findFirst({ where: { etablissementId, active: true } });

  // Début de la journée à Bujumbura (UTC+2).
  const debutJour = new Date(journeeComptable().getTime() - 2 * 3600_000);

  const [nbEleves, encaisseJour, du, paye, reductionsEnAttente] = await Promise.all([
    prisma.eleve.count({ where: { etablissementId, statut: "ACTIF" } }),
    prisma.paiement.aggregate({
      where: { etablissementId, date: { gte: debutJour } },
      _sum: { montant: true },
    }),
    annee
      ? prisma.echeance.aggregate({
          where: { inscription: { anneeId: annee.id } },
          _sum: { montantDu: true, montantRemise: true },
        })
      : null,
    annee
      ? prisma.imputation.aggregate({
          where: { echeance: { inscription: { anneeId: annee.id } } },
          _sum: { montant: true },
        })
      : null,
    peut(u.role, "reductionsValidation")
      ? prisma.reduction.count({ where: { statut: "EN_ATTENTE", inscription: { eleve: { etablissementId } } } })
      : 0,
  ]);

  const totalDu = (du?._sum.montantDu ?? 0) - (du?._sum.montantRemise ?? 0);
  const totalPaye = paye?._sum.montant ?? 0;
  const taux = totalDu > 0 ? Math.round((totalPaye / totalDu) * 100) : 0;

  const tuiles = [
    { titre: "Élèves actifs", valeur: nbEleves.toLocaleString("fr-FR") },
    { titre: "Encaissé aujourd'hui", valeur: formatFBu(encaisseJour._sum.montant ?? 0) },
    { titre: "Reste à recouvrer", valeur: formatFBu(Math.max(totalDu - totalPaye, 0)) },
    { titre: "Taux de recouvrement", valeur: `${taux} %` },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Tableau de bord</h1>
        <p className="opacity-70">Année scolaire {annee?.libelle ?? "non définie"}</p>
      </div>
      {reductionsEnAttente > 0 && (
        <div role="alert" className="alert alert-warning alert-soft">
          {reductionsEnAttente} réduction(s) en attente de validation. <Link href="/reductions" className="link">Voir</Link>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {peut(u.role, "paiements") && <Link href="/paiements/nouveau" className="btn btn-primary">Encaisser un paiement</Link>}
        {peut(u.role, "eleves") && <Link href="/eleves/nouveau" className="btn">Nouvel élève</Link>}
      </div>
      <div className="stats stats-vertical w-full bg-base-100 shadow md:stats-horizontal">
        {tuiles.map((t) => (
          <div key={t.titre} className="stat">
            <div className="stat-title">{t.titre}</div>
            <div className="stat-value text-2xl">{t.valeur}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
