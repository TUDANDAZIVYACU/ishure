import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { exigerPermission } from "@/lib/auth";
import { formatFBu } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { Carte, EnTete, Pagination, Vide } from "@/components/ui";

const PAR_PAGE = 50;

export default async function PageRecus({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const u = await exigerPermission("recus");
  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const page = Math.max(1, Number(sp.page) || 1);
  const where: Prisma.RecuWhereInput = {
    etablissementId: u.etablissementId,
    ...(q && {
      OR: [
        { numero: { contains: q, mode: "insensitive" } },
        { paiement: { inscription: { eleve: { OR: [{ nom: { contains: q, mode: "insensitive" } }, { prenom: { contains: q, mode: "insensitive" } }, { matricule: { contains: q, mode: "insensitive" } }] } } } },
      ],
    }),
  };
  const [recus, total] = await Promise.all([
    prisma.recu.findMany({ where, orderBy: { emisLe: "desc" }, skip: (page - 1) * PAR_PAGE, take: PAR_PAGE, include: { paiement: { include: { inscription: { include: { eleve: true } } } } } }),
    prisma.recu.count({ where }),
  ]);

  return (
    <div>
      <EnTete titre="Reçus" sousTitre={`${total.toLocaleString("fr-FR")} reçu(s)`} />
      <Carte>
        <form className="flex gap-2">
          <input name="q" defaultValue={q} placeholder="N° de reçu, nom ou matricule" className="input flex-1" />
          <button className="btn">Rechercher</button>
        </form>
        {recus.length === 0 ? <Vide>Aucun reçu.</Vide> : (
          <div className="overflow-x-auto">
            <table className="table table-sm table-zebra">
              <thead><tr><th>N°</th><th>Date</th><th>Élève</th><th className="text-right">Montant</th><th>Impressions</th></tr></thead>
              <tbody>
                {recus.map((r) => (
                  <tr key={r.id} className={r.paiement.statut === "ANNULE" ? "opacity-60" : ""}>
                    <td className="font-mono text-xs"><Link className="link" href={`/recus/${r.id}`}>{r.numero}</Link></td>
                    <td className="text-xs">{r.emisLe.toLocaleDateString("fr-FR", { timeZone: "Africa/Bujumbura" })}</td>
                    <td>{r.paiement.inscription.eleve.nom} {r.paiement.inscription.eleve.prenom}</td>
                    <td className="text-right">{formatFBu(r.paiement.montant)} {r.paiement.statut === "ANNULE" && <span className="badge badge-error badge-soft badge-xs">annulé</span>}</td>
                    <td>{r.nbImpressions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} total={total} parPage={PAR_PAGE} base={`/recus?${new URLSearchParams(q ? { q } : {})}`} />
      </Carte>
    </div>
  );
}
