// Tableau de données générique : affiché à l'écran et exporté en Excel ou PDF.
export type TypeColonne = "texte" | "fbu" | "nombre" | "pct" | "date";

export type Colonne = { cle: string; libelle: string; type?: TypeColonne };
export type Valeur = string | number | Date | null;

export type Tableau = {
  titre: string;
  sousTitre?: string;
  colonnes: Colonne[];
  lignes: Record<string, Valeur>[];
  totaux?: Record<string, Valeur>;
  liens?: (string | null)[]; // lien de chaque ligne (affichage écran uniquement)
};

export function formaterValeur(v: Valeur, type: TypeColonne = "texte"): string {
  if (v == null || v === "") return "–";
  if (type === "fbu" && typeof v === "number") return `${new Intl.NumberFormat("fr-FR").format(v)} FBu`;
  if (type === "nombre" && typeof v === "number") return new Intl.NumberFormat("fr-FR").format(v);
  if (type === "pct" && typeof v === "number") return `${v} %`;
  if (v instanceof Date) return v.toLocaleDateString("fr-FR", { timeZone: "UTC" });
  return String(v);
}

export function taux(paye: number, du: number): number {
  return du > 0 ? Math.round((paye / du) * 1000) / 10 : 0;
}
