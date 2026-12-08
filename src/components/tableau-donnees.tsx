import Link from "next/link";
import { formaterValeur, type Tableau } from "@/lib/tableau";
import { Vide } from "@/components/ui";

const ALIGNE_DROITE = new Set(["fbu", "nombre", "pct"]);

export function TableauDonnees({ t, vide = "Aucune donnée." }: { t: Tableau; vide?: string }) {
  if (!t.lignes.length) return <Vide>{vide}</Vide>;
  return (
    <div className="overflow-x-auto">
      <table className="table table-sm table-zebra">
        <thead>
          <tr>{t.colonnes.map((c) => <th key={c.cle} className={ALIGNE_DROITE.has(c.type ?? "") ? "text-right" : ""}>{c.libelle}</th>)}</tr>
        </thead>
        <tbody>
          {t.lignes.map((l, i) => (
            <tr key={i}>
              {t.colonnes.map((c, j) => {
                const v = formaterValeur(l[c.cle], c.type);
                const lien = j === 0 ? t.liens?.[i] : null;
                return (
                  <td key={c.cle} className={`${ALIGNE_DROITE.has(c.type ?? "") ? "text-right whitespace-nowrap" : ""}`}>
                    {lien ? <Link className="link link-hover font-medium" href={lien}>{v}</Link> : v}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        {t.totaux && (
          <tfoot>
            <tr className="font-bold">
              {t.colonnes.map((c) => (
                <td key={c.cle} className={ALIGNE_DROITE.has(c.type ?? "") ? "text-right whitespace-nowrap" : ""}>
                  {t.totaux![c.cle] != null ? formaterValeur(t.totaux![c.cle], c.type) : ""}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

export function BoutonsExport({ rapport, params }: { rapport: string; params: Record<string, string | undefined> }) {
  const qs = (format: string) => {
    const p = new URLSearchParams({ format });
    for (const [k, v] of Object.entries(params)) if (v) p.set(k, v);
    return `/exports/${rapport}?${p}`;
  };
  return (
    <div className="join">
      <a className="btn btn-sm join-item" href={qs("xlsx")}>Excel</a>
      <a className="btn btn-sm join-item" href={qs("pdf")} target="_blank" rel="noopener">PDF</a>
    </div>
  );
}
