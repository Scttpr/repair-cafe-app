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
| **Cotisations** | Enregistrement rapide, montants libres, périodes, modes de paiement ; relances manuelles à J-30 et après expiration, dédupliquées par période d'adhésion |
| **Séances** | Planification et édition des permanences, feuille de séance avec saisie rapide des réparations et pointage des bénévoles ; suppression protégée si un historique existe |
| **Formations** | Ateliers thématiques (soudure, vélo, couture...) : formateur, jauge de places revérifiée dans la transaction, inscriptions idempotentes et liste des participants |
| **Réparations** | Création et édition des fiches objets (catégorie, résultat, poids, résolution, CO₂ évité) ; CO₂ saisi manuellement ou calculé avec le facteur configurable ; statistiques d'impact |
| **Dons & CERFA** | Enregistrement des dons, reçus fiscaux PDF numérotés par année dans un registre concurrence-safe, snapshot immuable et envoi par email |
| **Accueil permanence** | À `/accueil`, parcours public en étapes : le visiteur saisit son email, puis — selon qu'il est connu et à jour de cotisation — complète son inscription et/ou déclare sa cotisation, décrit son objet et reçoit un QR code valable 24 h. **Aucun membre, paiement, don, réparation ou pointage n'est créé à cette étape.** Un membre de l'équipe authentifié scanne le QR (caméra ou saisie manuelle), vérifie le profil et les règlements avec le visiteur, puis l'oriente vers une table dans `/admin/arrivals/scan`. Toute opération financière exige un trésorier ou un administrateur. |
| **Paramètres** | Informations association (pour CERFA), valeurs par défaut (cotisation, lieu/horaires), facteur CO₂, gestion des utilisateurs et rôles |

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

### Accueil en permanence : parcours à étapes puis validation humaine

Le parcours public est volontairement séparé de toute écriture métier :

`Visiteur sur /accueil → email → (inscription et/ou cotisation selon le cas) → objet → QR → scan par l'équipe → profil validé → table assignée`

1. **Email** : le visiteur saisit son email. Le serveur recherche une fiche
   membre et renvoie un branchement minimal (nouveau visiteur / membre connu,
   cotisation à jour ou échue) — jamais d'identité ni de dates. Cette recherche
   est rate-limitée pour limiter l'énumération de membres.
2. **Étapes conditionnelles** : un email inconnu passe par l'inscription
   (coordonnées) puis la cotisation ; un membre dont la cotisation a expiré ne
   repasse que par la cotisation ; un membre à jour va directement à l'objet.
   La cotisation est **pré-remplie avec le montant habituel**
   (`default_membership_amount`, modifiable) et un **don en complément
   optionnel** est proposé à côté. Les montants saisis sont des déclarations à
   confirmer sur place, jamais des paiements en ligne. La navigation entre
   étapes requiert JavaScript.
3. **Objet et QR** : une seule soumission finale réunit toutes les étapes. Le
   serveur re-vérifie tout : pour un email connu, l'identité est recopiée depuis
   la fiche membre (le formulaire ne peut pas l'écraser — anti-usurpation) ; pour
   un email inconnu, prénom et nom sont exigés. Seul un enregistrement dans
   `arrival_requests` est créé, en attente et expirant après 24 h. Un retry avec
   le même identifiant client retrouve la même demande au lieu de la dupliquer.
4. Le QR contient une URL vers une route administrateur avec un token opaque. Seul
   le SHA-256 du token est stocké ; le secret HMAC est conservé dans les paramètres
   serveur. À ce stade, aucune fiche membre, cotisation, don, réparation ou présence
   n'est créée.
5. Dans **Admin > Valider un accueil**, un bénévole, trésorier ou administrateur
   authentifié utilise la caméra (`BarcodeDetector`) ou colle le contenu du QR.
   Il compare les données avec le visiteur, choisit la séance et une table de cette
   séance, puis valide ou refuse la demande dans une transaction. Sans
   correspondance exacte d'email, des **fiches proches sont signalées**
   (même identifiant avec un autre domaine, email à petite distance d'édition,
   même nom complet) pour éviter de créer un doublon — alerte non bloquante,
   le staff décide.
6. La validation crée les écritures nécessaires (membre, cotisation, don, réparation,
   présence à la table) — le visiteur apparaît alors dans la feuille de séance — et
   oriente le visiteur. Le QR est ensuite consommé : un nouveau scan ne peut pas
   rejouer l'opération. Un bénévole peut valider le profil existant d'un membre dont
   la cotisation est à jour, sans règlement à confirmer. La création d'un profil, une
   cotisation due, les dons, les CERFA et la réactivation d'une archive exigent un
   trésorier ou un administrateur.

> **Note** : l'ancienne page publique `/inscription` (pré-inscription à une séance
> ou une formation, avec écriture immédiate) a été retirée. Le service
> `registerForSession` et son schéma sont conservés dans `src/lib/server/services/`
> pour une éventuelle réintroduction ; plus aucune route ne les appelle.

