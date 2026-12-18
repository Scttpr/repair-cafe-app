# Changelog

Tous les changements notables de ce projet sont documentés dans ce fichier.

Le format est basé sur [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/),
et le projet adhère au [Semantic Versioning](https://semver.org/lang/fr/).

## [Non publié]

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
