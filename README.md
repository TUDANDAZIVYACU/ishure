# Suivi des paiements des frais scolaires

Application web pour suivre en temps réel les frais dus, payés et restants par élève,
émettre des reçus et réduire les impayés grâce aux relances et aux rapports.

Stack : Next.js (App Router), Prisma 7 + Neon PostgreSQL, Clerk, Tailwind CSS + DaisyUI, Vercel.

## Démarrage

1. `npm install`
2. Copier `.env.example` vers `.env` et renseigner les clés Neon et Clerk.
3. Appliquer le schéma : `npm run db:migrate`
4. Lancer : `npm run dev`, puis ouvrir http://localhost:3000

Le premier compte qui se connecte crée son établissement et en devient l'administrateur.

## Tests

- `npm test` : règles de calcul (imputation, remises, montants en lettres).
- Tests d'intégration sur une base PostgreSQL vide : `TEST_DATABASE_URL=postgresql://... npm test`
  (ex. `docker run -p 5432:5432 -e POSTGRES_PASSWORD=x postgres:16`, puis `npm run db:migrate` sur cette base).

En local, une URL PostgreSQL classique utilise le pilote `pg` ; une URL `*.neon.tech` utilise le pilote Neon.

## Premiers pas dans l'application

1. **Établissement** : vérifier les trimestres, créer les classes (et cycles/sections si besoin).
2. **Utilisateurs** : ajouter comptable, secrétaire... par email.
3. **Barème des frais** : saisir les montants par classe, puis « Copier vers » les classes au même tarif.
4. **Élèves** : créer les fiches ; les frais de la classe sont générés à l'inscription.
5. **Paiements** : rechercher l'élève, saisir le montant ; le reçu PDF est émis aussitôt.
6. **Caisse** : en fin de journée, compter les espèces puis clôturer ; la journée est alors verrouillée.
7. **Soldes et impayés / Rapports** : débiteurs, échéancier, recettes, taux de recouvrement, exports Excel et PDF.

## Déploiement Vercel

Importer le dépôt dans Vercel, ajouter les variables de `.env.example`, puis lancer
`npm run db:migrate` une fois contre la base Neon de production.

## Principes

- Montants en FBu, stockés en entiers ; réductions en % arrondies à l'unité.
- Multi-établissements : toute donnée est rattachée à un `Etablissement`.
- Un paiement n'est jamais modifié : l'annulation crée une écriture inverse tracée.
- Un reçu est unique, numéroté automatiquement (`CODE-ANNÉE-000001`) et non modifiable.
- La clôture d'une période ou d'une journée de caisse verrouille les écritures.
- Chaque action sensible est inscrite au journal d'audit.

## Rôles

| Rôle | Accès |
| --- | --- |
| Administrateur / Directeur | tout, dont configuration, validation des remises, annulations, audit |
| Comptable / Caissier | paiements, reçus, caisse, rapports, relances |
| Secrétaire | élèves, inscriptions, consultation des soldes |
| Parent | consultation du solde et des reçus (phase 3) |

## Avancement

- [x] Étape 1 : socle technique, schéma de données, rôles, tableau de bord
- [x] Phase 1 : élèves, barème, paiements, reçus
- [x] Phase 2 : soldes, impayés, caisse, rapports (exports Excel et PDF)
- [ ] Phase 3 : relances, portail parents, rapprochement bancaire
