import { exigerPermission } from "@/lib/auth";
import { anneeActive } from "@/lib/annee";
import { lireMontant } from "@/lib/finance";
import { formatFBu } from "@/lib/format";
import { canauxDisponibles } from "@/lib/messagerie/fournisseurs";
import { VARIABLES } from "@/lib/messagerie/modeles";
import { prisma } from "@/lib/prisma";
import { tableauDebiteurs } from "@/lib/services/rapports";
import { MAX_PAR_ENVOI } from "@/lib/services/relances";
import { Formulaire } from "@/components/formulaire";
import { Carte, Champ, EnTete, Vide } from "@/components/ui";
import { creerModelesParDefaut, enregistrerModele, relancerDebiteurs } from "./actions";

const CANAUX = { SMS: "SMS", WHATSAPP: "WhatsApp", EMAIL: "Email" } as const;
const STATUTS = { EN_ATTENTE: "badge-ghost", ENVOYEE: "badge-success", ECHEC: "badge-error" } as const;

export default async function PageRelances({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await exigerPermission("relances");
  const sp = await searchParams;
  const annee = await anneeActive(u.etablissementId);
  const dispo = canauxDisponibles();
  const [modeles, classes, historique] = await Promise.all([
    prisma.modeleRelance.findMany({ where: { etablissementId: u.etablissementId }, orderBy: { nom: "asc" } }),
    annee ? prisma.classe.findMany({ where: { anneeId: annee.id }, orderBy: [{ niveau: "asc" }, { nom: "asc" }] }) : [],
    prisma.relance.findMany({
      where: { etablissementId: u.etablissementId }, orderBy: { createdAt: "desc" }, take: 100,
      include: { inscription: { include: { eleve: true } }, envoyePar: true },
    }),
  ]);
  const filtres = { classe: sp.classe ?? "", min: sp.min ?? "", echus: sp.echus === "1" ? "1" : "" };
  const debiteurs = annee
    ? await tableauDebiteurs(u.etablissementId, annee, { classeId: filtres.classe || undefined, minimum: lireMontant(filtres.min) ?? 1, echusSeulement: !!filtres.echus })
    : null;

  return (
    <div className="space-y-4">
      <EnTete titre="Relances" sousTitre="SMS, WhatsApp et email aux parents des élèves débiteurs." />
      <div className="flex flex-wrap gap-2">
        {(Object.keys(CANAUX) as (keyof typeof CANAUX)[]).map((c) => (
          <span key={c} className={`badge ${dispo[c] ? "badge-success" : "badge-ghost"} badge-soft`}>{CANAUX[c]} : {dispo[c] ? "prêt" : "non configuré"}</span>
        ))}
      </div>

      <Carte titre="Relance groupée">
        {modeles.length === 0 ? <p className="text-sm">Créez d&apos;abord un modèle de message (ci-dessous).</p> : (
          <>
            <form className="flex flex-wrap items-end gap-2">
              <select name="classe" defaultValue={filtres.classe} className="select select-sm w-auto">
                <option value="">Toutes les classes</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </select>
              <input name="min" defaultValue={filtres.min} inputMode="numeric" placeholder="Montant minimum" className="input input-sm w-40" />
              <label className="label text-sm"><input type="checkbox" name="echus" value="1" defaultChecked={!!filtres.echus} className="checkbox checkbox-sm" /> Échéances dépassées seulement</label>
              <button className="btn btn-sm">Filtrer</button>
            </form>
            {debiteurs && (
              <p className="text-sm">
                <b>{debiteurs.lignes.length}</b> débiteur(s), pour {formatFBu((debiteurs.totaux?.soldeNet as number) ?? 0)}.
                {debiteurs.lignes.length > MAX_PAR_ENVOI && <span className="text-error"> Maximum {MAX_PAR_ENVOI} par envoi : affinez le filtre.</span>}
              </p>
            )}
            <Formulaire action={relancerDebiteurs} bouton="Envoyer les relances" boutonClasse="btn btn-primary" className="flex flex-wrap items-end gap-2"
              confirmation={`Envoyer une relance aux ${debiteurs?.lignes.length ?? 0} débiteur(s) filtrés ?`}>
              <input type="hidden" name="classe" value={filtres.classe} />
              <input type="hidden" name="min" value={filtres.min} />
              <input type="hidden" name="echus" value={filtres.echus} />
              <Champ libelle="Modèle">
                <select name="modeleId" className="select" required>
                  {modeles.map((m) => <option key={m.id} value={m.id} disabled={!dispo[m.canal]}>{m.nom} ({CANAUX[m.canal]}){!dispo[m.canal] ? " – non configuré" : ""}</option>)}
                </select>
              </Champ>
            </Formulaire>
            <p className="text-xs opacity-60">Un élève déjà relancé sur le même canal dans les 3 derniers jours est ignoré.</p>
          </>
        )}
      </Carte>

      <Carte titre="Modèles de message">
        <p className="text-xs opacity-70">Variables : {VARIABLES.map((v) => `{${v}}`).join(" ")}</p>
        {modeles.length === 0 && <Formulaire action={creerModelesParDefaut} bouton="Créer les modèles par défaut" boutonClasse="btn btn-sm" />}
        <div className="grid gap-3 lg:grid-cols-2">
          {[...modeles, null].map((m) => (
            <Formulaire key={m?.id ?? "nouveau"} action={enregistrerModele.bind(null, m?.id ?? null)} bouton={m ? "Enregistrer" : "Ajouter le modèle"} boutonClasse="btn btn-sm"
              className="space-y-2 rounded-box border border-base-300 p-3" reinitialiser={!m}>
              <div className="grid grid-cols-3 gap-2">
                <input name="nom" className="input input-sm col-span-2" defaultValue={m?.nom} placeholder="Nom du modèle" required />
                <select name="canal" className="select select-sm" defaultValue={m?.canal ?? "SMS"}>
                  {Object.entries(CANAUX).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <textarea name="contenu" className="textarea textarea-sm w-full" rows={3} defaultValue={m?.contenu} placeholder="Texte du message" required />
            </Formulaire>
          ))}
        </div>
        <p className="text-xs opacity-60">WhatsApp : le texte envoyé est celui du modèle approuvé par Meta (variable WHATSAPP_TEMPLATE) ; le texte ci-dessus sert d&apos;historique.</p>
      </Carte>

      <Carte titre="Historique">
        {historique.length === 0 ? <Vide>Aucune relance envoyée.</Vide> : (
          <div className="overflow-x-auto">
            <table className="table table-xs">
              <thead><tr><th>Date</th><th>Élève</th><th>Canal</th><th>Destinataire</th><th className="text-right">Solde</th><th>Statut</th><th>Par</th></tr></thead>
              <tbody>
                {historique.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap">{r.createdAt.toLocaleString("fr-FR", { timeZone: "Africa/Bujumbura", dateStyle: "short", timeStyle: "short" })}</td>
                    <td>{r.inscription.eleve.nom} {r.inscription.eleve.prenom}</td>
                    <td>{CANAUX[r.canal]}</td>
                    <td className="font-mono">{r.destinataire}</td>
                    <td className="text-right">{formatFBu(r.soldeAuMoment)}</td>
                    <td><span className={`badge badge-soft badge-xs ${STATUTS[r.statut]}`} title={r.erreur ?? r.message}>{r.statut.toLowerCase().replace("_", " ")}</span>{r.fournisseur === "simulation" && <span className="badge badge-ghost badge-xs">test</span>}</td>
                    <td>{r.envoyePar.nom}</td>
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
