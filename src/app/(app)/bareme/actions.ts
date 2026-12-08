"use server";

import { revalidatePath } from "next/cache";
import { ErreurMetier, verifierPermission, type UtilisateurCourant } from "@/lib/auth";
import { executer, type EtatAction } from "@/lib/actions";
import { journaliser } from "@/lib/audit";
import { lireMontant } from "@/lib/finance";
import { prisma } from "@/lib/prisma";
import { genererEcheances, recalculerRemises } from "@/lib/services/frais";

async function classe(u: UtilisateurCourant, id: string) {
  const c = await prisma.classe.findFirst({ where: { id, annee: { etablissementId: u.etablissementId } }, include: { annee: { include: { periodes: true } } } });
  if (!c) throw new ErreurMetier("Classe introuvable");
  return c;
}

export async function enregistrerBareme(classeId: string, _: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("bareme");
    const c = await classe(u, classeId);
    const types = await prisma.typeFrais.findMany({ where: { etablissementId: u.etablissementId, actif: true } });
    const periodes = [null, ...c.annee.periodes];

    const lignes: { classeId: string; typeFraisId: string; periodeId: string | null; montant: number }[] = [];
    for (const t of types) {
      for (const p of periodes) {
        const brut = f.get(`m_${t.id}_${p?.id ?? "ANNUEL"}`);
        if (typeof brut !== "string" || brut.trim() === "") continue;
        const montant = lireMontant(brut);
        if (montant == null) throw new ErreurMetier(`Montant invalide pour ${t.libelle}`);
        if (montant > 0) lignes.push({ classeId, typeFraisId: t.id, periodeId: p?.id ?? null, montant });
      }
    }

    await prisma.$transaction(async (tx) => {
      const avant = await tx.bareme.findMany({ where: { classeId, typeFrais: { actif: true } }, select: { typeFraisId: true, periodeId: true, montant: true } });
      await tx.bareme.deleteMany({ where: { classeId, typeFrais: { actif: true } } });
      if (lignes.length) await tx.bareme.createMany({ data: lignes });
      await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: "MODIFICATION", entite: "Bareme", entiteId: classeId, avant, apres: lignes.map(({ classeId: _c, ...l }) => l) });
    });
    revalidatePath("/bareme");
    return `Barème de ${c.nom} enregistré. Pensez à l'appliquer aux élèves déjà inscrits.`;
  });
}

export async function copierBareme(classeId: string, _: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("bareme");
    const source = await classe(u, classeId);
    const cibles = f.getAll("cibles").filter((v): v is string => typeof v === "string" && v !== classeId);
    if (!cibles.length) throw new ErreurMetier("Choisissez au moins une classe");
    const valides = await prisma.classe.findMany({ where: { id: { in: cibles }, anneeId: source.anneeId }, select: { id: true, nom: true } });
    const modele = await prisma.bareme.findMany({ where: { classeId } });
    await prisma.$transaction(async (tx) => {
      for (const c of valides) {
        await tx.bareme.deleteMany({ where: { classeId: c.id } });
        await tx.bareme.createMany({ data: modele.map((b) => ({ classeId: c.id, typeFraisId: b.typeFraisId, periodeId: b.periodeId, montant: b.montant, dateLimite: b.dateLimite })) });
      }
      await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: "COPIE", entite: "Bareme", entiteId: classeId, apres: { vers: valides.map((c) => c.nom) } });
    });
    revalidatePath("/bareme");
    return `Barème copié vers ${valides.map((c) => c.nom).join(", ")}`;
  });
}

// Ajoute les frais manquants aux élèves inscrits et, sur demande, met à jour
// les montants des lignes qui n'ont encore reçu aucun paiement.
export async function appliquerBareme(classeId: string, _: EtatAction, f: FormData) {
  return executer(async () => {
    const u = await verifierPermission("bareme");
    const c = await classe(u, classeId);
    const majMontants = f.get("majMontants") === "on";
    const [inscriptions, baremes] = await Promise.all([
      prisma.inscription.findMany({ where: { classeId, eleve: { statut: "ACTIF" } }, select: { id: true } }),
      prisma.bareme.findMany({ where: { classeId } }),
    ]);
    let ajoutees = 0;
    let modifiees = 0;
    // Par lots pour rester dans les limites de durée des transactions.
    for (let i = 0; i < inscriptions.length; i += 50) {
      const lot = inscriptions.slice(i, i + 50);
      await prisma.$transaction(async (tx) => {
        for (const ins of lot) {
          if (majMontants) {
            for (const b of baremes) {
              const r = await tx.echeance.updateMany({
                where: { inscriptionId: ins.id, typeFraisId: b.typeFraisId, periodeId: b.periodeId, imputations: { none: {} }, montantDu: { not: b.montant } },
                data: { montantDu: b.montant },
              });
              modifiees += r.count;
            }
          }
          const optionnels = (await tx.echeance.findMany({ where: { inscriptionId: ins.id, typeFrais: { obligatoire: false } }, select: { typeFraisId: true } })).map((e) => e.typeFraisId);
          ajoutees += await genererEcheances(tx, ins.id, optionnels);
          if (majMontants) await recalculerRemises(tx, ins.id);
        }
      }, { timeout: 60_000 });
    }
    await prisma.$transaction((tx) =>
      journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: "APPLICATION", entite: "Bareme", entiteId: classeId, apres: { classe: c.nom, eleves: inscriptions.length, ajoutees, modifiees } }),
    );
    revalidatePath("/bareme");
    return `${inscriptions.length} élève(s) : ${ajoutees} ligne(s) ajoutée(s), ${modifiees} montant(s) mis à jour`;
  });
}
