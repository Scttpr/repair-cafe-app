# Changelog

Tous les changements notables de ce projet sont documentés dans ce fichier.

Le format est basé sur [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/),
et le projet adhère au [Semantic Versioning](https://semver.org/lang/fr/).

## [Non publié]

### Ajouté

- **Déploiement sans build sur le VPS** (`scripts/deploy-remote.sh`) : images
  construites sur le poste admin depuis un tag, envoyées par SSH avec le code ;
  `deploy.sh` accepte `SKIP_BUILD=1` et `DEPLOY_START=0` (base migrée, app non
  démarrée tant que SMTP et domaine manquent)
- **Instance locale** sur un poste de développement (section du README) :
  unités systemd utilisateur `deploy/user/` (démarrage et sauvegarde
  quotidienne avec rattrapage), variables `IMAGE_NAME`, `CADDY_BIND`,
  `MAILPIT_SMTP_PORT` / `MAILPIT_UI_PORT`

- **Anonymisation des fiches archivées** depuis plus de 3 ans (tâche planifiée
  `anonymizeArchivedMembers`) : la fiche reste pour les statistiques, sans
  donnée identifiante ; les dons gardent leur copie fiscale du donateur
- **Refus des rappels d'adhésion** (`members.email_opt_out`) : case « ne souhaite
  pas recevoir les rappels » sur la fiche ; chaque rappel indique comment refuser
  et répond à l'email de contact de l'association (`assoc_email`)

- **Tests e2e étendus** (`tests/workflows.spec.ts`) : cotisation, don et reçu CERFA
  (PDF, annulation, duplication), séance (tables, bénévole), paramètres et
  comptes, accueil sans QR, journal d'audit, lien de connexion invalide ;
  teardown étendu (comptes, dons sans fiche, séances « E2E workflow »)
- **Liste des demandes d'accueil** `/admin/arrivals` (en attente, puis récentes sur
  7 jours) et validation par identifiant `/admin/arrivals/requests/[id]`, sans
  QR ; page et logique de validation partagées avec `/admin/arrivals/[token]`
  (`arrival-page.ts`, composant `ArrivalValidation`) ; astuce appareil photo natif
  sur la page de scan
- **Tâches planifiées** (`src/lib/server/jobs.ts`, démarrées par le hook `init`) :
  expiration des demandes d'accueil, purge RGPD (demandes clôturées > 30 j, magic
  links utilisés/expirés > 1 j, sessions expirées), verrou consultatif, journal
  de compteurs ; `JOBS_ENABLED=false` pour désactiver
- **Tables par défaut** : « Créer N tables » dans la feuille de séance (idempotent) et
  création rapide d'une table depuis la validation d'accueil
  (`services/session-tables.ts`)
- `ATTENDANCE_ROLES` / `attendanceRoleLabel()` (`constants.ts`) ; `role` de
  présence validé contre cette liste
- **Cotisations modifiables et supprimables** (`/admin/memberships/[id]`,
  `updateMembership` / `deleteMembership`, audit `membership.updated` /
  `membership.deleted`) ; la fin d'adhésion de la fiche est recalculée dans la
  même transaction (max des cotisations restantes, une date importée sans
  cotisation correspondante est conservée)
- **Dons modifiables et supprimables** tant qu'aucun reçu n'est émis
  (`/admin/donations/[id]`, `updateDonation` / `deleteDonation`, audit)
- **Annulation de reçu fiscal** avec motif obligatoire (`cerfa.cancelled`) :
  le numéro reste au registre et n'est jamais réattribué, le don est exclu des
  totaux et statistiques, affiché barré avec badge « Reçu annulé » ; le PDF
  reste téléchargeable avec la mention « ANNULÉ » ; bouton « Dupliquer pour
  correction ». Migration `0007` : `donations.cancelled_at` et
  `donations.cancellation_reason`
- Paramètres : section « Reçus fiscaux » (`cerfa_prefix`) et nouveau paramètre
  `assoc_object` (objet de l'association sur les reçus, repli sur la valeur par
  défaut si vide) ; les clés éditables connues s'affichent même sans ligne en base
- Parcours public d'accueil `/accueil` en étapes : saisie de l'email puis,
  selon le branchement serveur (nouveau visiteur / cotisation échue / à jour),
  inscription et/ou déclaration de cotisation avant l'étape objet et le QR code
- Recherche d'email rate-limitée (30/10 min par IP) ne révélant que le
  branchement du parcours, sans identité ni dates
- Étape cotisation : montant **pré-rempli** depuis `default_membership_amount`
  (modifiable, vide si non configuré) et **don en complément optionnel** ;
  un membre à jour (étape sautée) ne déclare pas de cotisation mais peut
  déclarer un don à l'étape objet
- Alerte **anti-doublon** à la validation d'accueil : sans correspondance
  exacte d'email, les fiches proches sont listées avec lien (même identifiant
  email avec un autre domaine, email à distance d'édition ≤ 2, même nom
  complet) — alerte non bloquante, le staff décide
