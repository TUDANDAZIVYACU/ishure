// Tests d'intégration contre une vraie base PostgreSQL vide (migrations appliquées).
// Lancer avec : TEST_DATABASE_URL=postgresql://... npm test
import { beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("parcours complet : barème → inscription → paiement → reçu → annulation", async () => {
  process.env.DATABASE_URL = url;
  const { prisma } = await import("@/lib/prisma");
  const { genererEcheances, recalculerRemises, situationInscription } = await import("@/lib/services/frais");
  const { enregistrerPaiement, annulerPaiement, journeeComptable } = await import("@/lib/services/paiements");
  const { genererRecuPdf } = await import("@/lib/services/recu-pdf");
  const { chargerRecu, donneesRecu } = await import("@/lib/services/recus");

  const suffixe = Date.now().toString(36).toUpperCase().slice(-5);
  let caissier: { id: string; etablissementId: string; etablissement: { code: string } };
  let admin: { id: string; etablissementId: string };
  let inscriptionId = "";
  const types: Record<string, string> = {};

  beforeAll(async () => {
    const etab = await prisma.etablissement.create({ data: { nom: "École test", code: `T${suffixe}` } });
    admin = await prisma.utilisateur.create({ data: { etablissementId: etab.id, email: `a${suffixe}@x.bi`, nom: "Admin", role: "ADMIN", clerkUserId: `ca${suffixe}` } });
    const c = await prisma.utilisateur.create({ data: { etablissementId: etab.id, email: `c${suffixe}@x.bi`, nom: "Caissier", role: "COMPTABLE", clerkUserId: `cc${suffixe}` } });
    caissier = { ...c, etablissement: { code: etab.code } };
    const annee = await prisma.anneeScolaire.create({
      data: {
        etablissementId: etab.id, libelle: "2026-2027", dateDebut: new Date("2026-09-01"), dateFin: new Date("2027-06-30"), active: true,
        periodes: { create: [1, 2, 3].map((n) => ({ numero: n, libelle: `T${n}`, dateDebut: new Date(`202${n === 1 ? 6 : 7}-0${n === 1 ? 9 : n === 2 ? 1 : 4}-01`), dateFin: new Date("2027-06-30") })) },
      },
      include: { periodes: true },
    });
    for (const [i, [code, obligatoire]] of ([["INSCRIPTION", true], ["MINERVAL", true], ["CANTINE", false]] as const).entries()) {
      const t = await prisma.typeFrais.create({ data: { etablissementId: etab.id, code, libelle: code, obligatoire, ordre: i } });
      types[code] = t.id;
    }
    const classe = await prisma.classe.create({ data: { anneeId: annee.id, nom: "7e A" } });
    await prisma.bareme.createMany({
      data: [
        { classeId: classe.id, typeFraisId: types.INSCRIPTION, periodeId: null, montant: 20_000, dateLimite: new Date("2026-09-01") },
        ...annee.periodes.map((p) => ({ classeId: classe.id, typeFraisId: types.MINERVAL, periodeId: p.id, montant: 100_000 })),
        ...annee.periodes.map((p) => ({ classeId: classe.id, typeFraisId: types.CANTINE, periodeId: p.id, montant: 30_000 })),
      ],
    });
    const eleve = await prisma.eleve.create({ data: { etablissementId: etab.id, matricule: "E1", nom: "NDAYISHIMIYE", prenom: "Aline" } });
    const ins = await prisma.inscription.create({ data: { eleveId: eleve.id, anneeId: annee.id, classeId: classe.id } });
    inscriptionId = ins.id;
  });

  it("génère les frais obligatoires seulement, puis le service choisi", async () => {
    expect(await prisma.$transaction((tx) => genererEcheances(tx, inscriptionId))).toBe(4);
    expect(await prisma.$transaction((tx) => genererEcheances(tx, inscriptionId))).toBe(0); // idempotent
    expect(await prisma.$transaction((tx) => genererEcheances(tx, inscriptionId, [types.CANTINE]))).toBe(3);
    const s = await situationInscription(inscriptionId);
    expect(s.totalDu).toBe(20_000 + 300_000 + 90_000);
  });

  it("applique une réduction validée (bourse 50 % sur le minerval)", async () => {
    await prisma.reduction.create({ data: { inscriptionId, type: "BOURSE", typeFraisId: types.MINERVAL, pourcentage: 50, statut: "VALIDEE", demandeParId: admin.id } });
    await prisma.$transaction((tx) => recalculerRemises(tx, inscriptionId));
    const s = await situationInscription(inscriptionId);
    expect(s.totalDu).toBe(20_000 + 150_000 + 90_000);
  });

  let premierPaiementId = "";
  it("encaisse, impute automatiquement et numérote le reçu", async () => {
    const p = await enregistrerPaiement(caissier, { inscriptionId, montant: 100_000, mode: "ESPECES" });
    premierPaiementId = p.id;
    expect(p.recu?.numero).toBe(`${caissier.etablissement.code}-${journeeComptable().getUTCFullYear()}-000001`);
    const s = await situationInscription(inscriptionId);
    expect(s.totalPaye).toBe(100_000);
    expect(s.soldeNet).toBe(260_000 - 100_000);
    const insc = s.lignes.find((l) => l.libelle === "INSCRIPTION")!;
    expect(insc.reste).toBe(0);
  });

  it("refuse une référence mobile money manquante ou déjà utilisée", async () => {
    await expect(enregistrerPaiement(caissier, { inscriptionId, montant: 5_000, mode: "LUMICASH" })).rejects.toThrow(/référence/);
    await enregistrerPaiement(caissier, { inscriptionId, montant: 5_000, mode: "LUMICASH", reference: "LC123" });
    await expect(enregistrerPaiement(caissier, { inscriptionId, montant: 5_000, mode: "LUMICASH", reference: "LC123" })).rejects.toThrow(/déjà/);
  });

  it("garde l'excédent en avance et respecte une répartition manuelle", async () => {
    const s0 = await situationInscription(inscriptionId);
    const cantine = s0.lignes.find((l) => l.typeFraisId === types.CANTINE && l.reste > 0)!;
    const p = await enregistrerPaiement(caissier, { inscriptionId, montant: 40_000, mode: "ECOCASH", reference: "EC9", repartition: [{ echeanceId: cantine.id, montant: 30_000 }] });
    expect(p.recu?.numero.endsWith("000003")).toBe(true);
    const s = await situationInscription(inscriptionId);
    expect(s.avance).toBe(10_000);
    await expect(
      enregistrerPaiement(caissier, { inscriptionId, montant: 10_000, mode: "ESPECES", repartition: [{ echeanceId: cantine.id, montant: 1 }] }),
    ).rejects.toThrow(/reste/);
  });

  it("encaissements simultanés : numéros de reçu uniques, jamais de sur-imputation", async () => {
    const avant = await situationInscription(inscriptionId);
    const resultats = await Promise.allSettled(
      Array.from({ length: 5 }, () => enregistrerPaiement(caissier, { inscriptionId, montant: 50_000, mode: "ESPECES" })),
    );
    const ok = resultats.filter((r) => r.status === "fulfilled").map((r) => (r as PromiseFulfilledResult<Awaited<ReturnType<typeof enregistrerPaiement>>>).value);
    expect(new Set(ok.map((p) => p.recu?.numero)).size).toBe(ok.length);
    const apres = await situationInscription(inscriptionId);
    expect(apres.lignes.every((l) => l.paye <= l.montantDu - l.montantRemise)).toBe(true);
    expect(apres.totalPaye + apres.avance - (avant.totalPaye + avant.avance)).toBe(50_000 * ok.length);
  });

  it("annule par écriture inverse et restaure le solde", async () => {
    const avant = await situationInscription(inscriptionId);
    await expect(annulerPaiement(admin, premierPaiementId, "x")).rejects.toThrow(/motif/);
    const inv = await annulerPaiement(admin, premierPaiementId, "Erreur de saisie");
    expect(inv.montant).toBe(-100_000);
    const apres = await situationInscription(inscriptionId);
    expect(apres.totalPaye).toBe(avant.totalPaye - 100_000);
    const orig = await prisma.paiement.findUniqueOrThrow({ where: { id: premierPaiementId }, include: { recu: true } });
    expect(orig.statut).toBe("ANNULE");
    expect(orig.recu).not.toBeNull(); // le reçu reste archivé
    await expect(annulerPaiement(admin, premierPaiementId, "Encore une fois")).rejects.toThrow(/déjà/);
    expect(await prisma.journalAudit.count({ where: { entiteId: premierPaiementId, action: "ANNULATION" } })).toBe(1);
  });

  it("génère le PDF du reçu, avec mention ANNULÉ", async () => {
    const r = await prisma.recu.findUniqueOrThrow({ where: { paiementId: premierPaiementId } });
    const recu = (await chargerRecu(r.id, caissier.etablissementId))!;
    const d = await donneesRecu(recu, false);
    expect(d.annule).toBe(true);
    const pdf = await genererRecuPdf(d);
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe("%PDF-");
  });

  it("bloque toute écriture une fois la caisse du jour clôturée", async () => {
    await prisma.clotureCaisse.create({
      data: { etablissementId: caissier.etablissementId, date: journeeComptable(), totalEspeces: 0, totalBanque: 0, totalLumicash: 0, totalEcocash: 0, clotureParId: admin.id },
    });
    await expect(enregistrerPaiement(caissier, { inscriptionId, montant: 1_000, mode: "ESPECES" })).rejects.toThrow(/clôturée/);
  });
});
