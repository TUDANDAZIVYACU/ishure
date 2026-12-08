import { notFound } from "next/navigation";
import { exigerPermission } from "@/lib/auth";
import { MENU } from "@/lib/roles";

// Page provisoire pour les modules pas encore livrés.
export default async function ModuleAVenir({ params }: { params: Promise<{ module: string }> }) {
  const { module } = await params;
  const entree = MENU.find((m) => m.href === `/${module}`);
  if (!entree) notFound();
  await exigerPermission(entree.permission);

  return (
    <div className="card bg-base-100 shadow">
      <div className="card-body">
        <h1 className="card-title">{entree.libelle}</h1>
        <p>Ce module arrive en phase {entree.phase}.</p>
      </div>
    </div>
  );
}
