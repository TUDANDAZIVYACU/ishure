// Règles de calcul métier, sans accès à la base : testables isolément.
// Tous les montants sont des entiers en FBu.

export type LigneDue = {
  id: string;
  montantDu: number;
  montantRemise: number;
  paye: number; // somme des imputations (contrepassations incluses)
  ordre: number; // ordre d'imputation du type de frais
  dateLimite: Date | null;
};

export function resteDu(l: Pick<LigneDue, "montantDu" | "montantRemise" | "paye">): number {
  return Math.max(l.montantDu - l.montantRemise - l.paye, 0);
}

// Ordre d'imputation automatique : échéance la plus ancienne d'abord, puis ordre du type de frais.
export function trierPourImputation<T extends LigneDue>(lignes: T[]): T[] {
  return [...lignes].sort((a, b) => {
    const da = a.dateLimite?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const db = b.dateLimite?.getTime() ?? Number.MAX_SAFE_INTEGER;
    if (da !== db) return da - db;
    return a.ordre - b.ordre;
  });
}

export type ResultatImputation = {
  imputations: { echeanceId: string; montant: number }[];
  avance: number; // part non imputée, au crédit de l'élève
};

export function imputerAutomatiquement(montant: number, lignes: LigneDue[]): ResultatImputation {
  if (!Number.isInteger(montant) || montant <= 0) throw new Error("Montant invalide");
  let restant = montant;
  const imputations: ResultatImputation["imputations"] = [];
  for (const l of trierPourImputation(lignes)) {
    if (restant === 0) break;
    const r = resteDu(l);
    if (r === 0) continue;
    const m = Math.min(r, restant);
    imputations.push({ echeanceId: l.id, montant: m });
    restant -= m;
  }
  return { imputations, avance: restant };
}

// Imputation choisie par le caissier : chaque ligne ≤ son reste, total ≤ montant payé.
export function verifierImputationManuelle(
  montant: number,
  choix: { echeanceId: string; montant: number }[],
  lignes: LigneDue[],
): ResultatImputation {
  if (!Number.isInteger(montant) || montant <= 0) throw new Error("Montant invalide");
  const parId = new Map(lignes.map((l) => [l.id, l]));
  let total = 0;
  const imputations = choix.filter((c) => c.montant !== 0);
  for (const c of imputations) {
    const l = parId.get(c.echeanceId);
    if (!l) throw new Error("Ligne de frais inconnue");
    if (!Number.isInteger(c.montant) || c.montant < 0) throw new Error("Montant de ligne invalide");
    if (c.montant > resteDu(l)) throw new Error("Le montant d'une ligne dépasse son reste dû");
    total += c.montant;
  }
  if (total > montant) throw new Error("La répartition dépasse le montant payé");
  return { imputations, avance: montant - total };
}

export type ReductionValidee = {
  typeFraisId: string | null; // nul = tous les frais obligatoires
  pourcentage: number | null;
  montant: number | null; // montant fixe total, réparti sur les lignes concernées
};

export type LignePourRemise = {
  id: string;
  typeFraisId: string;
  obligatoire: boolean;
  montantDu: number;
  ordre: number;
  dateLimite: Date | null;
};

// Remise totale par ligne de frais, plafonnée au montant dû. Arrondi à l'unité.
export function calculerRemises(lignes: LignePourRemise[], reductions: ReductionValidee[]): Map<string, number> {
  const remises = new Map(lignes.map((l) => [l.id, 0]));
  const triees = trierPourImputation(lignes.map((l) => ({ ...l, montantRemise: 0, paye: 0 })));
  for (const r of reductions) {
    const cibles = triees.filter((l) => (r.typeFraisId ? l.typeFraisId === r.typeFraisId : l.obligatoire));
    if (r.pourcentage != null) {
      const p = Math.min(Math.max(r.pourcentage, 0), 100);
      for (const l of cibles) remises.set(l.id, remises.get(l.id)! + Math.round((l.montantDu * p) / 100));
    } else if (r.montant != null) {
      let restant = Math.max(r.montant, 0);
      for (const l of cibles) {
        if (restant === 0) break;
        const dispo = l.montantDu - remises.get(l.id)!;
        const m = Math.min(Math.max(dispo, 0), restant);
        remises.set(l.id, remises.get(l.id)! + m);
        restant -= m;
      }
    }
  }
  for (const l of lignes) remises.set(l.id, Math.min(remises.get(l.id)!, l.montantDu));
  return remises;
}

export function formaterNumeroRecu(code: string, annee: number, n: number): string {
  return `${code}-${annee}-${String(n).padStart(6, "0")}`;
}

// Convertit une saisie (« 150 000 », « 150.000 ») en entier FBu.
export function lireMontant(saisie: string | null | undefined): number | null {
  if (saisie == null) return null;
  const nettoye = String(saisie).replace(/[\s  .,]/g, "");
  if (!/^\d+$/.test(nettoye)) return null;
  const n = Number(nettoye);
  return Number.isSafeInteger(n) ? n : null;
}

// Montant en toutes lettres (français, orthographe traditionnelle), pour les reçus.
const UNITES = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize"];
const DIZAINES = ["", "dix", "vingt", "trente", "quarante", "cinquante", "soixante"];

function moinsDeCent(n: number): string {
  if (n <= 16) return UNITES[n];
  if (n < 20) return `dix-${UNITES[n - 10]}`;
  if (n < 70) {
    const d = Math.floor(n / 10), u = n % 10;
    return u === 0 ? DIZAINES[d] : u === 1 ? `${DIZAINES[d]} et un` : `${DIZAINES[d]}-${UNITES[u]}`;
  }
  if (n < 80) return n === 71 ? "soixante et onze" : `soixante-${moinsDeCent(n - 60)}`;
  return n === 80 ? "quatre-vingts" : `quatre-vingt-${moinsDeCent(n - 80)}`;
}

function moinsDeMille(n: number, final: boolean): string {
  const c = Math.floor(n / 100), r = n % 100;
  let s = "";
  if (c === 1) s = "cent";
  else if (c > 1) s = `${UNITES[c]} cent${r === 0 && final ? "s" : ""}`;
  if (r) s = s ? `${s} ${moinsDeCent(r)}` : moinsDeCent(r);
  if (!final && s.endsWith("quatre-vingts")) s = s.slice(0, -1);
  return s;
}

export function enLettres(n: number): string {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error("Montant invalide");
  if (n === 0) return "zéro";
  const parties: string[] = [];
  const echelles: [number, string, string][] = [[1e9, "milliard", "milliards"], [1e6, "million", "millions"]];
  let reste = n;
  for (const [v, sing, plur] of echelles) {
    const q = Math.floor(reste / v);
    if (q) parties.push(`${moinsDeMille(q, true)} ${q > 1 ? plur : sing}`);
    reste %= v;
  }
  const milliers = Math.floor(reste / 1000);
  if (milliers) parties.push(milliers === 1 ? "mille" : `${moinsDeMille(milliers, false)} mille`);
  reste %= 1000;
  if (reste) parties.push(moinsDeMille(reste, true));
  return parties.join(" ");
}
