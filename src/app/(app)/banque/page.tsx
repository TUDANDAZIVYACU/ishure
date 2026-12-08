import Link from "next/link";
import { exigerPermission } from "@/lib/auth";
import { formatDate, formatFBu } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { candidats } from "@/lib/services/banque";
import { Formulaire } from "@/components/formulaire";
import { Carte, Champ, EnTete, Vide } from "@/components/ui";
import { ajouterCompte, delierMouvement, importer, lierManuel, rapprocherAuto } from "./actions";

export default async function PageBanque({ searchParams }: { searchParams: Promise<{ compte?: string; vue?: string }> }) {
  const u = await exigerPermission("banque");
  const sp = await searchParams;
  const comptes = await prisma.compteBancaire.findMany({ where: { etablissementId: u.etablissementId, actif: true }, orderBy: { banque: "asc" } });
  const compte = comptes.find((c) => c.id === sp.compte) ?? comptes[0];
  const vue = sp.vue === "rapproches" ? "rapproches" : "a-rapprocher";

  const [mouvements, nonRetrouves] = compte
    ? await Promise.all([
        prisma.mouvementBancaire.findMany({
          where: { compteId: compte.id, paiementId: vue === "rapproches" ? { not: null } : null },
          orderBy: { date: "desc" }, take: 200,
          include: { paiement: { include: { recu: true, inscription: { include: { eleve: true } } } } },
        }),
        prisma.paiement.findMany({
          where: { etablissementId: u.etablissementId, mode: "BANQUE", statut: "VALIDE", rapprochement: null },
          orderBy: { date: "asc" }, take: 200, include: { recu: true, inscription: { include: { eleve: true } } },
        }),
      ])
    : [[], []];
  const propositions = vue === "a-rapprocher"
    ? await Promise.all(mouvements.map((m) => (m.montant > 0 ? candidats(u.etablissementId, m) : Promise.resolve([]))))
    : [];

  return (
    <div className="space-y-4">
      <EnTete titre="Rapprochement bancaire" sousTitre="Importez le relevé de la banque : chaque versement est apparié au paiement « Banque » saisi à la caisse." />

      {comptes.length > 0 && (
        <div role="tablist" className="tabs tabs-box w-fit">
          {comptes.map((c) => <Link key={c.id} role="tab" href={`/banque?compte=${c.id}`} className={`tab ${c.id === compte?.id ? "tab-active" : ""}`}>{c.banque} {c.numero}</Link>)}
        </div>
      )}

      {compte && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Carte titre="Importer un relevé (CSV)">
            <p className="text-xs opacity-70">Colonnes : date ; libellé ; montant ; référence. Export Excel « CSV (point-virgule) » accepté.</p>
            <Formulaire key={compte.id} action={importer.bind(null, compte.id)} bouton="Importer et rapprocher" reinitialiser>
              <input type="file" name="fichier" accept=".csv,.txt,text/csv" className="file-input file-input-sm w-full" />
              <textarea name="texte" rows={3} className="textarea textarea-sm w-full font-mono" placeholder={"ou collez ici :\n05/12/2026;VERSEMENT NDAYISHIMIYE;150000;BD-889"} />
            </Formulaire>
          </Carte>
          <Carte titre="Situation">
            <p className="text-sm">{nonRetrouves.length} paiement(s) « Banque » saisis à la caisse et pas encore retrouvés sur un relevé.</p>
            <Formulaire key={`a${compte.id}`} action={rapprocherAuto.bind(null, compte.id)} bouton="Relancer le rapprochement automatique" boutonClasse="btn btn-sm" />
          </Carte>
        </div>
      )}

      {compte && (
        <Carte titre="Mouvements du relevé">
          <div role="tablist" className="tabs tabs-border">
            <Link role="tab" href={`/banque?compte=${compte.id}`} className={`tab ${vue === "a-rapprocher" ? "tab-active" : ""}`}>À rapprocher</Link>
            <Link role="tab" href={`/banque?compte=${compte.id}&vue=rapproches`} className={`tab ${vue === "rapproches" ? "tab-active" : ""}`}>Rapprochés</Link>
          </div>
          {mouvements.length === 0 ? <Vide>{vue === "rapproches" ? "Aucun mouvement rapproché." : "Tout est rapproché."}</Vide> : (
            <div className="overflow-x-auto">
              <table className="table table-sm">
                <thead><tr><th>Date</th><th>Libellé</th><th>Réf.</th><th className="text-right">Montant</th><th>{vue === "rapproches" ? "Paiement" : "Rapprocher avec"}</th></tr></thead>
                <tbody>
                  {mouvements.map((m, i) => (
                    <tr key={m.id}>
                      <td className="whitespace-nowrap">{formatDate(m.date)}</td>
                      <td className="max-w-xs truncate">{m.libelle}</td>
                      <td className="font-mono text-xs">{m.reference ?? "–"}</td>
                      <td className={`text-right whitespace-nowrap ${m.montant < 0 ? "text-error" : ""}`}>{formatFBu(m.montant)}</td>
                      <td>
                        {m.paiement ? (
                          <div className="flex items-center gap-2 text-xs">
                            <Link className="link" href={`/paiements/${m.paiement.id}`}>{m.paiement.recu?.numero}</Link> {m.paiement.inscription.eleve.nom} {m.paiement.inscription.eleve.prenom}
                            <Formulaire action={delierMouvement.bind(null, m.id)} bouton="Délier" boutonClasse="btn btn-ghost btn-xs" className="flex" />
                          </div>
                        ) : m.montant <= 0 ? <span className="text-xs opacity-60">débit (frais, retrait)</span>
                          : propositions[i]?.length ? (
                          <Formulaire action={lierManuel.bind(null, m.id)} bouton="Lier" boutonClasse="btn btn-xs" className="flex items-center gap-1">
                            <select name="paiementId" className="select select-xs w-56">
                              {propositions[i].map((p) => <option key={p.id} value={p.id}>{p.recu?.numero} · {p.inscription.eleve.nom} · {formatDate(p.date)}{p.reference ? ` · ${p.reference}` : ""}</option>)}
                            </select>
                          </Formulaire>
                        ) : <span className="text-xs text-warning">aucun paiement correspondant</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Carte>
      )}

      {compte && nonRetrouves.length > 0 && (
        <Carte titre="Paiements « Banque » non retrouvés sur un relevé">
          <ul className="text-sm">
            {nonRetrouves.map((p) => (
              <li key={p.id}>{formatDate(p.date)} · <Link className="link" href={`/paiements/${p.id}`}>{p.recu?.numero}</Link> · {p.inscription.eleve.nom} {p.inscription.eleve.prenom} · {formatFBu(p.montant)}{p.reference && ` · réf. ${p.reference}`}</li>
            ))}
          </ul>
        </Carte>
      )}

      <Carte titre="Ajouter un compte bancaire">
        <Formulaire action={ajouterCompte} bouton="Ajouter" boutonClasse="btn btn-sm" reinitialiser className="grid items-end gap-2 md:grid-cols-4">
          <Champ libelle="Banque"><input name="banque" className="input input-sm w-full" placeholder="BANCOBU, BCB, KCB..." required /></Champ>
          <Champ libelle="N° de compte"><input name="numero" className="input input-sm w-full" required /></Champ>
          <Champ libelle="Libellé"><input name="libelle" className="input input-sm w-full" /></Champ>
        </Formulaire>
      </Carte>
    </div>
  );
}
