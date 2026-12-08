"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type LienMenu = { href: string; libelle: string; disponible: boolean };

export function MenuLateral({ liens }: { liens: LienMenu[] }) {
  const chemin = usePathname();
  return (
    <ul className="menu w-full gap-1">
      {liens.map((l) => (
        <li key={l.href}>
          <Link href={l.href} className={chemin.startsWith(l.href) ? "menu-active" : ""}>
            {l.libelle}
            {!l.disponible && <span className="badge badge-ghost badge-sm">bientôt</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
