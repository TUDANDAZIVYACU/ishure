import "server-only";
import ExcelJS from "exceljs";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { formaterValeur, type Tableau } from "@/lib/tableau";

export async function tableauVersXlsx(t: Tableau, etablissement: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = etablissement;
  const ws = wb.addWorksheet(t.titre.slice(0, 31));
  ws.addRow([etablissement]).font = { bold: true, size: 13 };
  ws.addRow([t.titre]).font = { bold: true, size: 12 };
  if (t.sousTitre) ws.addRow([t.sousTitre]).font = { italic: true };
  ws.addRow([]);

  const entete = ws.addRow(t.colonnes.map((c) => c.libelle));
  entete.font = { bold: true };
  entete.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } }; });

  const valeurCellule = (v: unknown, type?: string) => {
    if (v == null) return null;
    if (type === "pct" && typeof v === "number") return v / 100;
    return v as ExcelJS.CellValue;
  };
  for (const l of t.lignes) ws.addRow(t.colonnes.map((c) => valeurCellule(l[c.cle], c.type)));
  if (t.totaux) ws.addRow(t.colonnes.map((c) => valeurCellule(t.totaux![c.cle], c.type))).font = { bold: true };

  t.colonnes.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.numFmt = c.type === "fbu" ? '#,##0" FBu"' : c.type === "nombre" ? "#,##0" : c.type === "pct" ? "0.0%" : c.type === "date" ? "dd/mm/yyyy" : "@";
    const largeur = Math.max(c.libelle.length, ...t.lignes.slice(0, 200).map((l) => formaterValeur(l[c.cle], c.type).length));
    col.width = Math.min(Math.max(largeur + 2, 8), 40);
  });
  ws.views = [{ state: "frozen", ySplit: entete.number }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const nettoyer = (s: string) => s.replace(/[  ]/g, " ").replace(/[’]/g, "'").replace(/[^\x20-\xFF–—€…]/g, "?");

export async function tableauVersPdf(t: Tableau, etablissement: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(t.titre);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const gras = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [L, H] = [841.89, 595.28]; // A4 paysage
  const marge = 28;
  const taille = 8;
  const hauteurLigne = 14;

  // Largeur de colonne proportionnelle au contenu.
  const textes = (l: Record<string, unknown>) => t.colonnes.map((c) => nettoyer(formaterValeur(l[c.cle] as never, c.type)));
  const mesures = t.colonnes.map((c, i) =>
    Math.max(
      gras.widthOfTextAtSize(nettoyer(c.libelle), taille),
      ...t.lignes.slice(0, 300).map((l) => normal.widthOfTextAtSize(textes(l)[i], taille)),
      t.totaux ? gras.widthOfTextAtSize(textes(t.totaux)[i], taille) : 0,
    ) + 10,
  );
  // Le tableau occupe toute la largeur de la page.
  const echelle = (L - 2 * marge) / mesures.reduce((a, b) => a + b, 0);
  const largeurs = mesures.map((m) => m * echelle);
  const estNombre = t.colonnes.map((c) => c.type === "fbu" || c.type === "nombre" || c.type === "pct");

  const tronquer = (s: string, w: number, police: PDFFont) => {
    if (police.widthOfTextAtSize(s, taille) <= w - 6) return s;
    while (s.length > 1 && police.widthOfTextAtSize(`${s}…`, taille) > w - 6) s = s.slice(0, -1);
    return `${s}…`;
  };
  const dessinerLigne = (page: ReturnType<typeof pdf.addPage>, y: number, valeurs: string[], police: PDFFont) => {
    let x = marge;
    valeurs.forEach((v, i) => {
      const s = tronquer(v, largeurs[i], police);
      const w = police.widthOfTextAtSize(s, taille);
      page.drawText(s, { x: estNombre[i] ? x + largeurs[i] - 3 - w : x + 3, y, size: taille, font: police });
      x += largeurs[i];
    });
  };

  const lignes = t.lignes.map(textes);
  const parPage = Math.floor((H - 2 * marge - 70) / hauteurLigne);
  const nbPages = Math.max(1, Math.ceil((lignes.length + (t.totaux ? 1 : 0)) / parPage));
  const imprimeLe = new Date().toLocaleString("fr-FR", { timeZone: "Africa/Bujumbura", dateStyle: "short", timeStyle: "short" });

  for (let n = 0; n < nbPages; n++) {
    const page = pdf.addPage([L, H]);
    let y = H - marge;
    page.drawText(nettoyer(etablissement), { x: marge, y, size: 9, font: normal, color: rgb(0.35, 0.35, 0.35) });
    y -= 18;
    page.drawText(nettoyer(t.titre), { x: marge, y, size: 14, font: gras });
    if (t.sousTitre) page.drawText(nettoyer(t.sousTitre), { x: marge, y: y - 14, size: 9, font: normal });
    y -= 36;
    page.drawRectangle({ x: marge, y: y - 4, width: L - 2 * marge, height: hauteurLigne, color: rgb(0.9, 0.91, 0.93) });
    dessinerLigne(page, y, t.colonnes.map((c) => nettoyer(c.libelle)), gras);
    y -= hauteurLigne;
    const tranche = lignes.slice(n * parPage, (n + 1) * parPage);
    tranche.forEach((v, i) => {
      if (i % 2) page.drawRectangle({ x: marge, y: y - 4, width: L - 2 * marge, height: hauteurLigne, color: rgb(0.97, 0.97, 0.98) });
      dessinerLigne(page, y, v, normal);
      y -= hauteurLigne;
    });
    if (n === nbPages - 1 && t.totaux) {
      page.drawLine({ start: { x: marge, y: y + hauteurLigne - 3 }, end: { x: L - marge, y: y + hauteurLigne - 3 }, thickness: 0.8 });
      dessinerLigne(page, y, textes(t.totaux).map((s) => (s === "–" ? "" : s)), gras);
    }
    page.drawText(nettoyer(`Imprimé le ${imprimeLe} · page ${n + 1}/${nbPages}`), { x: marge, y: marge / 2, size: 7, font: normal, color: rgb(0.4, 0.4, 0.4) });
  }
  return pdf.save();
}
