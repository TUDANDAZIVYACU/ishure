import { exigerPermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Carte, EnTete, Pagination, Vide } from "@/components/ui";

const PAR_PAGE = 50;

export default async function PageAudit({ searchParams }: { searchParams: Promise<{ entite?: string; page?: string }> }) {
  const u = await exigerPermission("audit");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const where = { etablissementId: u.etablissementId, ...(sp.entite && { entite: sp.entite }) };
  const [lignes, total, entites] = await Promise.all([
    prisma.journalAudit.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAR_PAGE, take: PAR_PAGE, include: { utilisateur: true } }),
    prisma.journalAudit.count({ where }),
    prisma.journalAudit.findMany({ where: { etablissementId: u.etablissementId }, distinct: ["entite"], select: { entite: true } }),
  ]);

  return (
    <div>
      <EnTete titre="Journal d'audit" sousTitre="Historique des créations, modifications, annulations et validations." />
      <Carte>
        <form className="flex gap-2">
          <select name="entite" defaultValue={sp.entite ?? ""} className="select select-sm w-auto">
            <option value="">Tout</option>
            {entites.map((e) => <option key={e.entite}>{e.entite}</option>)}
          </select>
          <button className="btn btn-sm">Filtrer</button>
        </form>
        {lignes.length === 0 ? <Vide>Aucune entrée.</Vide> : (
          <div className="overflow-x-auto">
            <table className="table table-xs">
              <thead><tr><th>Date</th><th>Utilisateur</th><th>Action</th><th>Objet</th><th>Détail</th></tr></thead>
              <tbody>
                {lignes.map((l) => (
                  <tr key={l.id}>
                    <td className="whitespace-nowrap">{l.createdAt.toLocaleString("fr-FR", { timeZone: "Africa/Bujumbura", dateStyle: "short", timeStyle: "short" })}</td>
                    <td>{l.utilisateur?.nom ?? "–"}</td>
                    <td><span className="badge badge-ghost badge-sm">{l.action}</span></td>
                    <td>{l.entite}</td>
                    <td className="max-w-md">
                      {l.motif && <div>Motif : {l.motif}</div>}
                      {(l.avant != null || l.apres != null) && (
                        <details><summary className="cursor-pointer opacity-70">voir</summary>
                          <pre className="overflow-x-auto whitespace-pre-wrap text-[10px]">{JSON.stringify({ avant: l.avant, apres: l.apres }, null, 1)}</pre>
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} total={total} parPage={PAR_PAGE} base={`/audit?${new URLSearchParams(sp.entite ? { entite: sp.entite } : {})}`} />
      </Carte>
    </div>
  );
}
