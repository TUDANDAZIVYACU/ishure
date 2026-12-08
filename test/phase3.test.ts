// Phase 3 : relances, portail parents, rapprochement bancaire. Base PostgreSQL vide requise.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("relances, portail parents et banque", async () => {
  process.env.DATABASE_URL = url;
  const { prisma } = await import("@/lib/prisma");
  const { genererEcheances } = await import("@/lib/services/frais");
  const { enregistrerPaiement } = await import("@/lib/services/paiements");
  const { envoyerRelances } = await import("@/lib/services/relances");
  const { elevesDuParent } = await import("@/lib/services/parents");
  const { importerReleve, delier, lier } = await import("@/lib/services/banque");
  const { MODELES_PAR_DEFAUT } = await import("@/lib/messagerie/modeles");

  const s = Date.now().toString(36).toUpperCase().slice(-5);
  let u: { id: string; etablissementId: string; etablissement: { nom: string; code: string } };
  const ins: string[] = [];
  const eleves: string[] = [];
  let modeles: Record<string, string> = {};
  let compteId = "";

  beforeAll(async () => {
    const etab = await prisma.etablissement.create({ data: { nom: "École P3", code: `Q${s}` } });
    const a = await prisma.utilisateur.create({ data: { etablissementId: etab.id, email: `qa${s}@x.bi`, nom: "Admin", role: "ADMIN" } });
    u = { ...a, etablissement: etab };
    const annee = await prisma.anneeScolaire.create({ data: { etablissementId: etab.id, libelle: "2026-2027", dateDebut: new Date("2026-09-01"), dateFin: new Date("2027-06-30"), active: true } });
    const tf = await prisma.typeFrais.create({ data: { etablissementId: etab.id, code: "MINERVAL", libelle: "Minerval" } });
    const classe = await prisma.classe.create({ data: { anneeId: annee.id, nom: "5e A" } });
    await prisma.bareme.create({ data: { classeId: classe.id, typeFraisId: tf.id, montant: 300_000, dateLimite: new Date("2026-09-15") } });
    const contacts = [
      { telephone: "79 11 22 33", email: `parent${s}@x.bi` },
      { telephone: null, email: `parent${s}@x.bi` }, // frère/sœur : même email parent
      { telephone: "61 00 00 00", email: null },
    ];
    for (const [i, c] of contacts.entries()) {
      const e = await prisma.eleve.create({ data: { etablissementId: etab.id, matricule: `M${i}`, nom: "KANEZA", prenom: `Enfant${i}` } });
      const t = await prisma.tuteur.create({ data: { etablissementId: etab.id, nom: "Parent", telephone: c.telephone, email: c.email } });
      await prisma.eleveTuteur.create({ data: { eleveId: e.id, tuteurId: t.id, lien: "Père", principal: true } });
      const n = await prisma.inscription.create({ data: { eleveId: e.id, anneeId: annee.id, classeId: classe.id } });
      await prisma.$transaction((tx) => genererEcheances(tx, n.id));
      ins.push(n.id);
      eleves.push(e.id);
    }
    await prisma.modeleRelance.createMany({ data: MODELES_PAR_DEFAUT.map((m) => ({ ...m, etablissementId: etab.id })) });
    modeles = Object.fromEntries((await prisma.modeleRelance.findMany({ where: { etablissementId: etab.id } })).map((m) => [m.canal, m.id]));
    compteId = (await prisma.compteBancaire.create({ data: { etablissementId: etab.id, banque: "BANCOBU", numero: "001" } })).id;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("refuse d'envoyer sans fournisseur configuré", async () => {
    vi.stubEnv("RELANCES_SIMULATION", "");
    vi.stubEnv("TWILIO_ACCOUNT_SID", "");
    await expect(envoyerRelances(u, ins, modeles.SMS)).rejects.toThrow(/fournisseur/i);
  });

  it("envoie les SMS via Twilio, ignore les élèves sans téléphone, puis évite les doublons", async () => {
    vi.stubEnv("RELANCES_SIMULATION", "");
    vi.stubEnv("TWILIO_ACCOUNT_SID", "AC1");
    vi.stubEnv("TWILIO_AUTH_TOKEN", "tok");
    vi.stubEnv("TWILIO_FROM", "ECOLE");
    const appels: { url: string; body: string }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      appels.push({ url, body: String(init.body) });
      return new Response(JSON.stringify({ sid: "SM123" }), { status: 201 });
    }));
    const b = await envoyerRelances(u, ins, modeles.SMS);
    expect(b.envoyees).toBe(2);
    expect(b.ignorees).toEqual([{ raison: "pas de contact pour ce canal", nb: 1 }]);
    expect(appels[0].url).toBe("https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json");
    const corps = new URLSearchParams(appels[0].body);
    expect(corps.get("To")).toBe("+25779112233");
    expect(corps.get("From")).toBe("ECOLE");
    expect(corps.get("Body")).toContain("300 000 FBu");
    const again = await envoyerRelances(u, ins, modeles.SMS);
    expect(again.envoyees).toBe(0);
    expect(await prisma.relance.count({ where: { inscriptionId: ins[0], statut: "ENVOYEE", idExterne: "SM123" } })).toBe(1);
  });

  it("envoie le modèle WhatsApp approuvé avec ses paramètres et trace les échecs", async () => {
    vi.stubEnv("RELANCES_SIMULATION", "");
    vi.stubEnv("WHATSAPP_TOKEN", "t");
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "555");
    vi.stubEnv("WHATSAPP_TEMPLATE", "rappel_frais");
    let corps: { to: string; template: { name: string; components: { parameters: { text: string }[] }[] } } | null = null;
    let n = 0;
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      n++;
      if (n === 1) { corps = JSON.parse(String(init.body)); return new Response(JSON.stringify({ messages: [{ id: "wamid.1" }] })); }
      return new Response(JSON.stringify({ error: { message: "Numéro invalide" } }), { status: 400 });
    }));
    const b = await envoyerRelances(u, [ins[0], ins[2]], modeles.WHATSAPP, 0);
    expect(b).toMatchObject({ envoyees: 1, echecs: 1 });
    expect(corps!.to).toBe("25779112233");
    expect(corps!.template.name).toBe("rappel_frais");
    expect(corps!.template.components[0].parameters.map((p) => p.text)).toEqual(["Enfant0 KANEZA", "5e A", "300 000 FBu", "École P3"]);
    expect(await prisma.relance.findFirst({ where: { inscriptionId: ins[2], statut: "ECHEC" } })).toMatchObject({ erreur: "Numéro invalide" });
  });

  it("le compte parent voit tous les enfants portant son email, et seulement eux", async () => {
    const parent = await prisma.utilisateur.create({ data: { etablissementId: u.etablissementId, email: `parent${s}@x.bi`, nom: "Parent", role: "PARENT" } });
    const vus = await elevesDuParent(parent);
    expect(vus.sort()).toEqual([eleves[0], eleves[1]].sort());
  });

  it("importe un relevé, rapproche automatiquement et laisse les cas ambigus", async () => {
    const p1 = await enregistrerPaiement({ ...u }, { inscriptionId: ins[0], montant: 100_000, mode: "BANQUE", reference: "BD-1001" });
    const p2 = await enregistrerPaiement({ ...u }, { inscriptionId: ins[1], montant: 50_000, mode: "BANQUE", reference: "BD-2002" });
    const p3 = await enregistrerPaiement({ ...u }, { inscriptionId: ins[2], montant: 50_000, mode: "BANQUE", reference: "XX-9" });
    const p4 = await enregistrerPaiement({ ...u }, { inscriptionId: ins[2], montant: 70_000, mode: "BANQUE", reference: "YY-1" });
    const p5 = await enregistrerPaiement({ ...u }, { inscriptionId: ins[1], montant: 70_000, mode: "BANQUE", reference: "YY-2" });
    const jour = new Date().toLocaleDateString("fr-FR", { timeZone: "Africa/Bujumbura" });
    const csv = `Date;Libellé;Montant;Référence\n${jour};VERSEMENT KANEZA;100 000;\n${jour};VERSEMENT BD 2002;50 000;\n${jour};VERSEMENT;50 000;\n${jour};FRAIS TENUE;-2 000;\n${jour};VERSEMENT;70 000;`; // 70 000 : deux candidats, ambigu
    const r = await importerReleve(u, compteId, csv);
    expect(r).toMatchObject({ importees: 5, doublons: 0 });
    // BD-2002 par référence ; puis 100 000 (seul candidat) et le 50 000 restant (devenu unique).
    expect(r.rapproches).toBe(3);
    const lies = await prisma.mouvementBancaire.findMany({ where: { compteId, paiementId: { not: null } } });
    expect(lies.find((m) => m.libelle.includes("BD 2002"))?.paiementId).toBe(p2.id);
    expect(lies.find((m) => m.montant === 100_000)?.paiementId).toBe(p1.id);
    expect(lies.find((m) => m.montant === 50_000 && !m.libelle.includes("BD"))?.paiementId).toBe(p3.id);
    expect(lies.some((m) => m.paiementId === p4.id || m.paiementId === p5.id)).toBe(false);
    expect((await importerReleve(u, compteId, csv)).doublons).toBe(5);
    const m = lies.find((x) => x.paiementId === p1.id)!;
    await expect(lier(u, m.id, p2.id)).rejects.toThrow(/déjà/);
    await delier(u, m.id);
    await lier(u, m.id, p1.id);
  });
});
