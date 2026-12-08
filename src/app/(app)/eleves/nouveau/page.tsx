import Link from "next/link";
import { exigerPermission } from "@/lib/auth";
import { anneeActive } from "@/lib/annee";
import { prisma } from "@/lib/prisma";
import { Formulaire } from "@/components/formulaire";
import { ChampsEleve, ChampsTuteur, ChoixClasse } from "@/components/champs-eleve";
import { Carte, Champ, EnTete } from "@/components/ui";
import { creerEleve } from "../actions";

export default async function NouvelEleve() {
  const u = await exigerPermission("eleves");
  const annee = await anneeActive(u.etablissementId);
  const [classes, optionnels] = await Promise.all([
    annee ? prisma.classe.findMany({ where: { anneeId: annee.id }, orderBy: [{ niveau: "asc" }, { nom: "asc" }] }) : [],
    prisma.typeFrais.findMany({ where: { etablissementId: u.etablissementId, obligatoire: false, actif: true }, orderBy: { ordre: "asc" } }),
  ]);

  if (!classes.length) {
    return (
      <Carte titre="Nouvel élève">
        <p>Aucune classe pour l&apos;année active. Créez d&apos;abord les classes.</p>
        <Link href="/etablissement" className="btn btn-sm w-fit">Aller à Établissement</Link>
      </Carte>
    );
  }

  return (
    <div>
      <EnTete titre="Nouvel élève" sousTitre={`Inscription pour ${annee?.libelle}`} />
      <Carte>
        <Formulaire action={creerEleve} bouton="Enregistrer et inscrire" className="space-y-4">
          <Champ libelle="Matricule (laisser vide pour le générer)"><input name="matricule" className="input w-full max-w-xs uppercase" /></Champ>
          <ChampsEleve />
          <div className="divider my-0">Parent / tuteur principal</div>
          <ChampsTuteur />
          <div className="divider my-0">Inscription</div>
          <ChoixClasse classes={classes} optionnels={optionnels} />
        </Formulaire>
      </Carte>
    </div>
  );
}
