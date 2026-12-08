import { formatDate, formatFBu } from "@/lib/format";

type Situation = {
  lignes: { id: string; libelle: string; montantDu: number; montantRemise: number; paye: number; reste: number; dateLimite: Date | null; periodeCloturee: boolean }[];
  totalDu: number;
  totalPaye: number;
  totalReste: number;
  avance: number;
  soldeNet: number;
};

export function ResumeSolde({ s }: { s: Situation }) {
  return (
    <div className="stats stats-vertical w-full bg-base-100 shadow-sm sm:stats-horizontal">
      <div className="stat py-3"><div className="stat-title">Total dû</div><div className="stat-value text-xl">{formatFBu(s.totalDu)}</div></div>
      <div className="stat py-3"><div className="stat-title">Payé</div><div className="stat-value text-xl text-success">{formatFBu(s.totalPaye)}</div></div>
      <div className="stat py-3">
        <div className="stat-title">Reste à payer</div>
        <div className={`stat-value text-xl ${s.soldeNet > 0 ? "text-error" : ""}`}>{formatFBu(Math.max(s.soldeNet, 0))}</div>
        {s.avance > 0 && <div className="stat-desc">dont avance disponible : {formatFBu(s.avance)}</div>}
      </div>
    </div>
  );
}

export function TableauSituation({ s }: { s: Situation }) {
  if (!s.lignes.length) return <p className="text-sm opacity-60">Aucun frais. Vérifiez le barème de la classe.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="table table-sm">
        <thead>
          <tr><th>Frais</th><th>Échéance</th><th className="text-right">Dû</th><th className="text-right">Remise</th><th className="text-right">Payé</th><th className="text-right">Reste</th></tr>
        </thead>
        <tbody>
          {s.lignes.map((l) => (
            <tr key={l.id}>
              <td>{l.libelle} {l.periodeCloturee && <span className="badge badge-ghost badge-xs">clôturé</span>}</td>
              <td className="text-xs">{l.dateLimite ? formatDate(l.dateLimite) : "–"}</td>
              <td className="text-right">{formatFBu(l.montantDu)}</td>
              <td className="text-right">{l.montantRemise ? formatFBu(l.montantRemise) : "–"}</td>
              <td className="text-right">{formatFBu(l.paye)}</td>
              <td className={`text-right font-medium ${l.reste > 0 ? "text-error" : "text-success"}`}>{formatFBu(l.reste)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
