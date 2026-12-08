import { UserButton } from "@clerk/nextjs";
import { exigerUtilisateur } from "@/lib/auth";
import { LIBELLES_ROLES, MENU, MODULES_DISPONIBLES, peut } from "@/lib/roles";
import { MenuLateral } from "@/components/menu-lateral";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await exigerUtilisateur();
  const liens = MENU.filter((m) => peut(u.role, m.permission)).map((m) => ({
    href: m.href,
    libelle: m.libelle,
    disponible: MODULES_DISPONIBLES.has(m.href),
  }));

  return (
    <div className="drawer lg:drawer-open">
      <input id="menu" type="checkbox" className="drawer-toggle" />
      <div className="drawer-content flex min-h-screen flex-col">
        <header className="navbar sticky top-0 z-10 bg-base-100 shadow-sm">
          <div className="flex-none lg:hidden">
            <label htmlFor="menu" className="btn btn-square btn-ghost" aria-label="Ouvrir le menu">☰</label>
          </div>
          <div className="flex-1 truncate px-2 font-semibold">{u.etablissement.nom}</div>
          <div className="flex flex-none items-center gap-3">
            <span className="badge badge-outline hidden sm:inline-flex">{LIBELLES_ROLES[u.role]}</span>
            <UserButton />
          </div>
        </header>
        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
      <div className="drawer-side z-20">
        <label htmlFor="menu" aria-label="Fermer le menu" className="drawer-overlay" />
        <aside className="min-h-full w-64 bg-base-100 p-2">
          <div className="px-4 py-3 text-lg font-bold">Frais scolaires</div>
          <MenuLateral liens={liens} />
        </aside>
      </div>
    </div>
  );
}
