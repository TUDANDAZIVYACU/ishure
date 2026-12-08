import { dateInput } from "@/lib/format";
import { Champ } from "@/components/ui";

export function ChampsEleve({ e }: { e?: { nom: string; prenom: string; sexe: string | null; dateNaissance: Date | null } }) {
  return (
    <div className="grid gap-2 md:grid-cols-4">
      <Champ libelle="Nom"><input name="nom" className="input w-full uppercase" defaultValue={e?.nom} required /></Champ>
      <Champ libelle="Prénom"><input name="prenom" className="input w-full" defaultValue={e?.prenom} required /></Champ>
      <Champ libelle="Sexe">
        <select name="sexe" className="select w-full" defaultValue={e?.sexe ?? ""}><option value="">–</option><option value="M">Masculin</option><option value="F">Féminin</option></select>
      </Champ>
      <Champ libelle="Date de naissance"><input name="dateNaissance" type="date" className="input w-full" defaultValue={dateInput(e?.dateNaissance)} /></Champ>
    </div>
  );
}

export function ChampsTuteur() {
  return (
    <div className="grid gap-2 md:grid-cols-5">
      <Champ libelle="Nom du parent / tuteur"><input name="tuteurNom" className="input w-full" required /></Champ>
      <Champ libelle="Lien">
        <select name="tuteurLien" className="select w-full"><option>Père</option><option>Mère</option><option>Tuteur</option><option>Autre</option></select>
      </Champ>
      <Champ libelle="Téléphone"><input name="tuteurTelephone" type="tel" className="input w-full" placeholder="+257 ..." /></Champ>
      <Champ libelle="WhatsApp (si différent)"><input name="tuteurWhatsapp" type="tel" className="input w-full" /></Champ>
      <Champ libelle="Email"><input name="tuteurEmail" type="email" className="input w-full" /></Champ>
    </div>
  );
}

export function ChoixClasse({ classes, optionnels, defaut }: { classes: { id: string; nom: string }[]; optionnels: { id: string; libelle: string }[]; defaut?: string }) {
  return (
    <div className="space-y-2">
      <Champ libelle="Classe">
        <select name="classeId" className="select w-full" defaultValue={defaut ?? ""} required>
          <option value="" disabled>Choisir...</option>
          {classes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
        </select>
      </Champ>
      {optionnels.length > 0 && (
        <div className="flex flex-wrap gap-4 text-sm">
          <span className="opacity-70">Services :</span>
          {optionnels.map((t) => (
            <label key={t.id} className="label"><input type="checkbox" name="optionnels" value={t.id} className="checkbox checkbox-sm" /> {t.libelle}</label>
          ))}
        </div>
      )}
    </div>
  );
}
