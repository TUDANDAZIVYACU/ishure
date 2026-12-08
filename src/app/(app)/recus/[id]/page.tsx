import Link from "next/link";
import { notFound } from "next/navigation";
import { exigerPermission } from "@/lib/auth";
import { enLettres } from "@/lib/finance";
import { formatFBu, LIBELLES_MODES } from "@/lib/format";
import { chargerRecu, donneesRecu } from "@/lib/services/recus";
import { Carte, EnTete } from "@/components/ui";

export default async function PageRecu({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ nouveau?: string }> }) {
  const u = await exigerPermission("recus");
  const { id } = await params;
  const { nouveau } = await searchParams;
  const recu = await chargerRecu(id, u.etablissementId);
  if (!recu) notFound();
  const d = await donneesRecu(recu, recu.nbImpressions > 0);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {nouveau && <div role="status" className="alert alert-success">Paiement enregistré. Le solde de l&apos;élève est à jour.</div>}
      <EnTete
        titre={`Reçu ${d.numero}`}
        sousTitre={recu.nbImpressions > 0 ? `Imprimé ${recu.nbImpressions} fois : la prochaine impression portera la mention DUPLICATA.` : "Pas encore imprimé"}
        actions={<>
          <a href={`/recus/${id}/pdf`} target="_blank" rel="noopener" className="btn btn-primary">{recu.nbImpressions > 0 ? "Imprimer un duplicata" : "Imprimer (PDF)"}</a>
          <Link href={`/paiements/nouveau`} className="btn">Nouveau paiement</Link>
        </>}
      />
      <Carte>
        {d.annule && <div role="alert" className="alert alert-error alert-soft">Ce paiement a été annulé.</div>}
        <div className="flex justify-between text-sm">
          <div>
            <div className="font-bold">{d.eleve.nom} {d.eleve.prenom}</div>
            <div className="opacity-70">{d.eleve.matricule} · {d.classe} · {d.annee}</div>
          </div>
          <div className="text-right opacity-70">{d.date.toLocaleString("fr-FR", { timeZone: "Africa/Bujumbura" })}<br />{LIBELLES_MODES[d.mode]}{d.reference && ` · ${d.reference}`}</div>
        </div>
        <table className="table table-sm">
          <tbody>
            {d.lignes.map((l, i) => <tr key={i}><td>{l.libelle}</td><td className="text-right">{formatFBu(l.montant)}</td></tr>)}
            {d.avance > 0 && <tr><td>Avance (crédit)</td><td className="text-right">{formatFBu(d.avance)}</td></tr>}
            <tr className="font-bold"><td>Total payé</td><td className="text-right">{formatFBu(d.montant)}</td></tr>
          </tbody>
        </table>
        <p className="text-sm italic">Arrêté à la somme de {enLettres(d.montant)} francs burundais.</p>
        <p className="text-sm">Reste à payer pour l&apos;année : <b>{formatFBu(d.resteAPayer)}</b></p>
        <p className="text-xs opacity-60">Caissier : {d.caissier}{d.payeur && ` · Payé par ${d.payeur}`}</p>
      </Carte>
    </div>
  );
}
