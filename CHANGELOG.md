# Changelog

Tous les changements notables de ce projet sont documentés dans ce fichier.

Le format est basé sur [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/),
et le projet adhère au [Semantic Versioning](https://semver.org/lang/fr/).

## [Non publié]

### Ajouté

- Parcours public d'accueil `/accueil` en étapes : saisie de l'email puis,
  selon le branchement serveur (nouveau visiteur / cotisation échue / à jour),
  inscription et/ou déclaration de cotisation avant l'étape objet et le QR code
- Recherche d'email rate-limitée (30/10 min par IP) ne révélant que le
  branchement du parcours, sans identité ni dates
- Étape cotisation : montant **pré-rempli** depuis `default_membership_amount`
  (modifiable, vide si non configuré) et **don en complément optionnel** ;
  les déclarations financières sont réinitialisées pour un membre à jour qui
  saute l'étape
- Alerte **anti-doublon** à la validation d'accueil : sans correspondance
  exacte d'email, les fiches proches sont listées avec lien (même identifiant
  email avec un autre domaine, email à distance d'édition ≤ 2, même nom
  complet) — alerte non bloquante, le staff décide
- `levenshtein()` dans `src/lib/text.ts` (distance d'édition, testée)

### Modifié

- `createArrivalRequest` résout l'identité côté serveur : pour un email connu,
  prénom, nom, coordonnées et consentement sont recopiés depuis la fiche membre
  (anti-usurpation) ; pour un email inconnu, prénom et nom sont exigés (400)
- Un moyen de paiement n'est stocké que si un montant est déclaré

### Supprimé

- Page publique `/inscription` (pré-inscription à une séance avec écriture
  immédiate) : route, liens (landing, fiche formation) et test e2e associés.
  Le service `registerForSession`, le schéma `inscriptionSchema` et leurs tests
  unitaires sont conservés pour une éventuelle réintroduction

### Sécurité

- Tests e2e : attente de la fin de l'hydratation Svelte (`gotoHydrated`,
  `networkidle`) après chaque navigation — en dev, le bootstrap client par
  import dynamique peut sinon écraser un fill joué trop tôt

## [1.0.0] — 2026-12-19

Première version publique open source.

### Ajouté

- Licence AGPL-3.0, CI GitHub Actions (svelte-check, tests unitaires, build)
- CONTRIBUTING.md, CODE_OF_CONDUCT.md (Contributor Covenant 2.1), SECURITY.md
- Templates d'issues (bug, fonctionnalité) et de pull request
- Migration 0002 : suppression du `DEFAULT` en dur sur `sessions.location`

### Modifié

- L'identité de l'association (nom, ville, email, adresse) n'est plus codée en
  dur : elle est lue depuis la table `settings` (Admin > Paramètres) dans les
  titres de pages, pieds de page, templates d'emails et reçus fiscaux
- `db:seed` est désormais non destructif (`onConflictDoNothing`) et utilise des
  valeurs génériques : il n'écrase plus une configuration existante
- Les formulaires de création de séance/formation utilisent les paramètres
  `default_session_location` / `default_session_start` / `default_session_end`
  au lieu de valeurs codées en dur
- `scripts/import-data.ts` : dossier d'entrée configurable via
  `MIGRATION_OUTPUT_DIR` (défaut `./migration-output/`), lieu de séance lu
  depuis les paramètres

### Sécurité

- Audit pré-publication : aucun secret ni donnée personnelle dans le dépôt
  (l'historique git est neuf, l'ancien historique contenait des documents
  internes à l'association)

[Non publié]: https://github.com/scttpr/repair-app/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/scttpr/repair-app/releases/tag/v1.0.0
