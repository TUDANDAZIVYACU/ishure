import Link from "next/link";
import { notFound } from "next/navigation";
import { exigerPermission } from "@/lib/auth";
import { formatFBu, LIBELLES_MODES } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { peut } from "@/lib/roles";
import { Formulaire } from "@/components/formulaire";
import { Carte, EnTete } from "@/components/ui";
import { annuler } from "../actions";

export default async function DetailPaiement({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigerPermission("paiements");
  const { id } = await params;
  const p = await prisma.paiement.findFirst({
    where: { id, etablissementId: u.etablissementId },
    include: {
      inscription: { include: { eleve: true, classe: true } },
      imputations: { include: { echeance: true } },
      recu: true, caissier: true,
      contrepassation: { include: { caissier: true } },
      annulationDe: { include: { recu: true } },
    },
  });
  if (!p) notFound();
  const avance = p.montant - p.imputations.reduce((s, i) => s + i.montant, 0);

  return (
    <div className="space-y-4">
      <EnTete
        titre={p.recu ? `Paiement ${p.recu.numero}` : "Contrepassation"}
        sousTitre={<><Link className="link" href={`/eleves/${p.inscription.eleveId}`}>{p.inscription.eleve.nom} {p.inscription.eleve.prenom}</Link> · {p.inscription.classe.nom}</>}
        actions={p.recu && <Link href={`/recus/${p.recu.id}`} className="btn">Voir le reçu</Link>}
      />
      <Carte>
        <dl className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
          <div><dt className="opacity-60">Montant</dt><dd className="text-lg font-bold">{formatFBu(p.montant)}</dd></div>
          <div><dt className="opacity-60">Mode</dt><dd>{LIBELLES_MODES[p.mode]} {p.reference && <span className="font-mono text-xs">({p.reference})</span>}</dd></div>
          <div><dt className="opacity-60">Date</dt><dd>{p.date.toLocaleString("fr-FR", { timeZone: "Africa/Bujumbura" })}</dd></div>
          <div><dt className="opacity-60">Saisi par</dt><dd>{p.caissier.nom}</dd></div>
          {p.payeur && <div><dt className="opacity-60">Payé par</dt><dd>{p.payeur}</dd></div>}
          {p.note && <div><dt className="opacity-60">Note</dt><dd>{p.note}</dd></div>}
        </dl>
        <table className="table table-sm mt-2">
          <thead><tr><th>Imputé sur</th><th className="text-right">Montant</th></tr></thead>
          <tbody>
            {p.imputations.map((i) => <tr key={i.id}><td>{i.echeance.libelle}</td><td className="text-right">{formatFBu(i.montant)}</td></tr>)}
            {avance !== 0 && <tr><td>Avance</td><td className="text-right">{formatFBu(avance)}</td></tr>}
          </tbody>
        </table>
      </Carte>

      {p.statut === "ANNULE" && p.contrepassation && (
        <div role="alert" className="alert alert-error alert-soft">
          Annulé le {p.contrepassation.date.toLocaleString("fr-FR", { timeZone: "Africa/Bujumbura" })} par {p.contrepassation.caissier.nom}. Motif : {p.motifAnnulation}.{" "}
          <Link className="link" href={`/paiements/${p.contrepassation.id}`}>Voir l&apos;écriture inverse</Link>
        </div>
      )}
      {p.statut === "CONTREPASSATION" && p.annulationDe && (
        <div role="alert" className="alert alert-soft">
          Écriture inverse du paiement <Link className="link" href={`/paiements/${p.annulationDe.id}`}>{p.annulationDe.recu?.numero}</Link>. Motif : {p.motifAnnulation}
        </div>
      )}

      {p.statut === "VALIDE" && peut(u.role, "annulationPaiement") && (
        <Carte titre="Annuler ce paiement">
          <p className="text-sm opacity-70">Le reçu reste archivé. Une écriture inverse est créée et tracée dans le journal d&apos;audit.</p>
          <Formulaire action={annuler.bind(null, p.id)} bouton="Annuler le paiement" boutonClasse="btn btn-error" confirmation="Annuler définitivement ce paiement ?">
            <input name="motif" className="input w-full" placeholder="Motif de l'annulation" required minLength={5} />
          </Formulaire>
        </Carte>
      )}
    </div>
  );
}