- `levenshtein()` dans `src/lib/text.ts` (distance d'édition, testée)
- Page `/admin/audit` : journal d'audit en lecture seule, paginé, filtrable
  (action, type d'entité, période), avec acteur et lien vers l'entité
- `src/lib/server/config.ts` : configuration centralisée (`APP_URL`, `SMTP_*`) ;
  en production, l'app refuse de démarrer sans `SMTP_HOST`
- Helpers testés `parsePositiveInt` / `parseYear` (`src/lib/params.ts`),
  `escapeLike` (`text.ts`), `addDays` (`dates.ts`) et
  `getDefaultMembershipAmount()` (repli unique à 10.00)

### Modifié

- Feuille de séance : bénévoles présents et visiteurs (avec leur table) séparés ;
  libellés de rôles de présence partout (séances, formations, fiche membre)
- Accueil public : `donAddress/donZip/donTown` retirés du schéma public (jamais
  envoyés) ; la validation par l'équipe les conserve
- **Fin d'adhésion à source unique** : le champ « Fin d'adhésion » est retiré du
  formulaire membre (il n'avait aucun effet quand on l'avançait, la fin effective
  étant max(fiche, cotisations)) ; la colonne reste une valeur importée/historique
  et la fiche membre affiche la fin effective
- Nouvelle cotisation et nouveau don proposent tous les membres non archivés
  (statut entre parenthèses si non actif) ; la présélection `?member=` fonctionne
  pour eux
- **Lien magique** : `GET /auth/verify` affiche une page « Confirmer la connexion »
  sans consommer le jeton (les scanners de liens ne l'invalident plus) ; le
  clic (POST) crée la session. La page de connexion affiche les erreurs
  `missing_token` / `invalid_token` / `unauthorized`
- Paramètres d'URL invalides (`?page=abc`, `?year=abc`) : repli sur la valeur
  par défaut au lieu d'une erreur 500 ; la recherche de membres échappe `%`, `_` et `\`
- Réparations : statistiques par année basées sur la date de séance (à défaut
  la date de création), liste paginée (50/page) ; même règle sur le tableau de bord
- Tableau de bord : date et année dans le fuseau applicatif, cotisations
  expirant bientôt sur la fin effective (fiche et cotisations), dons annulés exclus
- `category` et `paymentMethod` validés contre `REPAIR_CATEGORIES` / `PAYMENT_METHODS`
- `docker-compose.yml` : `SMTP_HOST` n'a plus de défaut `mailpit` (fixé par
  `docker-compose.dev.yml`) ; défaut d'`APP_URL` aligné sur `http://localhost`
- `createArrivalRequest` résout l'identité côté serveur : pour un email connu,
  prénom, nom, coordonnées et consentement sont recopiés depuis la fiche membre
  (anti-usurpation) ; pour un email inconnu, prénom et nom sont exigés (400)
- Un moyen de paiement n'est stocké que si un montant est déclaré
- Tests e2e : attente de la fin de l'hydratation Svelte (`gotoHydrated`,
  `networkidle`) après chaque navigation — en dev, le bootstrap client par
  import dynamique peut sinon écraser un fill joué trop tôt
- **Modèle d'accès « admin unique (bureau) »** : seuls les membres du bureau
  actifs et non archivés ont un compte, et tout compte actif a tous les droits.
  Les gardes (`authorize` / `assertAuthorized`) vérifient uniquement qu'un compte
  actif est authentifié, sur tous les chargements et actions admin et sur
  l'endpoint PDF ; toute l'interface admin est visible pour chaque compte
- **Le compte suit la fiche membre** (`services/accounts.ts`) : une modification
  de fiche (plus « Bureau » ou plus active) ou un archivage désactive le compte
  lié dans la même transaction (audit `user.deactivated` avec la raison), sans
  jamais le réactiver automatiquement ; refus explicite si cela désactiverait le
  dernier compte actif. Création, modification, archivage et réactivation de
  fiche passent par des services transactionnels audités (`createMember`,
  `updateMember`, `archiveMember`, `reactivateMember`)
- Paramètres > Utilisateurs : plus de badge de rôle ; l'activation d'un compte
  est refusée si sa fiche n'est plus éligible et est auditée
  (`user.activated` / `user.deactivated`) ; les comptes historiques sans fiche
  sont signalés « non lié à une fiche » et peuvent être liés à une fiche du
  bureau active (`user.linked`) ; l'ajout d'un compte met l'email en minuscules
  et ne traite comme doublon que la violation d'unicité
- Le seed crée le compte initial avec une fiche membre du bureau active liée
- Validation d'accueil : plus de restriction financière par rôle (cotisations,
  dons et réactivation d'une fiche archivée accessibles à tout compte)
- Migration `0006_acces_bureau_emails` : emails des fiches et des comptes
  normalisés `lower(trim(email))` (la migration échoue en listant les ids si cela
  crée des doublons) ; unicité par index sur `lower(email)`

### Supprimé

- **Minimisation des données personnelles** (migrations `0008`, `0009`) :
  civilité, téléphone fixe, adresse et code postal, pays, provenance, secteur
  géographique et consentements email/SMS retirés de la fiche membre ; adresse,
  code postal et consentement retirés des demandes d'accueil. Les adresses
  existantes sont d'abord recopiées dans les dons sans adresse dont le reçu
  n'est pas émis ; un membre sans consentement email passe en refus des rappels
  (aucun nouvel envoi)
- **Parcours d'accueil simplifié** : l'étape « première visite » ne demande plus
  que prénom, nom, téléphone et ville (optionnels hors nom) ; l'adresse n'est
  demandée qu'avec un don, et reprise du dernier don pour un membre connu
- Mention « allergies » des notes libres (donnée de santé)

- Page publique `/inscription` (pré-inscription à une séance avec écriture
  immédiate) : route, liens (landing, fiche formation) et test e2e associés.
  Le service `registerForSession`, le schéma `inscriptionSchema`, `buildLookup`,
  `getCapacity`, l'email de confirmation de séance (`notifySessionConfirmation`,
  `sendSessionConfirmationEmail`, template) et leurs tests unitaires sont
  supprimés (récupérables via git)
