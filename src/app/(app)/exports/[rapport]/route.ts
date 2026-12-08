import type { NextRequest } from "next/server";
import { ErreurMetier, verifierPermission } from "@/lib/auth";
import { anneeActive } from "@/lib/annee";
import { dateInput } from "@/lib/format";
import { lireMontant } from "@/lib/finance";
import type { Permission } from "@/lib/roles";
import type { Tableau } from "@/lib/tableau";
import { tableauCaisse } from "@/lib/services/caisse";
import { tableauVersPdf, tableauVersXlsx } from "@/lib/services/export";
import { journeeComptable } from "@/lib/services/paiements";
import { tableauClasses, tableauDebiteurs, tableauEcheancier, tableauRecettes, type Regroupement } from "@/lib/services/rapports";

const PERMISSIONS: Record<string, Permission> = {
  classes: "soldes", debiteurs: "soldes", echeancier: "soldes", recettes: "rapports", caisse: "caisse",
};
const JOUR = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: NextRequest, { params }: { params: Promise<{ rapport: string }> }) {
  const { rapport } = await params;
  const permission = PERMISSIONS[rapport];
  if (!permission) return new Response("Rapport inconnu", { status: 404 });
  let u;
  try {
    u = await verifierPermission(permission);
  } catch (e) {
    if (e instanceof ErreurMetier) return new Response(e.message, { status: 403 });
    throw e;
  }

  const sp = req.nextUrl.searchParams;
  const aujourdhui = dateInput(journeeComptable());
  const jour = (k: string, d: string) => (JOUR.test(sp.get(k) ?? "") ? sp.get(k)! : d);
  let tableau: Tableau;

  if (rapport === "recettes" || rapport === "caisse") {
    if (rapport === "caisse") tableau = await tableauCaisse(u.etablissementId, jour("jour", aujourdhui));
    else {
      const groupe = (["jour", "classe", "mode", "frais"].includes(sp.get("groupe") ?? "") ? sp.get("groupe") : "jour") as Regroupement;
      const du = jour("du", aujourdhui);
      tableau = await tableauRecettes(u.etablissementId, du, jour("au", du), groupe);
    }
  } else {
    const annee = await anneeActive(u.etablissementId);
    if (!annee) return new Response("Aucune année active", { status: 400 });
    const classeId = sp.get("classe") || undefined;
    if (rapport === "classes") tableau = await tableauClasses(u.etablissementId, annee);
    else if (rapport === "echeancier") tableau = await tableauEcheancier(u.etablissementId, annee, classeId);
    else tableau = await tableauDebiteurs(u.etablissementId, annee, { classeId, minimum: lireMontant(sp.get("min")) ?? 1, echusSeulement: sp.get("echus") === "1" });
  }

  const nom = `${rapport}-${aujourdhui}`;
  if (sp.get("format") === "pdf") {
    const pdf = await tableauVersPdf(tableau, u.etablissement.nom);
    return new Response(Buffer.from(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${nom}.pdf"`, "Cache-Control": "no-store" } });
  }
  const xlsx = await tableauVersXlsx(tableau, u.etablissement.nom);
  return new Response(new Uint8Array(xlsx), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${nom}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
