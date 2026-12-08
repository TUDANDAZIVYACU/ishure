import { ErreurMetier, getUtilisateurCourant, verifierPermission } from "@/lib/auth";
import { elevesDuParent } from "@/lib/services/parents";
import { journaliser } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { genererRecuPdf } from "@/lib/services/recu-pdf";
import { chargerRecu, donneesRecu } from "@/lib/services/recus";

// Chaque génération est comptée : à partir de la deuxième, le reçu porte la mention DUPLICATA.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  // Parent : copie de ses propres reçus, sans compter d'impression.
  const courant = await getUtilisateurCourant();
  if (courant?.role === "PARENT" && courant.actif) {
    const recu = await chargerRecu(id, courant.etablissementId);
    if (!recu || !(await elevesDuParent(courant)).includes(recu.paiement.inscription.eleveId)) {
      return new Response("Reçu introuvable", { status: 404 });
    }
    const pdf = await genererRecuPdf(await donneesRecu(recu, true));
    return new Response(Buffer.from(pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="recu-${recu.numero}.pdf"`, "Cache-Control": "no-store" },
    });
  }

  let u;
  try {
    u = await verifierPermission("recus");
  } catch (e) {
    if (e instanceof ErreurMetier) return new Response(e.message, { status: 403 });
    throw e;
  }
  const recu = await chargerRecu(id, u.etablissementId);
  if (!recu) return new Response("Reçu introuvable", { status: 404 });

  const maj = await prisma.$transaction(async (tx) => {
    const r = await tx.recu.update({ where: { id }, data: { nbImpressions: { increment: 1 } } });
    if (r.nbImpressions > 1) {
      await journaliser(tx, { etablissementId: u.etablissementId, utilisateurId: u.id, action: "DUPLICATA", entite: "Recu", entiteId: id, apres: { numero: r.numero, impression: r.nbImpressions } });
    }
    return r;
  });

  const pdf = await genererRecuPdf(await donneesRecu(recu, maj.nbImpressions > 1));
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="recu-${recu.numero}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
