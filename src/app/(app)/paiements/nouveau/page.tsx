import Link from "next/link";
import { exigerPermission } from "@/lib/auth";
import { anneeActive } from "@/lib/annee";
import { prisma } from "@/lib/prisma";
import { situationInscription } from "@/lib/services/frais";
import { ResumeSolde } from "@/components/situation";
import { Carte, EnTete, Vide } from "@/components/ui";
import { encaisser } from "../actions";
import { FormulairePaiement } from "./formulaire-paiement";

export default async function NouveauPaiement({ searchParams }: { searchParams: Promise<{ inscription?: string; q?: string }> }) {
  const u = await exigerPermission("paiements");
  const { inscription: inscriptionId, q } = await searchParams;

  if (inscriptionId) {
    const ins = await prisma.inscription.findFirst({
      where: { id: inscriptionId, eleve: { etablissementId: u.etablissementId } },
      include: { eleve: { include: { tuteurs: { where: { principal: true }, include: { tuteur: true } } } }, classe: true, annee: true },
    });
    if (ins) {
      const s = await situationInscription(ins.id);
      return (
        <div className="space-y-4">
          <EnTete
            titre="Encaisser un paiement"
            sousTitre={<><Link className="link" href={`/eleves/${ins.eleveId}`}>{ins.eleve.nom} {ins.eleve.prenom}</Link> · {ins.classe.nom} · {ins.annee.libelle}</>}
            actions={<Link href="/paiements/nouveau" className="btn btn-ghost btn-sm">Changer d&apos;élève</Link>}
          />
          <ResumeSolde s={s} />
          <Carte>
            <FormulairePaiement
              action={encaisser.bind(null, ins.id)}
              lignes={s.lignes.filter((l) => !l.periodeCloturee).map((l) => ({ id: l.id, libelle: l.libelle, reste: l.reste }))}
              payeurDefaut={ins.eleve.tuteurs[0]?.tuteur.nom ?? ""}
            />
          </Carte>
        </div>
      );
    }
  }

  const annee = await anneeActive(u.etablissementId);
  const resultats = q && annee
    ? await prisma.inscription.findMany({
        where: {
          anneeId: annee.id,
          eleve: {
            etablissementId: u.etablissementId,
            statut: "ACTIF",
            OR: [
              { nom: { contains: q, mode: "insensitive" } },
              { prenom: { contains: q, mode: "insensitive" } },
              { matricule: { contains: q, mode: "insensitive" } },
            ],
          },
        },
        include: { eleve: true, classe: true },
        orderBy: { eleve: { nom: "asc" } },
        take: 20,
      })
    : [];

  return (
    <div>
      <EnTete titre="Encaisser un paiement" sousTitre="Recherchez l'élève" />
      <Carte>
        <form className="flex gap-2">
          <input name="q" defaultValue={q} autoFocus placeholder="Nom, prénom ou matricule" className="input input-lg flex-1" />
          <button className="btn btn-lg">Rechercher</button>
        </form>
        {q && (resultats.length === 0 ? <Vide>Aucun élève inscrit ne correspond.</Vide> : (
          <ul className="menu w-full">
            {resultats.map((r) => (
              <li key={r.id}>
                <Link href={`/paiements/nouveau?inscription=${r.id}`}>
                  <span className="font-medium">{r.eleve.nom} {r.eleve.prenom}</span>
                  <span className="text-xs opacity-60">{r.eleve.matricule} · {r.classe.nom}</span>
                </Link>
              </li>
            ))}
          </ul>
        ))}
      </Carte>
    </div>
  );
}
