import "server-only";
import { prisma } from "@/lib/prisma";
import { LIBELLES_MODES } from "@/lib/format";
import { taux, type Tableau } from "@/lib/tableau";
import { regrouperParClasse, soldesAnnee } from "@/lib/services/soldes";

type Annee = { id: string; libelle: string };

// Bornes [début, fin[ d'une plage de dates locales (Bujumbura, UTC+2), au format AAAA-MM-JJ.
export function bornes(du: string, au: string) {
  const debut = new Date(`${du}T00:00:00+02:00`);
  const fin = new Date(new Date(`${au}T00:00:00+02:00`).getTime() + 86_400_000);
  return { debut, fin };
}

export async function tableauClasses(etablissementId: string, annee: Annee): Promise<Tableau> {
  const classes = regrouperParClasse(await soldesAnnee(etablissementId, annee.id));
  const t = classes.reduce((a, c) => ({ eleves: a.eleves + c.eleves, du: a.du + c.du, paye: a.paye + c.paye, reste: a.reste + c.reste, echu: a.echu + c.echu, debiteurs: a.debiteurs + c.debiteurs }), { eleves: 0, du: 0, paye: 0, reste: 0, echu: 0, debiteurs: 0 });
  return {
    titre: "Soldes par classe",
    sousTitre: `Année ${annee.libelle}`,
    colonnes: [
      { cle: "classe", libelle: "Classe" },
      { cle: "eleves", libelle: "Élèves", type: "nombre" },
      { cle: "du", libelle: "Total dû", type: "fbu" },
      { cle: "paye", libelle: "Payé", type: "fbu" },
      { cle: "reste", libelle: "Reste", type: "fbu" },
      { cle: "echu", libelle: "Dont échu", type: "fbu" },
      { cle: "debiteurs", libelle: "Débiteurs", type: "nombre" },
      { cle: "taux", libelle: "Recouvrement", type: "pct" },
    ],
    lignes: classes.map((c) => ({ ...c, taux: taux(c.paye, c.du) })),
    totaux: { classe: "Total", ...t, taux: taux(t.paye, t.du) },
    liens: classes.map((c) => `/soldes?vue=debiteurs&classe=${c.classeId}`),
  };
}

export type FiltresDebiteurs = { classeId?: string; minimum?: number; echusSeulement?: boolean };

export async function tableauDebiteurs(etablissementId: string, annee: Annee, f: FiltresDebiteurs): Promise<Tableau & { inscriptions: string[] }> {
  const soldes = (await soldesAnnee(etablissementId, annee.id, f.classeId))
    .filter((s) => (f.echusSeulement ? s.echu - s.avance > 0 : s.soldeNet > 0))
    .filter((s) => (f.echusSeulement ? s.echu - s.avance : s.soldeNet) >= (f.minimum ?? 1))
    .sort((a, b) => b.soldeNet - a.soldeNet);
  const total = (k: "du" | "paye" | "echu" | "soldeNet") => soldes.reduce((s, x) => s + x[k], 0);
  return {
    titre: f.echusSeulement ? "Débiteurs (échéances dépassées)" : "Liste des débiteurs",
    sousTitre: `Année ${annee.libelle} · ${soldes.length} élève(s)`,
    colonnes: [
      { cle: "eleve", libelle: "Élève" },
      { cle: "matricule", libelle: "Matricule" },
      { cle: "classe", libelle: "Classe" },
      { cle: "tuteur", libelle: "Parent / tuteur" },
      { cle: "telephone", libelle: "Téléphone" },
      { cle: "du", libelle: "Total dû", type: "fbu" },
      { cle: "paye", libelle: "Payé", type: "fbu" },
      { cle: "echu", libelle: "Échu impayé", type: "fbu" },
      { cle: "soldeNet", libelle: "Reste à payer", type: "fbu" },
      { cle: "prochaineEcheance", libelle: "Plus ancienne échéance", type: "date" },
    ],
    lignes: soldes.map((s) => ({
      eleve: `${s.nom} ${s.prenom}`, matricule: s.matricule, classe: s.classe, tuteur: s.tuteur, telephone: s.telephone,
      du: s.du, paye: s.paye, echu: Math.max(s.echu - s.avance, 0), soldeNet: s.soldeNet, prochaineEcheance: s.prochaineEcheance,
    })),
    totaux: { eleve: "Total", du: total("du"), paye: total("paye"), echu: soldes.reduce((s, x) => s + Math.max(x.echu - x.avance, 0), 0), soldeNet: total("soldeNet") },
    liens: soldes.map((s) => `/eleves/${s.eleveId}`),
    inscriptions: soldes.map((s) => s.inscriptionId),
  };
}

