import { exigerPermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatFBu } from "@/lib/format";

export default async function TableauDeBord() {
  const u = await exigerPermission("tableauDeBord");
  const etablissementId = u.etablissementId;

  const annee = await prisma.anneeScolaire.findFirst({ where: { etablissementId, active: true } });

  const debutJour = new Date();
  debutJour.setHours(0, 0, 0, 0);

  const [nbEleves, encaisseJour, du, paye] = await Promise.all([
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
