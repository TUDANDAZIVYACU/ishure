import Link from "next/link";

export default function AccesRefuse() {
  return (
    <main className="hero min-h-screen">
      <div className="hero-content text-center">
        <div>
          <h1 className="text-2xl font-bold">Accès refusé</h1>
          <p className="py-4">Votre rôle ne donne pas accès à cette fonction.</p>
          <Link href="/tableau-de-bord" className="btn">Retour</Link>
        </div>
      </div>
    </main>
  );
}
