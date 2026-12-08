import Link from "next/link";

export function EnTete({ titre, sousTitre, actions }: { titre: string; sousTitre?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
      <div>
        <h1 className="text-2xl font-bold">{titre}</h1>
        {sousTitre && <p className="text-sm opacity-70">{sousTitre}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Carte({ titre, children, className = "" }: { titre?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card bg-base-100 shadow-sm ${className}`}>
      <div className="card-body p-4 md:p-6">
        {titre && <h2 className="card-title text-lg">{titre}</h2>}
        {children}
      </div>
    </section>
  );
}

export function Champ({ libelle, children }: { libelle: string; children: React.ReactNode }) {
  return (
    <fieldset className="fieldset py-0">
      <legend className="fieldset-legend">{libelle}</legend>
      {children}
    </fieldset>
  );
}

export function Pagination({ page, total, parPage, base }: { page: number; total: number; parPage: number; base: string }) {
  const pages = Math.max(1, Math.ceil(total / parPage));
  if (pages <= 1) return null;
  const lien = (p: number) => `${base}${base.includes("?") ? "&" : "?"}page=${p}`;
  return (
    <div className="join mt-4">
      <Link className={`join-item btn btn-sm ${page <= 1 ? "btn-disabled" : ""}`} href={lien(page - 1)}>«</Link>
      <span className="join-item btn btn-sm no-animation">Page {page} / {pages}</span>
      <Link className={`join-item btn btn-sm ${page >= pages ? "btn-disabled" : ""}`} href={lien(page + 1)}>»</Link>
    </div>
  );
}

export function Vide({ children }: { children: React.ReactNode }) {
  return <p className="py-6 text-center text-sm opacity-60">{children}</p>;
}
