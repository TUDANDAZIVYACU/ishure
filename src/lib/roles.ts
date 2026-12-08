import type { Role } from "@/generated/prisma/enums";

export const LIBELLES_ROLES: Record<Role, string> = {
  ADMIN: "Administrateur / Directeur",
  COMPTABLE: "Comptable / Caissier",
  SECRETAIRE: "Secrétaire",
  PARENT: "Parent",
};

// Fonctions de l'application et rôles autorisés. Chaque rôle n'accède qu'à ses fonctions.
export const PERMISSIONS = {
  tableauDeBord: ["ADMIN", "COMPTABLE", "SECRETAIRE"],
  etablissement: ["ADMIN"],
  utilisateurs: ["ADMIN"],
  eleves: ["ADMIN", "SECRETAIRE"],
  elevesConsultation: ["ADMIN", "SECRETAIRE", "COMPTABLE"],
  bareme: ["ADMIN"],
  reductionsDemande: ["ADMIN", "SECRETAIRE", "COMPTABLE"],
  reductionsValidation: ["ADMIN"],
  paiements: ["ADMIN", "COMPTABLE"],
  annulationPaiement: ["ADMIN"],
  recus: ["ADMIN", "COMPTABLE"],
  soldes: ["ADMIN", "COMPTABLE", "SECRETAIRE"],
  relances: ["ADMIN", "COMPTABLE"],
  caisse: ["ADMIN", "COMPTABLE"],
  clotureCaisse: ["ADMIN", "COMPTABLE"],
  rapports: ["ADMIN", "COMPTABLE"],
  audit: ["ADMIN"],
  banque: ["ADMIN", "COMPTABLE"],
  portailParent: ["PARENT"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function peut(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export type EntreeMenu = {
  href: string;
  libelle: string;
  permission: Permission;
  phase: 1 | 2 | 3; // phase de livraison : les modules non livrés sont grisés
};

export const MENU: EntreeMenu[] = [
  { href: "/tableau-de-bord", libelle: "Tableau de bord", permission: "tableauDeBord", phase: 1 },
  { href: "/eleves", libelle: "Élèves", permission: "elevesConsultation", phase: 1 },
  { href: "/paiements", libelle: "Paiements", permission: "paiements", phase: 1 },
  { href: "/recus", libelle: "Reçus", permission: "recus", phase: 1 },
  { href: "/bareme", libelle: "Barème des frais", permission: "bareme", phase: 1 },
  { href: "/reductions", libelle: "Réductions à valider", permission: "reductionsValidation", phase: 1 },
  { href: "/soldes", libelle: "Soldes et impayés", permission: "soldes", phase: 2 },
  { href: "/caisse", libelle: "Caisse", permission: "caisse", phase: 2 },
  { href: "/rapports", libelle: "Rapports", permission: "rapports", phase: 2 },
  { href: "/relances", libelle: "Relances", permission: "relances", phase: 3 },
  { href: "/banque", libelle: "Banque", permission: "banque", phase: 3 },
  { href: "/etablissement", libelle: "Établissement", permission: "etablissement", phase: 1 },
  { href: "/utilisateurs", libelle: "Utilisateurs", permission: "utilisateurs", phase: 1 },
  { href: "/audit", libelle: "Journal d'audit", permission: "audit", phase: 1 },
  { href: "/mon-espace", libelle: "Mon espace", permission: "portailParent", phase: 3 },
];

// Modules livrés à ce jour (les autres apparaissent comme « bientôt »).
export const MODULES_DISPONIBLES = new Set<string>([
  "/tableau-de-bord", "/eleves", "/paiements", "/recus", "/bareme", "/reductions",
  "/etablissement", "/utilisateurs", "/audit", "/soldes", "/caisse", "/rapports",
  "/relances", "/banque", "/mon-espace",
]);