export async function tableauEcheancier(etablissementId: string, annee: Annee, classeId?: string): Promise<Tableau> {
  const lignes = await prisma.$queryRaw<{ periode: string | null; numero: number | null; frais: string; ordre: number; dateLimite: Date | null; du: bigint; paye: bigint; reste: bigint }[]>`
    WITH l AS (
      SELECT e."periodeId", e."typeFraisId", e."dateLimite", e."montantDu" - e."montantRemise" AS net,
             COALESCE((SELECT SUM(i.montant) FROM "Imputation" i WHERE i."echeanceId" = e.id), 0) AS paye
      FROM "Echeance" e
      JOIN "Inscription" ins ON ins.id = e."inscriptionId"
      JOIN "Eleve" el ON el.id = ins."eleveId"
      WHERE ins."anneeId" = ${annee.id} AND el."etablissementId" = ${etablissementId} AND el.statut = 'ACTIF'
        AND (${classeId ?? null}::text IS NULL OR ins."classeId" = ${classeId ?? null})
    )
    SELECT p.libelle AS periode, p.numero, tf.libelle AS frais, tf.ordre, MIN(l."dateLimite") AS "dateLimite",
           SUM(l.net) AS du, SUM(l.paye) AS paye, SUM(GREATEST(l.net - l.paye, 0)) AS reste
    FROM l
    JOIN "TypeFrais" tf ON tf.id = l."typeFraisId"
    LEFT JOIN "Periode" p ON p.id = l."periodeId"
    GROUP BY p.libelle, p.numero, tf.libelle, tf.ordre
    ORDER BY MIN(l."dateLimite") NULLS LAST, p.numero NULLS FIRST, tf.ordre`;
  const rows = lignes.map((l) => ({ periode: l.periode ?? "Annuel", frais: l.frais, dateLimite: l.dateLimite, du: Number(l.du), paye: Number(l.paye), reste: Number(l.reste) }));
  const t = rows.reduce((a, r) => ({ du: a.du + r.du, paye: a.paye + r.paye, reste: a.reste + r.reste }), { du: 0, paye: 0, reste: 0 });
  return {
    titre: "Échéancier",
    sousTitre: `Année ${annee.libelle}`,
    colonnes: [
      { cle: "dateLimite", libelle: "Date limite", type: "date" },
      { cle: "periode", libelle: "Période" },
      { cle: "frais", libelle: "Frais" },
      { cle: "du", libelle: "Attendu", type: "fbu" },
      { cle: "paye", libelle: "Encaissé", type: "fbu" },
      { cle: "reste", libelle: "Reste", type: "fbu" },
      { cle: "taux", libelle: "Recouvrement", type: "pct" },
    ],
    lignes: rows.map((r) => ({ ...r, taux: taux(r.paye, r.du) })),
    totaux: { dateLimite: "Total", ...t, taux: taux(t.paye, t.du) },
  };
}

export type Regroupement = "jour" | "classe" | "mode" | "frais";

