// Phase 2 : soldes, débiteurs, caisse, rapports, exports. Base PostgreSQL vide requise.
import { beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("soldes, caisse et rapports", async () => {
  process.env.DATABASE_URL = url;
  const { prisma } = await import("@/lib/prisma");
  const { genererEcheances, situationInscription } = await import("@/lib/services/frais");
  const { enregistrerPaiement, annulerPaiement, journeeComptable } = await import("@/lib/services/paiements");
  const { soldesAnnee, regrouperParClasse } = await import("@/lib/services/soldes");
  const { tableauDebiteurs, tableauRecettes, tableauEcheancier } = await import("@/lib/services/rapports");
  const { journalCaisse, cloturerCaisse } = await import("@/lib/services/caisse");
  const { tableauVersPdf, tableauVersXlsx } = await import("@/lib/services/export");
  const { dateInput } = await import("@/lib/format");

  const s = Date.now().toString(36).toUpperCase().slice(-5);
  let etabId = "";
  let caissier: { id: string; etablissementId: string; etablissement: { code: string } };
  let admin: { id: string; etablissementId: string };
  let annee: { id: string; libelle: string };
  const inscriptions: string[] = [];
  const aujourdhui = dateInput(journeeComptable());

  beforeAll(async () => {
    const etab = await prisma.etablissement.create({ data: { nom: "École P2", code: `P${s}` } });
    etabId = etab.id;
    admin = await prisma.utilisateur.create({ data: { etablissementId: etab.id, email: `pa${s}@x.bi`, nom: "Admin", role: "ADMIN" } });
    const c = await prisma.utilisateur.create({ data: { etablissementId: etab.id, email: `pc${s}@x.bi`, nom: "Caissier", role: "COMPTABLE" } });
    caissier = { ...c, etablissement: { code: etab.code } };
    annee = await prisma.anneeScolaire.create({ data: { etablissementId: etab.id, libelle: "2026-2027", dateDebut: new Date("2026-09-01"), dateFin: new Date("2027-06-30"), active: true } });
    const p1 = await prisma.periode.create({ data: { anneeId: annee.id, numero: 1, libelle: "T1", dateDebut: new Date("2026-09-01"), dateFin: new Date("2026-12-20") } });
    const p2 = await prisma.periode.create({ data: { anneeId: annee.id, numero: 2, libelle: "T2", dateDebut: new Date("2099-01-05"), dateFin: new Date("2099-03-30") } });
    const min = await prisma.typeFrais.create({ data: { etablissementId: etab.id, code: "MINERVAL", libelle: "Minerval" } });
    for (const nom of ["6e A", "7e A"]) {
      const classe = await prisma.classe.create({ data: { anneeId: annee.id, nom } });
      await prisma.bareme.createMany({ data: [p1, p2].map((p) => ({ classeId: classe.id, typeFraisId: min.id, periodeId: p.id, montant: 100_000 })) });
      for (let i = 0; i < 2; i++) {
        const e = await prisma.eleve.create({ data: { etablissementId: etab.id, matricule: `${nom}-${i}`, nom: `N${i}`, prenom: nom } });
        const t = await prisma.tuteur.create({ data: { etablissementId: etab.id, nom: `Parent ${i}`, telephone: `+2577900000${i}` } });
        await prisma.eleveTuteur.create({ data: { eleveId: e.id, tuteurId: t.id, lien: "Mère", principal: true } });
        const ins = await prisma.inscription.create({ data: { eleveId: e.id, anneeId: annee.id, classeId: classe.id } });
        await prisma.$transaction((tx) => genererEcheances(tx, ins.id));
        inscriptions.push(ins.id);
      }
    }
    await enregistrerPaiement(caissier, { inscriptionId: inscriptions[0], montant: 200_000, mode: "ESPECES" }); // soldé
    await enregistrerPaiement(caissier, { inscriptionId: inscriptions[1], montant: 100_000, mode: "LUMICASH", reference: `L${s}` }); // T1 payé
    await enregistrerPaiement(caissier, { inscriptionId: inscriptions[2], montant: 250_000, mode: "ECOCASH", reference: `E${s}` }); // avance 50 000
    const annule = await enregistrerPaiement(caissier, { inscriptionId: inscriptions[3], montant: 30_000, mode: "ESPECES" });
    await annulerPaiement(admin, annule.id, "Erreur de saisie");
  });

  it("les soldes SQL concordent avec la situation détaillée de chaque élève", async () => {
    const soldes = await soldesAnnee(etabId, annee.id);
    expect(soldes).toHaveLength(4);
    for (const so of soldes) {
      const det = await situationInscription(so.inscriptionId);
      expect({ du: so.du, paye: so.paye, reste: so.reste, avance: so.avance, net: so.soldeNet })
        .toEqual({ du: det.totalDu, paye: det.totalPaye, reste: det.totalReste, avance: det.avance, net: det.soldeNet });
    }
    const parClasse = regrouperParClasse(soldes);
    expect(parClasse.map((c) => c.paye)).toEqual([300_000, 200_000]);
  });

  it("liste les débiteurs, avec le filtre des échéances dépassées", async () => {
    const tous = await tableauDebiteurs(etabId, annee, {});
    expect(tous.lignes.map((l) => l.soldeNet)).toEqual([200_000, 100_000]); // 7e A n°1 (annulé), 6e A n°1
    expect(tous.lignes[0].telephone).toBe("+25779000001");
    const echus = await tableauDebiteurs(etabId, annee, { echusSeulement: true });
    expect(echus.lignes).toHaveLength(1); // seul le T1 est échu ; l'élève à T1 payé n'apparaît pas
    expect(echus.lignes[0].echu).toBe(100_000);
  });

  it("l'échéancier totalise attendu, encaissé et reste par période", async () => {
    const t = await tableauEcheancier(etabId, annee);
    expect(t.lignes.map((l) => [l.periode, l.du, l.paye])).toEqual([["T1", 400_000, 300_000], ["T2", 400_000, 200_000]]);
  });

  it("le rapport du jour correspond au journal de caisse", async () => {
    const j = await journalCaisse(etabId, aujourdhui);
    expect(j.total).toBe(550_000);
    expect(j.totaux.ESPECES).toBe(200_000);
    for (const g of ["mode", "classe", "jour", "frais"] as const) {
      const r = await tableauRecettes(etabId, aujourdhui, aujourdhui, g);
      expect(r.totaux?.montant).toBe(550_000);
    }
  });

  it("la clôture enregistre les totaux, l'écart, et verrouille la journée", async () => {
    const c = await cloturerCaisse(admin, aujourdhui, 199_000, "Billet manquant");
    expect([c.totalEspeces, c.totalLumicash, c.totalEcocash, c.ecart]).toEqual([200_000, 100_000, 250_000, -1_000]);
    expect(await prisma.paiement.count({ where: { etablissementId: etabId, clotureId: c.id } })).toBe(5);
    await expect(cloturerCaisse(admin, aujourdhui, null, undefined)).rejects.toThrow(/déjà/);
    await expect(enregistrerPaiement(caissier, { inscriptionId: inscriptions[3], montant: 1_000, mode: "ESPECES" })).rejects.toThrow(/clôturée/);
  });

  it("exporte en Excel et en PDF", async () => {
    const t = await tableauDebiteurs(etabId, annee, {});
    const xlsx = await tableauVersXlsx(t, "École P2");
    expect(xlsx.subarray(0, 2).toString()).toBe("PK");
    const pdf = await tableauVersPdf(t, "École P2");
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe("%PDF-");
  });
});
