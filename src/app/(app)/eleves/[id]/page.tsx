import Link from "next/link";
import { notFound } from "next/navigation";
import { exigerPermission } from "@/lib/auth";
import { anneeActive } from "@/lib/annee";
import { formatDate, formatFBu, LIBELLES_MODES } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { peut } from "@/lib/roles";
import { situationInscription } from "@/lib/services/frais";
import { Formulaire } from "@/components/formulaire";
import { ChampsEleve, ChampsTuteur, ChoixClasse } from "@/components/champs-eleve";
import { ResumeSolde, TableauSituation } from "@/components/situation";
import { Carte, Champ, EnTete } from "@/components/ui";
import {
  ajouterService, ajouterTuteur, changerClasse, changerStatut, deciderReduction,
  demanderReduction, donnerAccesPortail, inscrireEleve, modifierEleve,
} from "../actions";
import { relancerEleve } from "../../relances/actions";

const LIBELLES_REDUCTION = { FRATRIE: "Fratrie", BOURSE: "Bourse", AUTRE: "Autre" } as const;
const STATUTS_REDUCTION = { EN_ATTENTE: "badge-warning", VALIDEE: "badge-success", REFUSEE: "badge-error" } as const;

export default async function FicheEleve({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigerPermission("elevesConsultation");
  const { id } = await params;
  const eleve = await prisma.eleve.findFirst({
    where: { id, etablissementId: u.etablissementId },
    include: { tuteurs: { include: { tuteur: true }, orderBy: { principal: "desc" } } },
  });
  if (!eleve) notFound();

  const annee = await anneeActive(u.etablissementId);
  const inscription = annee
    ? await prisma.inscription.findUnique({
        where: { eleveId_anneeId: { eleveId: id, anneeId: annee.id } },
        include: {
          classe: true,
          reductions: { include: { typeFrais: true, demandePar: true }, orderBy: { createdAt: "desc" } },
          paiements: { include: { recu: true }, orderBy: { date: "desc" } },
        },
      })
    : null;
  const [situation, classes, optionnels, types, modeles] = await Promise.all([
    inscription ? situationInscription(inscription.id) : null,
    annee ? prisma.classe.findMany({ where: { anneeId: annee.id }, orderBy: [{ niveau: "asc" }, { nom: "asc" }] }) : [],
    prisma.typeFrais.findMany({ where: { etablissementId: u.etablissementId, obligatoire: false, actif: true }, orderBy: { ordre: "asc" } }),
    prisma.typeFrais.findMany({ where: { etablissementId: u.etablissementId, actif: true }, orderBy: { ordre: "asc" } }),
    peut(u.role, "relances") ? prisma.modeleRelance.findMany({ where: { etablissementId: u.etablissementId }, orderBy: { nom: "asc" } }) : [],
  ]);

  const peutModifier = peut(u.role, "eleves");
  const servicesPris = new Set(situation?.lignes.map((l) => l.typeFraisId));

  return (
    <div className="space-y-4">
      <EnTete
        titre={`${eleve.nom} ${eleve.prenom}`}
        sousTitre={<>Matricule {eleve.matricule} · {inscription ? `${inscription.classe.nom} (${annee?.libelle})` : "non inscrit cette année"} {eleve.statut === "SORTI" && <span className="badge badge-sm">sorti</span>}</>}
        actions={inscription && peut(u.role, "paiements") && eleve.statut === "ACTIF" && (
          <Link href={`/paiements/nouveau?inscription=${inscription.id}`} className="btn btn-primary">Encaisser un paiement</Link>
        )}
      />

      {situation && <ResumeSolde s={situation} />}

      {inscription && situation && situation.soldeNet > 0 && modeles.length > 0 && (
        <Formulaire action={relancerEleve.bind(null, inscription.id)} bouton="Relancer le parent" boutonClasse="btn btn-sm" className="flex flex-wrap items-center gap-2"
          confirmation="Envoyer une relance au parent principal ?">
          <select name="modeleId" className="select select-sm w-auto">{modeles.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}</select>
        </Formulaire>
      )}

      {inscription && situation && (
        <Carte titre="Frais de l'année">
          <TableauSituation s={situation} />
          {peutModifier && (
            <div className="mt-2 flex flex-wrap gap-4">
              {optionnels.some((t) => !servicesPris.has(t.id)) && (
                <Formulaire action={ajouterService.bind(null, inscription.id)} bouton="Ajouter le service" boutonClasse="btn btn-sm" className="flex flex-wrap items-center gap-3 text-sm">
                  {optionnels.filter((t) => !servicesPris.has(t.id)).map((t) => (
                    <label key={t.id} className="label"><input type="checkbox" name="optionnels" value={t.id} className="checkbox checkbox-sm" /> {t.libelle}</label>
                  ))}
                </Formulaire>
              )}
              <Formulaire action={changerClasse.bind(null, inscription.id)} bouton="Changer de classe" boutonClasse="btn btn-sm" className="flex items-center gap-2"
                confirmation="Les frais sans paiement seront recalculés selon le barème de la nouvelle classe. Continuer ?">
                <select name="classeId" className="select select-sm" defaultValue={inscription.classeId}>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
                </select>
              </Formulaire>
            </div>
          )}
        </Carte>
      )}

      {!inscription && annee && peutModifier && eleve.statut === "ACTIF" && (
        <Carte titre={`Inscrire pour ${annee.libelle}`}>
          <Formulaire action={inscrireEleve.bind(null, eleve.id)} bouton="Inscrire">
            <ChoixClasse classes={classes} optionnels={optionnels} />
          </Formulaire>
        </Carte>
      )}

      {inscription && (
        <Carte titre="Paiements">
          {inscription.paiements.length === 0 ? <p className="text-sm opacity-60">Aucun paiement.</p> : (
            <div className="overflow-x-auto">
              <table className="table table-sm">
                <thead><tr><th>Date</th><th>Reçu</th><th>Mode</th><th className="text-right">Montant</th><th /></tr></thead>
                <tbody>
                  {inscription.paiements.map((p) => (
                    <tr key={p.id} className={p.statut !== "VALIDE" ? "opacity-60" : ""}>
                      <td>{formatDate(p.date)}</td>
                      <td className="font-mono text-xs">{p.recu ? <Link className="link" href={`/recus/${p.recu.id}`}>{p.recu.numero}</Link> : "–"}</td>
                      <td>{LIBELLES_MODES[p.mode]}</td>
                      <td className="text-right">{formatFBu(p.montant)}</td>
                      <td>
                        {p.statut === "ANNULE" && <span className="badge badge-error badge-soft badge-sm">annulé</span>}
                        {p.statut === "CONTREPASSATION" && <span className="badge badge-sm">contrepassation</span>}
                        {peut(u.role, "paiements") && <Link href={`/paiements/${p.id}`} className="btn btn-ghost btn-xs">Détail</Link>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Carte>
      )}

      {inscription && (
        <Carte titre="Réductions">
          {inscription.reductions.length > 0 && (
            <ul className="space-y-2 text-sm">
              {inscription.reductions.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-2">
                  <span className={`badge badge-soft badge-sm ${STATUTS_REDUCTION[r.statut]}`}>{r.statut.replace("_", " ").toLowerCase()}</span>
                  <span>
                    {LIBELLES_REDUCTION[r.type]} : {r.pourcentage != null ? `${r.pourcentage} %` : formatFBu(r.montant ?? 0)} sur {r.typeFrais?.libelle ?? "tous les frais obligatoires"}
                    {r.motif && <span className="opacity-60"> · {r.motif}</span>}
                    <span className="opacity-60"> · demandé par {r.demandePar.nom}</span>
                  </span>
                  {r.statut === "EN_ATTENTE" && peut(u.role, "reductionsValidation") && (
                    <span className="flex gap-1">
                      <Formulaire action={deciderReduction.bind(null, r.id, "VALIDEE")} bouton="Valider" boutonClasse="btn btn-success btn-xs" className="flex" />
                      <Formulaire action={deciderReduction.bind(null, r.id, "REFUSEE")} bouton="Refuser" boutonClasse="btn btn-ghost btn-xs" className="flex" />
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {peut(u.role, "reductionsDemande") && (
            <Formulaire action={demanderReduction.bind(null, inscription.id)} bouton="Demander la réduction" boutonClasse="btn btn-sm" reinitialiser className="grid items-end gap-2 md:grid-cols-6">
              <Champ libelle="Type">
                <select name="type" className="select select-sm w-full"><option value="FRATRIE">Fratrie</option><option value="BOURSE">Bourse</option><option value="AUTRE">Autre</option></select>
              </Champ>
              <Champ libelle="Sur">
                <select name="typeFraisId" className="select select-sm w-full"><option value="">Frais obligatoires</option>{types.map((t) => <option key={t.id} value={t.id}>{t.libelle}</option>)}</select>
              </Champ>
              <Champ libelle="Valeur"><input name="valeur" inputMode="numeric" className="input input-sm w-full" required /></Champ>
              <Champ libelle="Unité">
                <select name="unite" className="select select-sm w-full"><option value="PCT">%</option><option value="FBU">FBu</option></select>
              </Champ>
              <Champ libelle="Motif"><input name="motif" className="input input-sm w-full" /></Champ>
            </Formulaire>
          )}
        </Carte>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Carte titre="Parents / tuteurs">
          <ul className="space-y-1 text-sm">
            {eleve.tuteurs.map(({ tuteur: t, lien, principal }) => (
              <li key={t.id}>
                <span className="font-medium">{t.nom}</span> ({lien}) {principal && <span className="badge badge-primary badge-soft badge-xs">principal</span>}
                <div className="opacity-70">{[t.telephone, t.whatsapp && t.whatsapp !== t.telephone ? `WhatsApp ${t.whatsapp}` : null, t.email].filter(Boolean).join(" · ") || "aucun contact"}</div>
                {t.utilisateurId ? <span className="badge badge-info badge-soft badge-xs">accès portail ouvert</span>
                  : t.email && peut(u.role, "utilisateurs") && (
                    <Formulaire action={donnerAccesPortail.bind(null, t.id, eleve.id)} bouton="Ouvrir l'accès au portail parents" boutonClasse="btn btn-ghost btn-xs" className="flex flex-col items-start gap-1" />
                  )}
              </li>
            ))}
          </ul>
          {peutModifier && (
            <details className="collapse-arrow collapse border border-base-300">
              <summary className="collapse-title text-sm">Ajouter un tuteur</summary>
              <div className="collapse-content">
                <Formulaire action={ajouterTuteur.bind(null, eleve.id)} bouton="Ajouter" boutonClasse="btn btn-sm" reinitialiser>
                  <ChampsTuteur />
                  <label className="label text-sm"><input type="checkbox" name="principal" className="checkbox checkbox-sm" /> Destinataire principal des relances</label>
                </Formulaire>
              </div>
            </details>
          )}
        </Carte>

        {peutModifier && (
          <Carte titre="Fiche">
            <Formulaire action={modifierEleve.bind(null, eleve.id)} boutonClasse="btn btn-sm">
              <ChampsEleve e={eleve} />
            </Formulaire>
            <div className="divider my-1" />
            {eleve.statut === "ACTIF" ? (
              <Formulaire action={changerStatut.bind(null, eleve.id)} bouton="Marquer comme sorti" boutonClasse="btn btn-warning btn-sm" className="flex items-end gap-2" confirmation="Marquer cet élève comme sorti ?">
                <input name="motif" className="input input-sm flex-1" placeholder="Motif de sortie" required />
              </Formulaire>
            ) : (
              <div className="text-sm">Sorti le {eleve.dateSortie ? formatDate(eleve.dateSortie) : "?"} : {eleve.motifSortie}
                <Formulaire action={changerStatut.bind(null, eleve.id)} bouton="Réactiver" boutonClasse="btn btn-sm mt-2" />
              </div>
            )}
          </Carte>
        )}
      </div>
    </div>
  );
}
