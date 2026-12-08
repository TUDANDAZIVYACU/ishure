// Lecture d'un relevé bancaire CSV (export Excel/banque) : date ; libellé ; montant ; référence.
// Accepte « ; » « , » ou tabulation, dates JJ/MM/AAAA ou AAAA-MM-JJ, montants « 150 000 » ou « 150.000,00 ».

export type LigneReleve = { date: Date; libelle: string; montant: number; reference: string | null };
export type ResultatLecture = { lignes: LigneReleve[]; erreurs: string[] };

function separateur(entete: string) {
  const compte = (c: string) => entete.split(c).length;
  return [";", "\t", ","].sort((a, b) => compte(b) - compte(a))[0];
}

function decouper(ligne: string, sep: string): string[] {
  const res: string[] = [];
  let cur = "";
  let guillemets = false;
  for (const ch of ligne) {
    if (ch === '"') guillemets = !guillemets;
    else if (ch === sep && !guillemets) { res.push(cur.trim()); cur = ""; }
    else cur += ch;
  }
  res.push(cur.trim());
  return res;
}

export function lireDate(s: string): Date | null {
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    const an = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const d = new Date(Date.UTC(an, Number(m[2]) - 1, Number(m[1])));
    return d.getUTCDate() === Number(m[1]) ? d : null;
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return null;
}

export function lireMontantReleve(s: string): number | null {
  let t = s.replace(/[\s  ]|FBu|BIF/gi, "");
  if (!t) return null;
  const negatif = t.startsWith("-") || (t.startsWith("(") && t.endsWith(")"));
  t = t.replace(/[-()+]/g, "");
  // Décimales éventuelles (",00" ou ".00" en fin) : ignorées, le FBu n'a pas de centimes.
  t = t.replace(/[.,]\d{1,2}$/, "").replace(/[.,]/g, "");
  if (!/^\d+$/.test(t)) return null;
  return (negatif ? -1 : 1) * Number(t);
}

export function lireReleve(texte: string): ResultatLecture {
  const lignesBrutes = texte.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lignesBrutes.length) return { lignes: [], erreurs: ["Fichier vide"] };
  const sep = separateur(lignesBrutes[0]);
  const entete = decouper(lignesBrutes[0], sep).map((c) => c.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""));
  const aEntete = entete.some((c) => /date|montant|libelle|credit|reference/.test(c));
  const idx = (re: RegExp, defaut: number) => { const i = entete.findIndex((c) => re.test(c)); return aEntete && i >= 0 ? i : defaut; };
  const iDate = idx(/date/, 0);
  const iLib = idx(/libelle|description|motif|operation/, 1);
  const iMontant = idx(/montant|credit|amount/, 2);
  const iRef = idx(/ref/, 3);

  const lignes: LigneReleve[] = [];
  const erreurs: string[] = [];
  lignesBrutes.slice(aEntete ? 1 : 0).forEach((l, n) => {
    const c = decouper(l, sep);
    const date = lireDate(c[iDate] ?? "");
    const montant = lireMontantReleve(c[iMontant] ?? "");
    if (!date || montant == null) { erreurs.push(`Ligne ${n + (aEntete ? 2 : 1)} ignorée : date ou montant illisible`); return; }
    lignes.push({ date, libelle: c[iLib] ?? "", montant, reference: c[iRef] || null });
  });
  return { lignes, erreurs };
}

// Une référence est retrouvée si, débarrassée des espaces et tirets, elle apparaît dans le libellé ou la référence du relevé.
export function memeReference(refPaiement: string | null, l: { libelle: string; reference: string | null }): boolean {
  if (!refPaiement) return false;
  const n = (s: string) => s.toUpperCase().replace(/[\s-]/g, "");
  const r = n(refPaiement);
  return r.length >= 4 && (n(l.reference ?? "").includes(r) || n(l.libelle).includes(r));
}
