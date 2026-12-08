// Modèles de relance : variables entre accolades, remplacées à l'envoi.
export const VARIABLES = ["eleve", "classe", "solde", "echu", "dateLimite", "etablissement", "tuteur"] as const;

export function remplir(modele: string, v: Record<string, string>): string {
  return modele.replace(/\{(\w+)\}/g, (m, cle: string) => v[cle] ?? m);
}

export const MODELES_PAR_DEFAUT = [
  {
    nom: "Rappel SMS",
    canal: "SMS" as const,
    contenu: "{etablissement} : bonjour {tuteur}, il reste {solde} à payer pour {eleve} ({classe}). Merci de régulariser avant le {dateLimite}.",
  },
  {
    nom: "Rappel WhatsApp",
    canal: "WHATSAPP" as const,
    contenu: "Bonjour {tuteur}, {etablissement} vous rappelle qu'il reste {solde} à payer pour {eleve} ({classe}), dont {echu} échu. Merci.",
  },
  {
    nom: "Rappel email",
    canal: "EMAIL" as const,
    contenu: "Bonjour {tuteur},\n\nNous vous rappelons qu'il reste {solde} à payer pour les frais scolaires de {eleve} ({classe}), dont {echu} déjà échu.\nMerci de régulariser avant le {dateLimite}.\n\nCordialement,\n{etablissement}",
  },
];

// Numéro burundais au format international : « 79 12 34 56 » → « +25779123456 ».
export function normaliserTelephone(brut: string | null | undefined): string | null {
  if (!brut) return null;
  let n = brut.replace(/[^\d+]/g, "");
  if (n.startsWith("00")) n = `+${n.slice(2)}`;
  if (/^\d{8}$/.test(n)) n = `+257${n}`;
  if (/^257\d{8}$/.test(n)) n = `+${n}`;
  return /^\+\d{8,15}$/.test(n) ? n : null;
}
