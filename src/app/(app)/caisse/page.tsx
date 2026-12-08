import { exigerPermission } from "@/lib/auth";
import { dateInput, formatFBu, LIBELLES_MODES } from "@/lib/format";
import { peut } from "@/lib/roles";
import { journalCaisse, MODES, tableauCaisse } from "@/lib/services/caisse";
import { journeeComptable } from "@/lib/services/paiements";
import { Formulaire } from "@/components/formulaire";
import { BoutonsExport, TableauDonnees } from "@/components/tableau-donnees";
import { Carte, Champ, EnTete } from "@/components/ui";
import { cloturer } from "./actions";

export default async function PageCaisse({ searchParams }: { searchParams: Promise<{ jour?: string }> }) {
  const u = await exigerPermission("caisse");
  const aujourdhui = dateInput(journeeComptable());
  const { jour: j } = await searchParams;
  const jour = j && /^\d{4}-\d{2}-\d{2}$/.test(j) && j <= aujourdhui ? j : aujourdhui;
  const [journal, t] = await Promise.all([journalCaisse(u.etablissementId, jour), tableauCaisse(u.etablissementId, jour)]);
  const c = journal.cloture;

  return (
    <div className="space-y-4">
      <EnTete
        titre="Caisse"
        sousTitre={new Date(`${jour}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC", dateStyle: "full" })}
        actions={<>
          <form className="flex gap-1"><input type="date" name="jour" max={aujourdhui} defaultValue={jour} className="input input-sm" /><button className="btn btn-sm">Voir</button></form>
          <BoutonsExport rapport="caisse" params={{ jour }} />
        </>}
      />
      <div className="stats stats-vertical w-full bg-base-100 shadow-sm md:stats-horizontal">
        {MODES.map((m) => (
          <div key={m} className="stat py-3"><div className="stat-title">{LIBELLES_MODES[m]}</div><div className="stat-value text-xl">{formatFBu(journal.totaux[m])}</div></div>
        ))}
        <div className="stat py-3"><div className="stat-title">Total net</div><div className="stat-value text-xl text-primary">{formatFBu(journal.total)}</div></div>
      </div>

      {c ? (
        <div role="status" className="alert alert-success alert-soft">
          Journée clôturée par {c.cloturePar.nom} le {c.createdAt.toLocaleString("fr-FR", { timeZone: "Africa/Bujumbura", dateStyle: "short", timeStyle: "short" })}.
          {c.especesComptees != null && <> Espèces comptées : {formatFBu(c.especesComptees)} (écart {formatFBu(c.ecart ?? 0)}).</>}
          {c.commentaire && <> {c.commentaire}</>}
        </div>
      ) : peut(u.role, "clotureCaisse") && (
        <Carte titre="Clôturer la journée">
          <p className="text-sm opacity-70">Après la clôture, plus aucun encaissement ni annulation n&apos;est possible pour cette journée. Comptez les espèces avant de clôturer.</p>
          <Formulaire action={cloturer.bind(null, jour)} bouton="Clôturer la caisse" boutonClasse="btn btn-warning" confirmation="Clôturer définitivement la caisse de cette journée ?" className="grid items-end gap-2 md:grid-cols-3">
            <Champ libelle={`Espèces comptées (attendu ${formatFBu(journal.totaux.ESPECES)})`}><input name="especesComptees" inputMode="numeric" className="input w-full" /></Champ>
            <Champ libelle="Commentaire"><input name="commentaire" className="input w-full" /></Champ>
          </Formulaire>
        </Carte>
      )}

      <Carte titre="Journal de caisse">
        <TableauDonnees t={t} vide="Aucun encaissement ce jour." />
      </Carte>
    </div>
  );
}
