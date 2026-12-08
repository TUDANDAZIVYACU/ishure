import { exigerPermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { LIBELLES_ROLES } from "@/lib/roles";
import { Formulaire } from "@/components/formulaire";
import { Carte, Champ, EnTete } from "@/components/ui";
import { basculerActif, changerRole, inviterUtilisateur } from "./actions";

const ROLES = Object.entries(LIBELLES_ROLES);

export default async function PageUtilisateurs() {
  const u = await exigerPermission("utilisateurs");
  const utilisateurs = await prisma.utilisateur.findMany({ where: { etablissementId: u.etablissementId }, orderBy: { nom: "asc" } });

  return (
    <div className="space-y-4">
      <EnTete titre="Utilisateurs" sousTitre="Chaque rôle n'accède qu'à ses fonctions." />
      <Carte titre="Ajouter un utilisateur">
        <p className="text-sm opacity-70">La personne crée ensuite son compte avec cet email : elle est rattachée automatiquement.</p>
        <Formulaire action={inviterUtilisateur} bouton="Ajouter" reinitialiser className="grid items-end gap-2 md:grid-cols-4">
          <Champ libelle="Nom"><input name="nom" className="input w-full" required /></Champ>
          <Champ libelle="Email"><input name="email" type="email" className="input w-full" required /></Champ>
          <Champ libelle="Rôle">
            <select name="role" className="select w-full" defaultValue="COMPTABLE">{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </Champ>
        </Formulaire>
      </Carte>
      <Carte>
        <div className="overflow-x-auto">
          <table className="table">
            <thead><tr><th>Nom</th><th>Email</th><th>Rôle</th><th>État</th><th /></tr></thead>
            <tbody>
              {utilisateurs.map((x) => (
                <tr key={x.id}>
                  <td className="font-medium">{x.nom}</td>
                  <td className="text-sm">{x.email}</td>
                  <td>
                    {x.id === u.id ? LIBELLES_ROLES[x.role] : (
                      <Formulaire action={changerRole.bind(null, x.id)} bouton="OK" boutonClasse="btn btn-xs" className="flex items-center gap-1">
                        <select name="role" className="select select-xs" defaultValue={x.role}>{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                      </Formulaire>
                    )}
                  </td>
                  <td>
                    {!x.actif ? <span className="badge badge-error badge-soft">désactivé</span>
                      : x.clerkUserId ? <span className="badge badge-success badge-soft">actif</span>
                      : <span className="badge badge-warning badge-soft">invité</span>}
                  </td>
                  <td>{x.id !== u.id && <Formulaire action={basculerActif.bind(null, x.id)} bouton={x.actif ? "Désactiver" : "Réactiver"} boutonClasse="btn btn-ghost btn-xs" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Carte>
    </div>
  );
}