- Rôles applicatifs administrateur / trésorier / bénévole / lecteur : colonne
  `users.role` et enum `user_role`, `src/lib/server/roles.ts`,
  `USER_ROLE_LABELS`, objet `permissions` du layout admin et tous les
  masquages associés (finances masquées aux bénévoles, messages « Seul un admin
  peut… », confirmation financière par un trésorier à l'accueil)
- Colonnes mortes `donations.cerfa_pdf_path` et `members.member_type` (ignorée
  à l'import Dolibarr), paramètre inutilisé `cerfa_next_number` du seed
- Index redondants `magic_links_token_idx`, `arrival_requests_token_idx`
  (couverts par les contraintes uniques) et doublon d'unicité sur `users.email`

### Sécurité

- Sauvegardes créées en 600 (données personnelles) ; ports de dev (app,
  PostgreSQL, Mailpit) liés à 127.0.0.1 au lieu de toutes les interfaces
- Images de dev (`:dev`) et de production distinctes : un build de l'une ne
  remplace plus l'autre (migrations de dev appliquées par erreur à une autre
  stack)

- Login anti-énumération : la recherche du compte, la création du magic link et
  l'envoi de l'email se font en tâche de fond après le rate limiting ; la
  réponse est identique et en temps quasi constant que le compte existe ou non
  (les échecs d'envoi sont journalisés, plus signalés à l'utilisateur)
- Emails insensibles à la casse partout : magic links invalidés et créés avec
  l'email en minuscules, recherche des comptes sur `lower(email)`, unicité des
  fiches et des comptes garantie en base sur `lower(email)`
- Désactivation automatique du compte d'un membre qui quitte le bureau ou est
  archivé ; les sessions d'un compte désactivé sont immédiatement invalides
- Migration 0006 : avant la suppression du rôle applicatif, les anciens comptes
  trésorier/bénévole/lecteur sont désactivés (ils auraient sinon obtenu tous les
  droits), ainsi que les comptes admin liés à une fiche non éligible s'il reste
  un autre compte actif ; leurs sessions sont supprimées. Les comptes admin
  historiques sans fiche restent actifs, signalés « non lié » dans Paramètres
- Création, activation et liaison de compte revérifient l'éligibilité de la
  fiche sous verrou (pas de compte actif sur une fiche retirée du bureau en
  concurrence)
- Lien magique consommé atomiquement (une double soumission ne crée pas deux
  sessions)

### Corrigé

- Modification d'une fiche membre : le formulaire postait vers une action
  inexistante (404) ; il cible désormais `?/update`
- Montant de cotisation par défaut : valeur vide acceptée dans les paramètres
  (aucun pré-remplissage), repli à 10.00 uniquement si le paramètre n'existe
  pas ; même source pour accueil, validation d'arrivée et saisie manuelle
  (`validateSettingValue`)
- Liste des membres : fin d'adhésion effective (fiche ou cotisations) calculée en
  une requête au lieu de la colonne brute
- Détection de doublons à l'accueil : préfiltre SQL (identifiant email, longueur
  d'email, nom complet) au lieu de charger toute la table des membres
- Une cotisation rétroactive ne fait plus reculer la fin d'adhésion connue
  (date importée ou cotisation plus récente conservée)
- Modifier l'année d'une cotisation met à jour son libellé automatique ; un
  libellé personnalisé est conservé
- Tâches planifiées désactivées pendant les e2e de la CI ; documentation de la
  réimportation Dolibarr après suppression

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

- Sauvegardes créées en 600 (données personnelles) ; ports de dev (app,
  PostgreSQL, Mailpit) liés à 127.0.0.1 au lieu de toutes les interfaces
- Images de dev (`:dev`) et de production distinctes : un build de l'une ne
  remplace plus l'autre (migrations de dev appliquées par erreur à une autre
  stack)

- Audit pré-publication : aucun secret ni donnée personnelle dans le dépôt
  (l'historique git est neuf, l'ancien historique contenait des documents
  internes à l'association)

[Non publié]: https://github.com/scttpr/repair-app/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/scttpr/repair-app/releases/tag/v1.0.0