// Recettes nettes encaissées sur une période (les annulations viennent en déduction).
export async function tableauRecettes(etablissementId: string, du: string, au: string, groupe: Regroupement): Promise<Tableau> {
  const { debut, fin } = bornes(du, au);
  const periode = du === au ? `le ${new Date(du).toLocaleDateString("fr-FR", { timeZone: "UTC" })}` : `du ${new Date(du).toLocaleDateString("fr-FR", { timeZone: "UTC" })} au ${new Date(au).toLocaleDateString("fr-FR", { timeZone: "UTC" })}`;

  if (groupe === "frais") {
    const rows = await prisma.$queryRaw<{ frais: string; montant: bigint }[]>`
      SELECT tf.libelle AS frais, SUM(i.montant) AS montant
      FROM "Imputation" i
      JOIN "Paiement" p ON p.id = i."paiementId"
      JOIN "Echeance" e ON e.id = i."echeanceId"
      JOIN "TypeFrais" tf ON tf.id = e."typeFraisId"
      WHERE p."etablissementId" = ${etablissementId} AND p.date >= ${debut} AND p.date < ${fin}
      GROUP BY tf.libelle, tf.ordre ORDER BY tf.ordre`;
    const avance = await prisma.$queryRaw<{ montant: bigint | null }[]>`
      SELECT SUM(p.montant) - COALESCE(SUM((SELECT SUM(i.montant) FROM "Imputation" i WHERE i."paiementId" = p.id)), 0) AS montant
      FROM "Paiement" p WHERE p."etablissementId" = ${etablissementId} AND p.date >= ${debut} AND p.date < ${fin}`;
    const lignes = rows.map((r) => ({ cle: r.frais, montant: Number(r.montant) }));
    const a = Number(avance[0]?.montant ?? 0);
    if (a) lignes.push({ cle: "Avances (non imputées)", montant: a });
    return recettes("Recettes par type de frais", periode, "Type de frais", lignes, false);
  }

  const expr = {
    jour: `to_char(p.date AT TIME ZONE 'Africa/Bujumbura', 'YYYY-MM-DD')`,
    classe: `c.nom`,
    mode: `p.mode::text`,
  }[groupe as "jour" | "classe" | "mode"];
  if (typeof expr !== "string") throw new Error("Regroupement invalide");
  const rows = await prisma.$queryRawUnsafe<{ cle: string; montant: bigint; nb: bigint }[]>(
    `SELECT ${expr} AS cle, SUM(p.montant) AS montant, COUNT(*) FILTER (WHERE p.statut <> 'CONTREPASSATION') AS nb
     FROM "Paiement" p
     JOIN "Inscription" ins ON ins.id = p."inscriptionId"
     JOIN "Classe" c ON c.id = ins."classeId"
     WHERE p."etablissementId" = $1 AND p.date >= $2 AND p.date < $3
     GROUP BY 1 ORDER BY ${groupe === "classe" ? "MIN(c.niveau) NULLS LAST, 1" : "1"}`,
    etablissementId, debut, fin,
  );
  const lignes = rows.map((r) => ({
    cle: groupe === "mode" ? LIBELLES_MODES[r.cle] ?? r.cle : groupe === "jour" ? new Date(r.cle).toLocaleDateString("fr-FR", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }) : r.cle,
    montant: Number(r.montant),
    nb: Number(r.nb),
  }));
  const titres = { jour: ["Recettes par jour", "Jour"], classe: ["Recettes par classe", "Classe"], mode: ["Recettes par mode de paiement", "Mode"] } as const;
  return recettes(titres[groupe][0], periode, titres[groupe][1], lignes, true);
}

function recettes(titre: string, periode: string, libelleCle: string, lignes: { cle: string; montant: number; nb?: number }[], avecNombre: boolean): Tableau {
  const total = lignes.reduce((s, l) => s + l.montant, 0);
  return {
    titre,
    sousTitre: `Encaissements nets ${periode}`,
    colonnes: [
      { cle: "cle", libelle: libelleCle },
      ...(avecNombre ? [{ cle: "nb", libelle: "Paiements", type: "nombre" as const }] : []),
      { cle: "montant", libelle: "Montant", type: "fbu" },
      { cle: "part", libelle: "Part", type: "pct" },
    ],
    lignes: lignes.map((l) => ({ ...l, part: taux(l.montant, total) })),
    totaux: { cle: "Total", nb: lignes.reduce((s, l) => s + (l.nb ?? 0), 0), montant: total, part: total ? 100 : 0 },
  };
}