### En développement (avec Docker, hot reload)

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
# + Mailpit pour intercepter les emails (magic links) :
docker compose --profile dev up -d mailpit
```

L'app est joignable sur `http://localhost:5173` (Caddy est désactivé en
dev, l'URL est forcée à `http://localhost:5173`) ; PostgreSQL est exposé
sur `localhost:5432` pour un accès psql local.

### Script de développement local

Pour éviter de retenir les commandes Compose :

```bash
./scripts/dev.sh up          # stack en arrière-plan + seed initial
./scripts/dev.sh dev         # hot reload au premier plan (après up/seed initial)
./scripts/dev.sh logs        # logs de l'app
./scripts/dev.sh test        # check + Vitest dans Docker
./scripts/dev.sh install-e2e # Chromium, une fois sur l'hôte
./scripts/dev.sh test-e2e    # Playwright, stack déjà démarrée
./scripts/dev.sh down        # arrêt sans supprimer les volumes
```

`./scripts/dev.sh help` affiche toutes les commandes. `test` crée une base
temporaire, applique les migrations puis la supprime à la fin ; il ne touche
ni à `repaircafe` ni à `repaircafe_test`. `test-e2e` nécessite Node.js 22 +
npm sur l'hôte et une stack `up` ou `dev` déjà lancée.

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

La migration `0003` ajoute les demandes d'accueil, les journaux d'audit, le
soft delete des membres et le registre CERFA annuel avec snapshot. La migration
`0004` ajoute `notification_logs` et son index unique pour dédupliquer les
confirmations et relances sans journaliser les adresses email. Sauvegarder la
base et tester ces migrations sur une copie avant de les appliquer en production.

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
`MigratedMembership` et `MigratedRepair` dans
`src/lib/server/services/import-dolibarr.ts` ; `scripts/import-data.ts` est
l'adaptateur CLI. Les anciens IDs Dolibarr sont conservés dans `oldDolibarrId`
pour traçabilité, et les séances sont reconstituées et dédupliquées depuis les
dates, horaires et lieux des réparations.

L'import est **transactionnel et idempotent** : les mappings d'IDs déjà présents
sont récupérés, une seconde exécution compte les lignes `existing` au lieu de
les dupliquer, et les compteurs distinguent `inserted`, `existing` et `skipped`.
Une erreur de validation ou de conflit annule l'ensemble de l'import.

```bash
MIGRATION_OUTPUT_DIR=/chemin/vers/json npm run db:import
```

> **Attention — données personnelles** : ces fichiers contiennent des données
> personnelles d'adhérents (RGPD). Ne les committez jamais (le dossier
> `migration-output/` est dans `.gitignore`) et supprimez-les après import.
> Les scripts d'export Dolibarr eux-mêmes ne sont pas inclus dans ce dépôt.

## Tests

```bash
npm run check         # svelte-check : types et templates Svelte
npm run build         # build de production (adapter-node)
npm run test          # Vitest : unitaires + intégration PostgreSQL
npm run test:e2e      # Playwright : parcours publics + admin (voir ci-dessous)
```

