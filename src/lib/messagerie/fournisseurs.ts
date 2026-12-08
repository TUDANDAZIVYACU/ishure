import "server-only";
import type { Canal, Envoi, Fournisseur, ResultatEnvoi } from "@/lib/messagerie/types";

async function lireErreur(r: Response): Promise<string> {
  const texte = await r.text().catch(() => "");
  try {
    const j = JSON.parse(texte);
    return String(j.message ?? j.error?.message ?? j.error ?? texte).slice(0, 300);
  } catch {
    return `HTTP ${r.status} ${texte.slice(0, 200)}`;
  }
}

// SMS : Twilio (couvre tous les réseaux du Burundi ; l'expéditeur alphanumérique doit être
// pré-enregistré pour Lumitel).
export const twilio: Fournisseur = {
  nom: "twilio",
  canal: "SMS",
  configure: () => Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && (process.env.TWILIO_FROM || process.env.TWILIO_MESSAGING_SERVICE_SID)),
  async envoyer(e: Envoi): Promise<ResultatEnvoi> {
    const sid = process.env.TWILIO_ACCOUNT_SID!;
    const corps = new URLSearchParams({ To: e.destinataire, Body: e.message });
    if (process.env.TWILIO_MESSAGING_SERVICE_SID) corps.set("MessagingServiceSid", process.env.TWILIO_MESSAGING_SERVICE_SID);
    else corps.set("From", process.env.TWILIO_FROM!);
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: { Authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: corps,
    });
    if (!r.ok) return { ok: false, erreur: await lireErreur(r) };
    const j = (await r.json()) as { sid?: string };
    return { ok: true, idExterne: j.sid };
  },
};

// WhatsApp : API Cloud de Meta. Hors de la fenêtre de 24 h, seul un modèle pré-approuvé peut être
// envoyé : son nom est dans WHATSAPP_TEMPLATE, ses paramètres suivent WHATSAPP_TEMPLATE_PARAMS.
export const whatsappMeta: Fournisseur = {
  nom: "whatsapp-meta",
  canal: "WHATSAPP",
  configure: () => Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_TEMPLATE),
  async envoyer(e: Envoi): Promise<ResultatEnvoi> {
    const version = process.env.WHATSAPP_API_VERSION ?? "v26.0";
    const params = (process.env.WHATSAPP_TEMPLATE_PARAMS ?? "eleve,classe,solde,etablissement").split(",").map((p) => p.trim());
    const r = await fetch(`https://graph.facebook.com/${version}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: e.destinataire.replace(/^\+/, ""),
        type: "template",
        template: {
          name: process.env.WHATSAPP_TEMPLATE,
          language: { code: process.env.WHATSAPP_TEMPLATE_LANG ?? "fr" },
          components: [{ type: "body", parameters: params.map((p) => ({ type: "text", text: e.variables[p] ?? "" })) }],
        },
      }),
    });
    if (!r.ok) return { ok: false, erreur: await lireErreur(r) };
    const j = (await r.json()) as { messages?: { id: string }[] };
    return { ok: true, idExterne: j.messages?.[0]?.id };
  },
};

// Email : Resend.
export const resend: Fournisseur = {
  nom: "resend",
  canal: "EMAIL",
  configure: () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM),
  async envoyer(e: Envoi): Promise<ResultatEnvoi> {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [e.destinataire], subject: e.sujet ?? "Frais scolaires", text: e.message }),
    });
    if (!r.ok) return { ok: false, erreur: await lireErreur(r) };
    const j = (await r.json()) as { id?: string };
    return { ok: true, idExterne: j.id };
  },
};

// Mode test (RELANCES_SIMULATION=1) : rien n'est envoyé, tout est journalisé comme envoyé.
function simulation(canal: Canal): Fournisseur {
  return { nom: "simulation", canal, configure: () => true, envoyer: async () => ({ ok: true, idExterne: `sim-${Date.now()}` }) };
}

const REELS: Record<Canal, Fournisseur> = { SMS: twilio, WHATSAPP: whatsappMeta, EMAIL: resend };

export function fournisseur(canal: Canal): Fournisseur | null {
  if (process.env.RELANCES_SIMULATION === "1") return simulation(canal);
  const f = REELS[canal];
  return f.configure() ? f : null;
}

export function canauxDisponibles(): Record<Canal, boolean> {
  return { SMS: !!fournisseur("SMS"), WHATSAPP: !!fournisseur("WHATSAPP"), EMAIL: !!fournisseur("EMAIL") };
}
