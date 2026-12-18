# Contribuer à repair-app

Merci de votre intérêt pour ce projet ! Toute contribution est la bienvenue :
corrections de bugs, nouvelles fonctionnalités, documentation, traductions,
retours d'utilisation.

## Code de conduite

Ce projet adhère au [Contributor Covenant](CODE_OF_CONDUCT.md). En participant,
vous acceptez de respecter ce code.

## Préparer l'environnement de développement

Prérequis : Node.js 22+ et PostgreSQL 16+ (ou Docker).

```bash
# 1. Installer les dépendances
npm install

# 2. Configurer l'environnement
cp .env.example .env
# Éditer .env : DATABASE_URL, POSTGRES_PASSWORD, SMTP_*

# 3. Créer la base et appliquer les migrations
createdb repaircafe
npm run db:migrate
npm run db:seed

# 4. Lancer le serveur de dev
npm run dev
```

Avec Docker, tout est contenu dans `docker-compose.yml` (voir le README).

Un shell Nix est également fourni : `nix develop` (ou `nix-shell`).

## Workflow de contribution

1. **Ouvrez une issue** avant de commencer un travail conséquent, pour en
   discuter (bug, fonctionnalité). Les petites corrections peuvent directement
   faire l'objet d'une pull request.
2. **Forkez** le dépôt et créez une branche depuis `main` :
   `git checkout -b ma-branche`.
3. **Développez** en respectant les conventions ci-dessous.
4. **Vérifiez** avant de pousser :

   ```bash
   npm run check    # svelte-check : 0 erreur, 0 warning exigés
   npm run test     # tests unitaires vitest
   npm run build    # build de production
   ```

5. **Ouvrez une pull request** en décrivant le changement et en référençant
   l'issue associée (`Closes #12`).

La CI GitHub Actions exécute automatiquement `check`, `test` et `build` sur
chaque pull request.

## Conventions

- **Langage** : TypeScript strict, Svelte 5 (runes). Les commentaires et la
  documentation sont en français.
- **Style** : tabulations, guillemets simples (configuration existante,
  pas de linter imposé — `svelte-check` fait foi).
- **Architecture** : la logique métier vit dans `src/lib/server/services/`,
  les routes ne font que parser/valider/appeler les services. Les schémas de
  validation Zod sont partagés front/back dans `src/lib/validation.ts`.
- **Base de données** : toute modification de `src/lib/server/db/schema.ts`
  s'accompagne d'une migration générée par `npm run db:generate`.
  **Ne modifiez jamais une migration déjà appliquée** : générez une nouvelle
  migration.
- **Tests** : toute logique métier nouvelle ou modifiée s'accompagne de tests
  unitaires (vitest). Les parcours utilisateur passent par les tests e2e
  Playwright (`tests/`).
- **Données personnelles** : l'application manipule des données personnelles
  d'adhérents (RGPD). Ne committez jamais de données réelles : utilisez des
  fixtures fictives (`@example.fr`, `@e2e.test`).
- **Secrets** : jamais de secret dans le code ou dans git. La configuration
  passe par des variables d'environnement (voir `.env.example`) ou la table
  `settings` (Admin > Paramètres).

## Tests e2e (Playwright)

Les tests e2e tournent contre une instance qui tourne déjà (app + PostgreSQL
+ Mailpit, par exemple l'environnement dev Docker) :

```bash
npx playwright install chromium   # une fois
npm run test:e2e
```

Variables : `E2E_BASE_URL`, `E2E_MAILPIT_URL`, `DATABASE_URL`,
`E2E_CHROMIUM_PATH`. Les tests utilisent des données jetables `@e2e.test`
supprimées automatiquement au teardown.

## Licence

En contribuant, vous acceptez que vos contributions soient publiées sous la
même licence que le projet : **AGPL-3.0** (voir [LICENSE](LICENSE)).