Les tests couvrent notamment les rôles/permissions, les schémas Zod, les dates
et fuseaux, les emails, les workflows d'accueil et d'inscription, les jauges
concurrentes, le registre CERFA, les notifications et l'import Dolibarr.

**Vitest tronque les tables de la base de test.** Utiliser exclusivement une
base jetable, migrée à jour, jamais la base de développement ou de production :

```bash
createdb repaircafe_test
DATABASE_URL=postgres://postgres:postgres@localhost:5432/repaircafe_test npm run db:migrate
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/repaircafe_test npm run test
```

`TEST_DATABASE_URL` vaut par défaut `postgres://postgres:postgres@localhost:5432/repaircafe_test`.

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

Couverture : landing, retrait de l'ancienne page /inscription (404), parcours
d'accueil à étapes pour un nouveau visiteur (email → inscription → cotisation →
objet → QR) puis scan/validation du QR avec orientation vers une table et rejeu
du QR refusé, membre connu à jour allant directement à l'étape objet, membre à
cotisation échue passant par l'étape cotisation, connexion admin par magic link.
Les tests utilisent des données jetables `@e2e.test` supprimées automatiquement
au teardown. Utiliser de préférence une base dédiée : si la séance marqueur est
encore référencée par une donnée inconnue, le cleanup s'interrompt au lieu de
propager une suppression en cascade. Variables : `E2E_BASE_URL`,
`E2E_MAILPIT_URL`, `DATABASE_URL`, `E2E_CHROMIUM_PATH`. La CI exécute également
ces tests sur une app et un Mailpit éphémères.

Note : le rate limiting s'applique aussi aux tests — espacez les runs de
quelques minutes si une limite est atteinte (login : 5/15 min par email et
30/15 min par IP ; accueil : recherche email 30/10 min et dépôt 20/10 min).
Autre piège de dev : le bootstrap client de SvelteKit s'hydrate après l'événement
`load` (import dynamique) — les tests attendent `networkidle` après chaque
`page.goto()` (helper `gotoHydrated`) pour qu'un fill ne soit pas écrasé par
l'hydratation.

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
│   │       ├── emails/         # templates HTML échappés (magic link, CERFA, confirmations, relances)
│   │       ├── guards.ts       # garde d'autorisation centralisée (actions/loads)
│   │       ├── logger.ts       # logger JSON minimal (serveur)
│   │       ├── rate-limit.ts   # rate limiting en mémoire (login, formulaires publics)
│   │       ├── roles.ts        # matrice des permissions (module pur, testé)
│   │       ├── services/       # logique métier transactionnelle (membres, cotisations,
│   │       │                   #   réparations, participations, accueil, inscription,
│   │       │                   #   notifications, import Dolibarr) — les routes parsent,
│   │       │                   #   valident et appellent les services
│   │       └── db/
│   │           ├── schema.ts   # schéma Drizzle complet
│   │           ├── index.ts    # client DB
│   │           └── seed.ts     # données initiales (non destructif)
│   └── routes/
│       ├── +page.svelte        # landing
│       ├── login/              # demande magic link
│       ├── auth/verify/        # validation token
│       ├── logout/
│       ├── accueil/            # parcours public d'arrivée en étapes + QR, sans écriture métier
│       ├── healthz/            # sonde de santé (healthchecks Docker, supervision)
│       └── admin/
│           ├── +page.svelte    # dashboard (stats, alertes selon permissions)
│           ├── arrivals/       # scan caméra/manuel, validation et orientation du QR
│           ├── members/        # CRUD membres, archives et réactivation auditée
│           ├── memberships/    # cotisations
│           ├── sessions/       # permanences + feuille de séance
│           ├── trainings/      # formations (jauge, inscrits, formateur)
│           ├── repairs/        # création/édition des réparations + stats CO₂
│           ├── donations/      # dons + CERFA (snapshot et PDF immuables)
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

