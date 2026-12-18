# Repair Café — Application de gestion associative

[![CI](https://github.com/scttpr/repair-app/actions/workflows/ci.yml/badge.svg)](https://github.com/scttpr/repair-app/actions/workflows/ci.yml)
[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](LICENSE)

Application web de gestion associative pour les **Repair Cafés** et structures
similaires : membres, cotisations, séances de réparation, formations, dons et
reçus fiscaux. Conçue pour remplacer Dolibarr/DoliAsso avec une stack moderne
(SvelteKit, PostgreSQL, Drizzle ORM, Tailwind CSS), déployable sur un VPS via
Docker.

L'identité de l'association (nom, coordonnées, lieux, montants par défaut)
se configure dans **Admin > Paramètres** — le code ne contient aucune donnée
propre à une structure.

## Fonctionnalités

| Module | Description |
|---|---|
| **Membres** | Fiches adhérents, statuts (actif/brouillon/résilié), rôles (membre/bénévole/bureau), consentements RGPD, historique complet |
| **Cotisations** | Enregistrement rapide, montants libres, périodes, modes de paiement, relances (expirations à 30 j) |
| **Séances** | Planification des permanences, feuille de séance avec saisie rapide des réparations et pointage des bénévoles |
| **Formations** | Ateliers thématiques (soudure, vélo, couture...) : formateur, jauge de places, inscriptions avec contrôle de capacité, liste des participants |
| **Réparations** | Fiches objets (catégorie, résultat, poids, CO₂ évité), statistiques d'impact environnemental |
| **Dons & CERFA** | Enregistrement des dons, génération de reçus fiscaux PDF numérotés (registre légal), envoi par email |
| **Inscription** | Formulaire public avec QR code pour l'accueil sur place, pré-création des fiches réparation ; inscriptions aux formations avec jauge |
| **Accueil permanence** | Formulaire public d'arrivée (`/accueil`, QR code imprimable) : recherche du membre par email+nom, création de fiche si nouveau, cotisation encaissée sur place, don optionnel avec reçu fiscal généré et envoyé automatiquement par email, fiche objet minimale rattachée à la séance du jour (visible dans la feuille de séance) |
| **Paramètres** | Informations association (pour CERFA), valeurs par défaut (cotisation, lieu/horaires de séance), gestion des utilisateurs et rôles |

## Stack technique

- **Framework** : SvelteKit 2 (adapter-node) + TypeScript, Svelte 5 (runes)
- **Base de données** : PostgreSQL 16 + Drizzle ORM (migrations versionnées)
- **Auth** : magic link par email (sans mot de passe), sessions sécurisées (cookies httpOnly)
- **UI** : Tailwind CSS, palette Repair Café (`#2d2e82` / `#ed6a42` / `#e8e8ff`)
- **PDF** : pdf-lib (génération des reçus fiscaux)
- **QR Code** : qrcode
- **Email** : Nodemailer (SMTP)
- **Validation** : Zod (schémas partagés front/back)
- **Tests** : vitest (unitaires) + Playwright (e2e)
- **Déploiement** : Docker Compose (app + PostgreSQL + Caddy pour le HTTPS automatique)

## Démarrage rapide

### Prérequis

- Docker + Docker Compose, **ou** Node.js 22 + PostgreSQL 16

### Avec Docker (recommandé)

```bash
# 1. Configuration
cp .env.example .env
# Éditer .env : POSTGRES_PASSWORD, SMTP_*, APP_URL

# 2. Démarrage (build + migrations automatiques + services)
docker compose up -d --build

# 3. Initialisation de la base (une fois : paramètres + admin initial)
docker compose run --rm migrate npm run db:seed

# 4. Import de données existantes (optionnel) — monte les JSON dans le
#    conteneur tools (dossier libre via MIGRATION_OUTPUT_DIR) :
docker compose run --rm -v "$PWD/migration-output:/data:ro" \
  -e MIGRATION_OUTPUT_DIR=/data migrate npm run db:import
```

L'application est accessible sur `http://localhost` (Caddy, port 80).
Sous Podman rootless (ports < 1024 non bindables), définir dans `.env`
`CADDY_HTTP_PORT=8080` et `APP_URL=http://localhost:8080`, puis ouvrir
`http://localhost:8080`.

Le compte admin initial est défini par `ADMIN_EMAIL` (défaut : `admin@repaircafe.local`).
Connectez-vous avec cet email pour recevoir un magic link.

Les migrations de schéma sont appliquées automatiquement au démarrage par
le service one-shot `migrate` (avant l'app, qui ne démarre pas si une
migration échoue). Pour toute autre tâche d'exploitation :
`docker compose run --rm migrate <commande>` (ex. `npm run db:seed`).

### Première configuration

Après le seed, connectez-vous en admin et allez dans **Admin > Paramètres**
pour configurer votre association :

- identité (nom, nom légal, adresse, email, SIRET/RNA — utilisés sur les
  reçus fiscaux et dans les emails) ;
- valeurs par défaut (montant et durée de cotisation, lieu et horaires des
  séances).

Le seed est **non destructif** : le relancer n'écrase jamais la configuration
existante.

### En développement (avec Docker, hot reload)

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
# + Mailpit pour intercepter les emails (magic links) :
docker compose --profile dev up -d mailpit
```

L'app est joignable sur `http://localhost:5173` (Caddy est désactivé en
dev, l'URL est forcée à `http://localhost:5173`) ; PostgreSQL est exposé
sur `localhost:5432` pour un accès psql local.

### En développement (sans Docker)

```bash
# Avec Nix
nix-shell -p nodejs_22 postgresql --run "npm install"

# Ou avec Node 22 installé
npm install

# Base de données
createdb repaircafe
npm run db:migrate
npm run db:seed

# Lancer (avec Mailpit pour intercepter les emails)
npm run dev
```

En dev, les emails (magic links) sont interceptés par **Mailpit** :
`docker compose --profile dev up -d mailpit` puis http://localhost:8025.

## Migrations de schéma (Drizzle)

Le schéma est versionné dans `migrations/` (généré par `drizzle-kit generate`).
Le workflow est **`db:migrate`** (applique les migrations en attente), plus
`db:push` pour du prototypage rapide.

```bash
# Après une modification de src/lib/server/db/schema.ts :
npm run db:generate   # crée migrations/000X_*.sql
npm run db:migrate    # applique sur la base
```

**Ne modifiez jamais une migration déjà appliquée** : générez une nouvelle
migration. Les installations existantes la recevront via `db:migrate`.

<details>
<summary><strong>Cas particulier : base créée anciennement par <code>db:push</code></strong> (avant l'adoption des migrations versionnées)</summary>

Il faut la « baseliner » pour ne pas rejouer le DDL initial. Procédure
(une fois, sur la base concernée) :

```bash
# 1. Récupérer le hash et le timestamp de la migration 0000
sha256sum migrations/0000_*.sql
jq -r '.entries[0].when' migrations/meta/_journal.json

# 2. Sur la base (adapter hash/created_at avec les valeurs ci-dessus) :
psql "$DATABASE_URL" -c "
CREATE SCHEMA IF NOT EXISTS drizzle;
CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations
  (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric);
INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
  VALUES ('<hash_sha256>', <when>);
"

# 3. Ensuite db:migrate applique normalement les migrations suivantes.
```

</details>

## Import de données depuis Dolibarr

Le script `scripts/import-data.ts` (`npm run db:import`) importe des fichiers
JSON dans PostgreSQL. Il attend trois fichiers dans le dossier défini par
`MIGRATION_OUTPUT_DIR` (défaut : `./migration-output/`, ignoré par git) :

| Fichier | Contenu |
|---|---|
| `members.json` | adhérents (identité, contact, consentements, statut) |
| `memberships.json` | cotisations (montant, période, paiement) |
| `repairs.json` | réparations (objet, résultat, poids, CO₂, date de séance) |

Le format exact attendu est défini par les interfaces `MigratedMember`,
`MigratedMembership` et `MigratedRepair` dans `scripts/import-data.ts`.
Les anciens IDs Dolibarr sont conservés dans `oldDolibarrId` pour traçabilité,
et les séances sont reconstituées automatiquement depuis les dates de
réparation.

```bash
MIGRATION_OUTPUT_DIR=/chemin/vers/json npm run db:import
```

> **Attention — données personnelles** : ces fichiers contiennent des données
> personnelles d'adhérents (RGPD). Ne les committez jamais (le dossier
> `migration-output/` est dans `.gitignore`) et supprimez-les après import.
> Les scripts d'export Dolibarr eux-mêmes ne sont pas inclus dans ce dépôt.

## Tests

```bash
npm run test          # Vitest : tests unitaires (rôles/permissions, schémas Zod, rate limiting)
npm run check         # svelte-check : 0 erreur, 0 warning
npm run build         # build de production (adapter-node)
npm run test:e2e      # Playwright : parcours publics + admin (voir ci-dessous)
```

Les tests unitaires couvrent la hiérarchie des rôles (`src/lib/server/roles.test.ts`),
les schémas de validation partagés (`src/lib/validation.test.ts`) et le rate
limiting (`src/lib/server/rate-limit.test.ts`).

### Tests e2e (Playwright)

Les tests e2e (`tests/`) tournent contre une instance qui tourne déjà
(app + PostgreSQL + Mailpit, par exemple l'environnement dev docker) :

```bash
npx playwright install chromium   # une fois
npm run test:e2e
```

Sous NixOS, le Chromium téléchargé ne s'exécute pas : utiliser celui de nixpkgs :

```bash
nix-shell -p nodejs_22 chromium --run \
  "E2E_CHROMIUM_PATH=\$(which chromium) npm run test:e2e"
```

Couverture : landing, inscription publique (écriture réelle vérifiée en base),
formulaire d'accueil, protection de /admin, connexion par magic link (email lu
dans Mailpit) et navigation authentifiée. Les tests utilisent des données
jetables `@e2e.test` supprimées automatiquement au teardown. Variables :
`E2E_BASE_URL`, `E2E_MAILPIT_URL`, `DATABASE_URL`, `E2E_CHROMIUM_PATH`.

Note : le rate limiting s'applique aussi aux tests — espacez les runs de
quelques minutes si une limite (login 30/15 min par IP, inscription 10/10 min)
est atteinte.

## Structure du projet

```
├── docker-compose.yml          # stack de prod : app + postgres + caddy + migrate
├── docker-compose.dev.yml      # override dev : hot reload, ports ouverts, caddy off
├── Dockerfile                  # build multi-stage (deps/build/tools/dev/production)
├── Caddyfile                   # reverse proxy : HTTPS auto + headers de sécurité
├── drizzle.config.ts           # config migrations
├── migrations/                 # migrations SQL versionnées (db:generate / db:migrate)
├── deploy/                     # unités systemd (stack au boot, backup quotidien)
├── scripts/
│   ├── import-data.ts          # import JSON -> PostgreSQL
│   ├── backup.sh               # dump PostgreSQL compressé + rétention + copie externe
│   ├── restore.sh              # restauration d'une sauvegarde
│   └── deploy.sh               # déploiement VPS : backup -> build -> migrations -> up
├── tests/                      # tests e2e Playwright (publics + admin)
├── playwright.config.ts        # config e2e
├── .github/                    # CI, templates d'issues et de PR
├── src/
│   ├── lib/
│   │   ├── components/         # MemberForm.svelte (réutilisable), CityZipField
│   │   ├── constants.ts        # catégories, moyens de paiement, libellés de rôles
│   │   ├── dates.ts            # todayStr / isoDate / addMonths (source unique)
│   │   ├── format.ts           # formatage FR (dates, devises, réf. CERFA)
│   │   ├── text.ts             # normalisation de texte (normName)
│   │   ├── validation.ts       # schémas Zod partagés + helper FormData membre
│   │   └── server/
│   │       ├── auth.ts         # sessions + magic links + rôles
│   │       ├── cerfa.ts        # génération PDF reçus fiscaux
│   │       ├── email.ts        # envoi magic links + CERFA
│   │       ├── emails/         # templates HTML des emails (layout, magic-link, cerfa)
│   │       ├── guards.ts       # garde d'autorisation centralisée (actions/loads)
│   │       ├── logger.ts       # logger JSON minimal (serveur)
│   │       ├── rate-limit.ts   # rate limiting en mémoire (login, formulaires publics)
│   │       ├── roles.ts        # matrice des permissions (module pur, testé)
│   │       ├── services/       # logique métier (membres, cotisations, réparations,
│   │       │                   #   participations, accueil, inscription) — les routes
│   │       │                   #   ne font que parser/valider/appeler les services
│   │       └── db/
│   │           ├── schema.ts   # schéma Drizzle complet
│   │           ├── index.ts    # client DB
│   │           └── seed.ts     # données initiales (non destructif)
│   └── routes/
│       ├── +page.svelte        # landing
│       ├── login/              # demande magic link
│       ├── auth/verify/        # validation token
│       ├── logout/
│       ├── inscription/        # formulaire public + QR code
│       ├── accueil/            # formulaire public d'arrivée en permanence
│       ├── healthz/            # sonde de santé (healthchecks Docker, supervision)
│       └── admin/
│           ├── +page.svelte    # dashboard (stats, alertes)
│           ├── members/        # CRUD membres
│           ├── memberships/    # cotisations
│           ├── sessions/       # permanences + feuille de séance
│           ├── trainings/      # formations (jauge, inscrits, formateur)
│           ├── repairs/        # liste réparations + stats
│           ├── donations/      # dons + CERFA
│           └── settings/       # paramètres (admin)
└── static/
    └── favicon.svg
```

## Rôles et permissions

| Rôle | Membres | Cotisations | Séances | Réparations | Dons | Paramètres |
|---|---|---|---|---|---|---|
| **Admin** | oui | oui | oui | oui | oui | oui |
| **Trésorier** | oui | oui | oui | oui | oui | non |
| **Bénévole** | lecture | non | saisie | saisie | non | non |
| **Lecteur** | lecture | lecture | lecture | lecture | lecture | non |

## Sécurité

- **Auth sans mot de passe** : magic links à usage unique, expiration 15 min.
  Tokens aléatoires hashés (SHA-256) en base, sessions en base également.
- **Sessions** : cookies httpOnly, sameSite=lax, secure en prod, expiration 30 j glissante
- **CSRF** : protection SvelteKit native (`checkOrigin`)
- **Autorisations** : garde centralisée (`src/lib/server/guards.ts`) appliquée sur
  toutes les actions admin ; la matrice ci-dessus est appliquée côté serveur
- **Rate limiting** : en mémoire (`src/lib/server/rate-limit.ts`) sur le login
  (anti email-bombing) et les formulaires publics ; à remplacer par un stockage
  partagé si l'app tourne en multi-instances
- **Transactions** : les workflows multi-écritures (accueil, cotisation, reçu
  fiscal, inscription) sont atomiques — une erreur annule tout
- **Validation** : Zod côté serveur sur toutes les actions
- **RGPD** : consentements email/SMS explicites, pas de données sensibles inutiles
- **Reçus fiscaux** : numérotation séquentielle par année (registre légal),
  pas de suppression possible une fois généré ; télécharger un reçu exige le
  rôle trésorier ou admin

Pour signaler une vulnérabilité, voir [SECURITY.md](SECURITY.md).

## Variables d'environnement

| Variable | Défaut | Description |
|---|---|---|
| `DATABASE_URL` | `postgres://...` | Connexion PostgreSQL (dev sur l'hôte) |
| `POSTGRES_PASSWORD` | — | Mot de passe PostgreSQL (requis par docker-compose) |
| `APP_URL` | `http://localhost` | URL publique (liens email, QR codes, protection CSRF via `ORIGIN`) |
| `DOMAIN` | `localhost` | Domaine public servi par Caddy (HTTPS automatique) |
| `CADDY_HTTP_PORT` / `CADDY_HTTPS_PORT` | `80` / `443` | Ports publiés par Caddy (8080/8443 sous Podman rootless) |
| `APP_IMAGE` / `TOOLS_IMAGE` | — | Images pré-construites depuis un registry (GHCR via la CI) au lieu de builder sur l'hôte — renseigner les deux |
| `SMTP_HOST/PORT/USER/PASS` | — | Serveur SMTP sortant |
| `SMTP_FROM` | `noreply@...` | Adresse expéditrice |
| `ADMIN_EMAIL` | `admin@repaircafe.local` | Email du compte admin initial (seed) |
| `MIGRATION_OUTPUT_DIR` | `./migration-output` | Dossier des JSON à importer (script `db:import`) |
| `BACKUP_DIR` | `./backups` | Répertoire des sauvegardes (scripts/backup.sh) |
| `RETENTION_DAYS` | `35` | Rétention des sauvegardes quotidiennes (une par mois conservée 12 mois) |
| `BACKUP_HOOK` | — | Commande de copie externe appelée avec le fichier de sauvegarde (règle 3-2-1) |

## Déploiement VPS

Architecture de production (tout est dans `docker-compose.yml`) :

```
Internet ──> Caddy (80/443, HTTPS automatique) ──> app:3000 ──> PostgreSQL
                                                         ↑
                              migrate (one-shot, exécuté AVANT le démarrage de l'app)
```

- **Caddy** obtient et renouvelle les certificats Let's Encrypt sans
  intervention, ajoute les headers de sécurité (HSTS, nosniff, frame-deny…)
  et compresse les réponses. Seuls les ports 80/443 sont exposés sur l'hôte :
  ni l'app ni PostgreSQL ne sont joignables directement depuis l'extérieur.
- **app** tourne en utilisateur non-root, avec healthcheck sur `/healthz`,
  limites CPU/RAM, logs rotatés (10 Mo × 3) et `init` (reaping des processus).
- **migrate** (image `tools`, avec drizzle-kit) applique les migrations de
  schéma avant le démarrage de l'app : si une migration échoue, l'app ne
  démarre pas.
- **Sauvegardes** quotidiennes automatiques (timer systemd) avec rétention,
  copie externe optionnelle et procédure de restauration documentée.

### Installation initiale (une fois)

```bash
# Sur le VPS (Ubuntu/Debian avec Docker installé)
sudo git clone https://github.com/scttpr/repair-app /opt/repair-cafe
cd /opt/repair-cafe
sudo cp .env.example .env
# Éditer .env : POSTGRES_PASSWORD, SMTP réel, DOMAIN, APP_URL=https://...
sudo chmod 600 .env

# Premier démarrage (build + migrations automatiques)
sudo docker compose up -d --build
# Initialisation (une fois) : paramètres + compte admin
sudo docker compose run --rm migrate npm run db:seed

# Démarrage au boot + sauvegarde quotidienne (03:00)
sudo cp deploy/repair-cafe.service deploy/repair-cafe-backup.service \
      deploy/repair-cafe-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now repair-cafe.service repair-cafe-backup.timer
```

Au préalable, faire pointer le DNS du domaine vers le VPS : Caddy ne peut
obtenir le certificat que si le domaine répond sur les ports 80/443.

### Déploiement d'une nouvelle version

```bash
cd /opt/repair-cafe
sudo git pull
sudo ./scripts/deploy.sh
```

`deploy.sh` enchaîne : sauvegarde de la base → build des images →
migrations → redémarrage des services → ménage des images obsolètes.
En cas d'échec (build ou migration), le script s'arrête avant de toucher
à l'application en cours d'exécution, et la sauvegarde prise au début
permet de revenir en arrière.

Variante « image pré-construite » : la CI GitHub Actions
(`.github/workflows/ci.yml`) vérifie checks/tests/build à chaque push et
publie les images `app` et `tools` sur GHCR à chaque push sur `main`.
Renseigner alors `APP_IMAGE` et `TOOLS_IMAGE` dans `.env` :
`deploy.sh` télécharge les images au lieu de builder sur le VPS.

### Sauvegarde et restauration

- **Automatique** : `deploy/repair-cafe-backup.timer` exécute
  `scripts/backup.sh` tous les jours vers 03:00 (dump compressé dans
  `BACKUP_DIR` — `/var/backups/repair-cafe` via l'unité systemd — avec
  rétention de 35 jours plus une sauvegarde par mois conservée 12 mois,
  et vérification d'intégrité du dump).
- **Manuelle** : `./scripts/backup.sh`.
- **Copie externe** (règle 3-2-1) : définir `BACKUP_HOOK` dans `.env` avec
  le chemin d'un script qui copie le dump hors du VPS (restic, rclone…).
- **Restauration** : `./scripts/restore.sh backups/repaircafe-AAAAMMJJ-HHMMSS.sql.gz`
  — demande confirmation, prend un dump de sécurité de l'état actuel,
  arrête l'app, restaure, redémarre.

Penser à conserver aussi une copie du fichier `.env` (secrets) dans un
endroit sûr, hors du VPS.

### Supervision

- `/healthz` répond 200 si l'app et la base sont joignables, 503 sinon
  (utilisé par les healthchecks Docker et la sonde active de Caddy).
- Brancher une supervision externe (ex. Uptime Kuma) sur
  `https://<domaine>/healthz`.
- Logs : `docker compose logs -f app` (rotation json-file 10 Mo × 3).

## Contribuer

Les contributions sont bienvenues ! Lisez [CONTRIBUTING.md](CONTRIBUTING.md)
pour préparer l'environnement et connaître les conventions, et consultez les
[issues ouvertes](https://github.com/scttpr/repair-app/issues).
Ce projet adhère au [Contributor Covenant](CODE_OF_CONDUCT.md).

## Licence

Ce projet est publié sous licence **GNU AGPL-3.0** — voir [LICENSE](LICENSE).
En résumé : vous pouvez utiliser, modifier et redistribuer ce logiciel,
y compris en service réseau, à condition de conserver la licence et de
publier le code source de vos modifications (copyleft).

« Repair Café » est une marque de la Stichting Repair Café International.
Cette application n'est pas affiliée à la fondation ; elle s'adresse aux
groupes locaux du mouvement et à toute association de réparation bénévole.
