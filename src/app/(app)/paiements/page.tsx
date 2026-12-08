import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { exigerPermission } from "@/lib/auth";
import { dateInput, formatFBu, LIBELLES_MODES } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { journeeComptable } from "@/lib/services/paiements";
import { Carte, EnTete, Pagination, Vide } from "@/components/ui";

const PAR_PAGE = 50;

export default async function PagePaiements({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await exigerPermission("paiements");
  const sp = await searchParams;
  const aujourdhui = dateInput(journeeComptable());
  const du = sp.du || aujourdhui;
  const au = sp.au || du;
  const mode = sp.mode ?? "";
  const page = Math.max(1, Number(sp.page) || 1);

  // Bornes de journée en heure du Burundi (UTC+2).
  const debut = new Date(`${du}T00:00:00+02:00`);
  const fin = new Date(new Date(`${au}T00:00:00+02:00`).getTime() + 86_400_000);
  const where: Prisma.PaiementWhereInput = {
    etablissementId: u.etablissementId,
    date: { gte: debut, lt: fin },
    ...(mode && { mode: mode as Prisma.EnumModePaiementFilter["equals"] }),
  };

  const [paiements, total, parMode] = await Promise.all([
    prisma.paiement.findMany({
      where, orderBy: { date: "desc" }, skip: (page - 1) * PAR_PAGE, take: PAR_PAGE,
      include: { inscription: { include: { eleve: true, classe: true } }, recu: true, caissier: true },
    }),
    prisma.paiement.count({ where }),
    prisma.paiement.groupBy({ by: ["mode"], where, _sum: { montant: true } }),
  ]);
  const totalNet = parMode.reduce((s, m) => s + (m._sum.montant ?? 0), 0);
  const base = `/paiements?${new URLSearchParams({ du, au, ...(mode && { mode }) })}`;

  return (
    <div className="space-y-4">
      <EnTete titre="Paiements" actions={<Link href="/paiements/nouveau" className="btn btn-primary">Encaisser un paiement</Link>} />
      <Carte>
        <form className="flex flex-wrap items-end gap-2">
          <label className="text-sm">Du <input type="date" name="du" defaultValue={du} className="input input-sm" /></label>
          <label className="text-sm">au <input type="date" name="au" defaultValue={au} className="input input-sm" /></label>
          <select name="mode" defaultValue={mode} className="select select-sm w-auto">
            <option value="">Tous les modes</option>
            {Object.entries(LIBELLES_MODES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <button className="btn btn-sm">Filtrer</button>
        </form>
        <div className="stats stats-vertical bg-base-200 sm:stats-horizontal">
          <div className="stat py-2"><div className="stat-title">Total net</div><div className="stat-value text-lg">{formatFBu(totalNet)}</div></div>
          {parMode.map((m) => (
            <div key={m.mode} className="stat py-2"><div className="stat-title">{LIBELLES_MODES[m.mode]}</div><div className="stat-value text-lg">{formatFBu(m._sum.montant ?? 0)}</div></div>
          ))}
        </div>
        {paiements.length === 0 ? <Vide>Aucun paiement sur la période.</Vide> : (
          <div className="overflow-x-auto">
            <table className="table table-sm table-zebra">
              <thead><tr><th>Heure</th><th>Reçu</th><th>Élève</th><th>Mode</th><th className="text-right">Montant</th><th>Caissier</th><th /></tr></thead>
              <tbody>
                {paiements.map((p) => (
                  <tr key={p.id} className={p.statut !== "VALIDE" ? "opacity-60" : ""}>
                    <td className="text-xs">{p.date.toLocaleString("fr-FR", { timeZone: "Africa/Bujumbura", dateStyle: "short", timeStyle: "short" })}</td>
                    <td className="font-mono text-xs">{p.recu ? <Link className="link" href={`/recus/${p.recu.id}`}>{p.recu.numero}</Link> : "contrepassation"}</td>
                    <td><Link className="link link-hover" href={`/eleves/${p.inscription.eleveId}`}>{p.inscription.eleve.nom} {p.inscription.eleve.prenom}</Link> <span className="text-xs opacity-60">{p.inscription.classe.nom}</span></td>
                    <td>{LIBELLES_MODES[p.mode]}</td>
                    <td className="text-right">{formatFBu(p.montant)}</td>
                    <td className="text-xs">{p.caissier.nom}</td>
                    <td>
                      {p.statut === "ANNULE" && <span className="badge badge-error badge-soft badge-xs">annulé</span>}
                      <Link href={`/paiements/${p.id}`} className="btn btn-ghost btn-xs">Détail</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} total={total} parPage={PAR_PAGE} base={base} />
      </Carte>
    </div>
  );
}
