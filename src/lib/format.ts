// Montants en FBu : entiers, sans décimales, séparateur de milliers français.
const fbu = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

export function formatFBu(montant: number): string {
  return `${fbu.format(Math.round(montant))} FBu`;
}

// Arrondi cohérent d'un montant calculé (ex. réduction en %) : à l'unité la plus proche.
export function arrondirFBu(valeur: number): number {
  return Math.round(valeur);
}

// Montant d'une réduction en pourcentage, arrondi à l'unité.
export function remisePourcentage(montant: number, pourcentage: number): number {
  return arrondirFBu((montant * pourcentage) / 100);
}

const dateFr = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" });
export function formatDate(d: Date | string): string {
  return dateFr.format(typeof d === "string" ? new Date(d) : d);
}

// Valeur pour <input type="date">.
export function dateInput(d: Date | null | undefined): string {
  return d ? d.toISOString().slice(0, 10) : "";
}

export const LIBELLES_MODES: Record<string, string> = {
  ESPECES: "Espèces",
  BANQUE: "Banque",
  LUMICASH: "Lumicash",
  ECOCASH: "Ecocash",
};
