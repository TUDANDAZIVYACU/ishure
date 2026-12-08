import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { exigerPermission } from "@/lib/auth";
import { anneeActive } from "@/lib/annee";
import { prisma } from "@/lib/prisma";
import { peut } from "@/lib/roles";
import { Carte, EnTete, Pagination, Vide } from "@/components/ui";

const PAR_PAGE = 25;

export default async function PageEleves({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await exigerPermission("elevesConsultation");
  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const classeId = sp.classe ?? "";
  const statut = sp.statut === "SORTI" ? "SORTI" : sp.statut === "TOUS" ? undefined : "ACTIF";
  const page = Math.max(1, Number(sp.page) || 1);
  const annee = await anneeActive(u.etablissementId);

  const where: Prisma.EleveWhereInput = {
    etablissementId: u.etablissementId,
    ...(statut && { statut }),
    ...(q && {
      OR: [
        { nom: { contains: q, mode: "insensitive" } },
        { prenom: { contains: q, mode: "insensitive" } },
        { matricule: { contains: q, mode: "insensitive" } },
      ],
    }),
    ...(classeId && { inscriptions: { some: { classeId } } }),
  };

  const [eleves, total, classes] = await Promise.all([
    prisma.eleve.findMany({
      where,
      orderBy: [{ nom: "asc" }, { prenom: "asc" }],
      skip: (page - 1) * PAR_PAGE,
      take: PAR_PAGE,
      include: { inscriptions: { where: { anneeId: annee?.id ?? "" }, include: { classe: true } } },
    }),
    prisma.eleve.count({ where }),
    annee ? prisma.classe.findMany({ where: { anneeId: annee.id }, orderBy: [{ niveau: "asc" }, { nom: "asc" }] }) : [],
  ]);

  const base = `/eleves?${new URLSearchParams({ ...(q && { q }), ...(classeId && { classe: classeId }), ...(sp.statut && { statut: sp.statut }) })}`;

  return (
    <div>
      <EnTete
        titre="Élèves"
        sousTitre={`${total.toLocaleString("fr-FR")} élève(s)`}
        actions={peut(u.role, "eleves") && <Link href="/eleves/nouveau" className="btn btn-primary">Nouvel élève</Link>}
      />
      <Carte>
        <form className="flex flex-wrap gap-2">
          <input name="q" defaultValue={q} placeholder="Nom, prénom ou matricule" className="input min-w-48 flex-1" />
          <select name="classe" defaultValue={classeId} className="select w-auto">
            <option value="">Toutes les classes</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select>
          <select name="statut" defaultValue={sp.statut ?? "ACTIF"} className="select w-auto">
            <option value="ACTIF">Actifs</option><option value="SORTI">Sortis</option><option value="TOUS">Tous</option>
          </select>
          <button className="btn">Rechercher</button>
        </form>
        {eleves.length === 0 ? <Vide>Aucun élève trouvé.</Vide> : (
          <div className="overflow-x-auto">
            <table className="table table-zebra">
              <thead><tr><th>Matricule</th><th>Nom</th><th>Classe</th><th>Statut</th></tr></thead>
              <tbody>
                {eleves.map((e) => (
                  <tr key={e.id} className="hover">
                    <td className="font-mono text-xs">{e.matricule}</td>
                    <td><Link className="link link-hover font-medium" href={`/eleves/${e.id}`}>{e.nom} {e.prenom}</Link></td>
                    <td>{e.inscriptions[0]?.classe.nom ?? <span className="opacity-50">non inscrit</span>}</td>
                    <td>{e.statut === "ACTIF" ? <span className="badge badge-success badge-soft badge-sm">actif</span> : <span className="badge badge-sm">sorti</span>}</td>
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
