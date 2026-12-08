import "server-only";
import { PDFDocument, StandardFonts, rgb, degrees, type PDFFont, type PDFPage } from "pdf-lib";
import { enLettres } from "@/lib/finance";
import { LIBELLES_MODES } from "@/lib/format";

export type DonneesRecu = {
  etablissement: { nom: string; adresse: string | null; telephone: string | null; email: string | null };
  numero: string;
  date: Date;
  eleve: { nom: string; prenom: string; matricule: string };
  classe: string;
  annee: string;
  payeur: string | null;
  mode: string;
  reference: string | null;
  montant: number;
  lignes: { libelle: string; montant: number }[];
  avance: number;
  resteAPayer: number;
  caissier: string;
  duplicata: boolean;
  annule: boolean;
};

// Les polices standard PDF ne couvrent que le jeu WinAnsi : on remplace les espaces fines de Intl.
const nettoyer = (s: string) => s.replace(/[  ]/g, " ").replace(/[’]/g, "'");
const fbu = (n: number) => nettoyer(`${new Intl.NumberFormat("fr-FR").format(n)} FBu`);

export async function genererRecuPdf(d: DonneesRecu): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Reçu ${d.numero}`);
  pdf.setAuthor(d.etablissement.nom);
  const page = pdf.addPage([419.53, 595.28]); // A5 portrait
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const gras = await pdf.embedFont(StandardFonts.HelveticaBold);
  const { width, height } = page.getSize();
  const marge = 32;
  let y = height - marge;

  const texte = (t: string, x: number, yy: number, taille = 10, police: PDFFont = normal, couleur = rgb(0, 0, 0)) =>
    page.drawText(nettoyer(t), { x, y: yy, size: taille, font: police, color: couleur });
  const aDroite = (t: string, xDroite: number, yy: number, taille = 10, police: PDFFont = normal) =>
    texte(t, xDroite - police.widthOfTextAtSize(nettoyer(t), taille), yy, taille, police);
  const ligneH = (yy: number, epaisseur = 0.5) =>
    page.drawLine({ start: { x: marge, y: yy }, end: { x: width - marge, y: yy }, thickness: epaisseur, color: rgb(0.6, 0.6, 0.6) });

  // En-tête établissement
  texte(d.etablissement.nom, marge, y, 14, gras);
  y -= 14;
  const contact = [d.etablissement.adresse, d.etablissement.telephone, d.etablissement.email].filter(Boolean).join(" · ");
  if (contact) { texte(contact, marge, y, 8, normal, rgb(0.3, 0.3, 0.3)); y -= 10; }
  y -= 6; ligneH(y, 1); y -= 22;

  texte("REÇU DE PAIEMENT", marge, y, 13, gras);
  aDroite(`N° ${d.numero}`, width - marge, y, 11, gras);
  y -= 14;
  aDroite(d.date.toLocaleString("fr-FR", { timeZone: "Africa/Bujumbura", dateStyle: "long", timeStyle: "short" }), width - marge, y, 9);
  y -= 22;

  const info = (lib: string, val: string) => { texte(lib, marge, y, 9, normal, rgb(0.35, 0.35, 0.35)); texte(val, marge + 90, y, 10, gras); y -= 15; };
  info("Élève", `${d.eleve.nom} ${d.eleve.prenom}`);
  info("Matricule", d.eleve.matricule);
  info("Classe", `${d.classe} · ${d.annee}`);
  if (d.payeur) info("Payé par", d.payeur);
  info("Mode", `${LIBELLES_MODES[d.mode] ?? d.mode}${d.reference ? ` · réf. ${d.reference}` : ""}`);
  y -= 6;

  // Détail
  ligneH(y + 4); y -= 10;
  texte("Frais réglés", marge, y, 9, gras); aDroite("Montant", width - marge, y, 9, gras); y -= 6;
  ligneH(y); y -= 14;
  for (const l of d.lignes) { texte(l.libelle, marge, y, 10); aDroite(fbu(l.montant), width - marge, y, 10); y -= 15; }
  if (d.avance > 0) { texte("Avance (crédit)", marge, y, 10); aDroite(fbu(d.avance), width - marge, y, 10); y -= 15; }
  ligneH(y + 6); y -= 12;
  texte("TOTAL PAYÉ", marge, y, 12, gras); aDroite(fbu(d.montant), width - marge, y, 12, gras); y -= 16;
  y = paragraphe(page, `Arrêté à la somme de ${enLettres(d.montant)} francs burundais.`, marge, y, width - 2 * marge, 9, normal);
  y -= 10;
  texte("Reste à payer pour l'année :", marge, y, 10); aDroite(fbu(d.resteAPayer), width - marge, y, 10, gras);
  y -= 40;

  texte(`Caissier : ${d.caissier}`, marge, y, 9);
  aDroite("Signature et cachet", width - marge, y, 9);
  texte("Ce reçu est émis par ordinateur et ne peut être modifié.", marge, marge, 7, normal, rgb(0.4, 0.4, 0.4));

  if (d.annule) tampon(page, gras, "ANNULÉ", rgb(0.85, 0.1, 0.1));
  else if (d.duplicata) tampon(page, gras, "DUPLICATA", rgb(0.2, 0.3, 0.8));

  return pdf.save();
}

function tampon(page: PDFPage, police: PDFFont, mot: string, couleur: ReturnType<typeof rgb>) {
  const { width, height } = page.getSize();
  const taille = 54;
  const l = police.widthOfTextAtSize(nettoyer(mot), taille);
  page.drawText(nettoyer(mot), {
    x: width / 2 - (l / 2) * Math.cos(Math.PI / 6), y: height / 2 - (l / 2) * Math.sin(Math.PI / 6),
    size: taille, font: police, color: couleur, opacity: 0.25, rotate: degrees(30),
  });
}

function paragraphe(page: PDFPage, t: string, x: number, y: number, largeur: number, taille: number, police: PDFFont) {
  let ligne = "";
  for (const mot of nettoyer(t).split(" ")) {
    const essai = ligne ? `${ligne} ${mot}` : mot;
    if (police.widthOfTextAtSize(essai, taille) > largeur && ligne) {
      page.drawText(ligne, { x, y, size: taille, font: police }); y -= taille + 3; ligne = mot;
    } else ligne = essai;
  }
  if (ligne) { page.drawText(ligne, { x, y, size: taille, font: police }); y -= taille + 3; }
  return y;
}
