import "server-only";
import { prisma } from "@/lib/prisma";
import { journeeComptable } from "@/lib/services/paiements";

export type SoldeInscription = {
  inscriptionId: string;
  eleveId: string;
  nom: string;
  prenom: string;
  matricule: string;
  classeId: string;
  classe: string;
  niveau: number | null;
  du: number;
  paye: number;
  reste: number;
  echu: number; // reste dû sur les échéances dont la date limite est passée
  avance: number;
  soldeNet: number;
  prochaineEcheance: Date | null;
  tuteur: string | null;
  telephone: string | null;
};

type Ligne = Omit<SoldeInscription, "soldeNet" | "du" | "paye" | "reste" | "echu" | "avance"> & {
  du: bigint | null; paye: bigint | null; reste: bigint | null; echu: bigint | null; avance: bigint | null;
};

// Soldes de tous les élèves actifs d'une année, calculés en une requête SQL (fluide pour 2 000 élèves).
export async function soldesAnnee(etablissementId: string, anneeId: string, classeId?: string): Promise<SoldeInscription[]> {
  const aujourdhui = journeeComptable();
  const lignes = await prisma.$queryRaw<Ligne[]>`
    WITH lignes AS (
      SELECT e."inscriptionId", e."montantDu" - e."montantRemise" AS net, e."dateLimite",
             COALESCE((SELECT SUM(i.montant) FROM "Imputation" i WHERE i."echeanceId" = e.id), 0) AS paye
      FROM "Echeance" e
      JOIN "Inscription" ins ON ins.id = e."inscriptionId"
      WHERE ins."anneeId" = ${anneeId}
    ),
    agg AS (
      SELECT "inscriptionId",
             SUM(net) AS du,
             SUM(paye) AS paye,
             SUM(GREATEST(net - paye, 0)) AS reste,
             SUM(CASE WHEN "dateLimite" <= ${aujourdhui} THEN GREATEST(net - paye, 0) ELSE 0 END) AS echu,
             MIN(CASE WHEN net - paye > 0 THEN "dateLimite" END) AS "prochaineEcheance"
      FROM lignes GROUP BY "inscriptionId"
    ),
    av AS (
      SELECT p."inscriptionId",
             SUM(p.montant) - COALESCE(SUM((SELECT SUM(i.montant) FROM "Imputation" i WHERE i."paiementId" = p.id)), 0) AS avance
      FROM "Paiement" p
      JOIN "Inscription" ins ON ins.id = p."inscriptionId"
      WHERE ins."anneeId" = ${anneeId}
      GROUP BY p."inscriptionId"
    ),
    tut AS (
      SELECT DISTINCT ON (et."eleveId") et."eleveId", t.nom, COALESCE(t.telephone, t.whatsapp) AS telephone
      FROM "EleveTuteur" et JOIN "Tuteur" t ON t.id = et."tuteurId"
      ORDER BY et."eleveId", et.principal DESC
    )
    SELECT ins.id AS "inscriptionId", el.id AS "eleveId", el.nom, el.prenom, el.matricule,
           c.id AS "classeId", c.nom AS classe, c.niveau,
           agg.du, agg.paye, agg.reste, agg.echu, agg."prochaineEcheance", av.avance,
           tut.nom AS tuteur, tut.telephone
    FROM "Inscription" ins
    JOIN "Eleve" el ON el.id = ins."eleveId"
    JOIN "Classe" c ON c.id = ins."classeId"
    LEFT JOIN agg ON agg."inscriptionId" = ins.id
    LEFT JOIN av ON av."inscriptionId" = ins.id
    LEFT JOIN tut ON tut."eleveId" = el.id
    WHERE ins."anneeId" = ${anneeId}
      AND el."etablissementId" = ${etablissementId}
      AND el.statut = 'ACTIF'
      AND (${classeId ?? null}::text IS NULL OR ins."classeId" = ${classeId ?? null})
    ORDER BY c.niveau NULLS LAST, c.nom, el.nom, el.prenom`;

  return lignes.map((l) => {
    const n = (v: bigint | null) => Number(v ?? 0);
    const reste = n(l.reste);
    const avance = n(l.avance);
    return { ...l, du: n(l.du), paye: n(l.paye), reste, echu: n(l.echu), avance, soldeNet: reste - avance };
  });
}

export type SoldeClasse = { classeId: string; classe: string; eleves: number; du: number; paye: number; reste: number; echu: number; debiteurs: number };

export function regrouperParClasse(soldes: SoldeInscription[]): SoldeClasse[] {
  const parClasse = new Map<string, SoldeClasse>();
  for (const s of soldes) {
    const c = parClasse.get(s.classeId) ?? { classeId: s.classeId, classe: s.classe, eleves: 0, du: 0, paye: 0, reste: 0, echu: 0, debiteurs: 0 };
    c.eleves += 1;
    c.du += s.du;
    c.paye += s.paye;
    c.reste += s.reste;
    c.echu += s.echu;
    if (s.soldeNet > 0) c.debiteurs += 1;
    parClasse.set(s.classeId, c);
  }
  return [...parClasse.values()];
}
