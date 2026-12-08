import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";

export default async function Accueil() {
  const { userId } = await auth();
  if (userId) redirect("/tableau-de-bord");

  return (
    <main className="hero min-h-screen">
      <div className="hero-content text-center">
        <div className="max-w-md">
          <h1 className="text-4xl font-bold">Suivi des frais scolaires</h1>
          <p className="py-6">
            Frais dus, payés et restants par élève, reçus instantanés, relances et rapports clairs.
          </p>
          <div className="flex justify-center gap-2">
            <Link href="/sign-in" className="btn btn-primary">Se connecter</Link>
            <Link href="/sign-up" className="btn btn-ghost">Créer un compte</Link>
          </div>
        </div>
      </div>
    </main>
  );
}
