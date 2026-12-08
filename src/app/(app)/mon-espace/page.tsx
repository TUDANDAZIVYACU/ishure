import { exigerPermission } from "@/lib/auth";
import { anneeActive } from "@/lib/annee";
import { formatDate, formatFBu, LIBELLES_MODES } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { situationInscription } from "@/lib/services/frais";
import { elevesDuParent } from "@/lib/services/parents";
import { ResumeSolde, TableauSituation } from "@/components/situation";
import { Carte, EnTete, Vide } from "@/components/ui";

export default async function MonEspace() {
  const u = await exigerPermission("portailParent");
  const ids = await elevesDuParent(u);
  const annee = await anneeActive(u.etablissementId);
  const inscriptions = annee
    ? await prisma.inscription.findMany({
        where: { eleveId: { in: ids }, anneeId: annee.id },
        include: { eleve: true, classe: true, paiements: { where: { statut: { not: "CONTREPASSATION" } }, include: { recu: true }, orderBy: { date: "desc" } } },
        orderBy: { eleve: { prenom: "asc" } },
      })
    : [];
  const situations = await Promise.all(inscriptions.map((i) => situationInscription(i.id)));

  return (
    <div className="space-y-6">
      <EnTete titre="Mon espace parent" sousTitre={`${u.etablissement.nom}${annee ? ` · année ${annee.libelle}` : ""}`} />
      {inscriptions.length === 0 && <Carte><Vide>Aucun enfant rattaché à votre compte. Contactez le secrétariat de l&apos;établissement.</Vide></Carte>}
      {inscriptions.map((ins, i) => (
        <section key={ins.id} className="space-y-3">
          <h2 className="text-xl font-semibold">{ins.eleve.prenom} {ins.eleve.nom} <span className="text-base font-normal opacity-60">· {ins.classe.nom}</span></h2>
          <ResumeSolde s={situations[i]} />
          <Carte titre="Frais de l'année"><TableauSituation s={situations[i]} /></Carte>
          <Carte titre="Paiements et reçus">
            {ins.paiements.length === 0 ? <Vide>Aucun paiement.</Vide> : (
              <ul className="divide-y divide-base-200">
                {ins.paiements.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span>{formatDate(p.date)} · {LIBELLES_MODES[p.mode]} · <b>{formatFBu(p.montant)}</b> {p.statut === "ANNULE" && <span className="badge badge-error badge-soft badge-xs">annulé</span>}</span>
                    {p.recu && <a className="btn btn-xs" href={`/recus/${p.recu.id}/pdf`} target="_blank" rel="noopener">Reçu {p.recu.numero}</a>}
                  </li>
                ))}
              </ul>
            )}
          </Carte>
        </section>
      ))}
    </div>
  );
}