Précisions de gestion : l'ajout et le retrait de présences ainsi que les
assignations sont de la saisie courante bénévole. Supprimer une réparation ou
une table exige trésorier/admin, et supprimer une séance ou formation est
réservé à l'admin. La modification d'une formation suit la gestion des membres
(trésorier/admin), tandis qu'une séance repair est modifiable dès le bénévole.
L'accueil peut indiquer à un bénévole qu'une validation financière est requise,
sans lui transmettre les montants ni les dates correspondantes.

## Sécurité

- **Auth sans mot de passe** : magic links à usage unique, expiration 15 min.
  Tokens aléatoires hashés (SHA-256) en base, sessions en base également.
- **Accueil** : dépôt public sans écriture métier, QR expirant après 24 h et token
  HMAC opaque dont seul le SHA-256 est stocké. La validation authentifiée est
  transactionnelle et consomme la demande. Les montants, dates de cotisation,
  `tokenHash` et `clientRequestId` ne sont pas sérialisés pour un bénévole.
  La recherche d'email de l'étape 1 ne révèle que le branchement du parcours
  (email connu ou non, cotisation à jour ou non) — jamais d'identité ni de
  dates — et elle est rate-limitée (30/10 min par IP) ; pour un email connu,
  l'identité de la demande est recopiée depuis la fiche membre côté serveur,
  jamais depuis le formulaire (anti-usurpation).
- **Sessions** : cookies httpOnly, sameSite=lax, secure en prod, expiration 30 j glissante
- **CSRF** : protection SvelteKit native (`checkOrigin`)
- **Autorisations** : garde centralisée (`src/lib/server/guards.ts`) appliquée sur
  toutes les actions admin ; la matrice ci-dessus est appliquée côté serveur et
  les commandes interdites sont masquées dans la navigation et les formulaires
- **Rate limiting** : en mémoire (`src/lib/server/rate-limit.ts`) sur le login
  (anti email-bombing) et les formulaires publics ; à remplacer par un stockage
  partagé si l'app tourne en multi-instances
- **Transactions** : la validation d'accueil, les cotisations, reçus fiscaux,
  inscriptions et imports multi-écritures sont atomiques — une erreur annule tout
- **Audit** : les actions sensibles sont journalisées en insertion seule dans le
  code applicatif, sans route de modification/suppression. Cette convention
  n'est pas renforcée par un trigger PostgreSQL.
- **Validation** : Zod côté serveur sur toutes les actions
- **RGPD** : consentements email/SMS explicites, pas de données sensibles inutiles ;
  `notification_logs` déduplique les envois sans conserver l'adresse email
- **Reçus fiscaux** : unicité `(année, numéro)`, séquence annuelle sous verrou,
  snapshot immuable utilisé pour le PDF et l'email ; télécharger un reçu exige
  le rôle trésorier ou admin

Pour signaler une vulnérabilité, voir [SECURITY.md](SECURITY.md).

## Variables d'environnement

| Variable | Défaut | Description |
|---|---|---|
| `DATABASE_URL` | `postgres://...` | Connexion PostgreSQL (dev sur l'hôte) |
| `POSTGRES_PASSWORD` | — | Mot de passe PostgreSQL (requis par docker-compose) |
| `APP_URL` | `http://localhost` | URL publique (liens email, QR codes, protection CSRF via `ORIGIN`) |
| `APP_TIMEZONE` | `Europe/Paris` | Fuseau métier de `todayStr()` (dates du jour, séances à venir, relances) ; repli sur le défaut si la valeur est invalide |
| `DOMAIN` | `localhost` | Domaine public servi par Caddy (HTTPS automatique) |
| `ADDRESS_HEADER` | `x-forwarded-for` | En-tête lu par adapter-node pour `getClientAddress()` derrière Caddy |
| `XFF_DEPTH` | `1` | Nombre de sauts proxy de confiance ; évite d'utiliser l'IP de Caddy pour le rate limiting |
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
