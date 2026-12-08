export type Canal = "SMS" | "WHATSAPP" | "EMAIL";

export type Envoi = {
  destinataire: string; // téléphone E.164 (+257...) ou email
  message: string; // texte final, variables déjà remplacées
  sujet?: string; // email
  variables: Record<string, string>; // pour les modèles WhatsApp pré-approuvés
};

export type ResultatEnvoi = { ok: true; idExterne?: string } | { ok: false; erreur: string };

// Un fournisseur d'envoi interchangeable : changer de prestataire = écrire une nouvelle implémentation.
export interface Fournisseur {
  nom: string;
  canal: Canal;
  configure(): boolean;
  envoyer(e: Envoi): Promise<ResultatEnvoi>;
}
