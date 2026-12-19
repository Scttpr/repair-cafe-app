#!/usr/bin/env bash
# Déploiement de l'application Repair Café (VPS).
#
# Enchaîne, de façon sûre et rejouable :
#   1. démarrage de la base si nécessaire
#   2. sauvegarde PostgreSQL AVANT tout changement (scripts/backup.sh)
#   3. construction des images (ou téléchargement si APP_IMAGE/TOOLS_IMAGE
#      pointent vers un registry, ex. GHCR via la CI GitHub Actions)
#   4. application des migrations de schéma
#   5. (re)démarrage des services
#   6. ménage des anciennes images
#
# En cas d'échec (build, migration), le script s'arrête AVANT de toucher à
# l'application en cours d'exécution ; la sauvegarde de l'étape 2 permet de
# revenir en arrière (scripts/restore.sh).
#
# Usage : ./scripts/deploy.sh
#
# Le .env du projet est chargé automatiquement (APP_IMAGE, TOOLS_IMAGE...),
# sans écraser les variables déjà présentes dans l'environnement.

set -euo pipefail

cd "$(dirname "$0")/.."

# Charge le .env du projet (APP_IMAGE, TOOLS_IMAGE...) de façon sûre :
# simples affectations KEY=VALUE lues ligne à ligne, sans exécuter le
# fichier. Une variable déjà présente dans l'environnement garde la
# priorité sur le .env.
if [ -f .env ]; then
	while IFS= read -r line || [ -n "$line" ]; do
		line="${line%$'\r'}" # tolère les fins de ligne Windows (CRLF)
		case "$line" in
			''|'#'*) continue ;; # ligne vide ou commentaire
			*=*) ;;               # affectation KEY=VALUE
			*) continue ;;        # ligne sans '=' : ignorée
		esac
		key="${line%%=*}"
		value="${line#*=}"
		case "$key" in
			''|[0-9]*|*[!A-Za-z0-9_]*) continue ;; # clé non valide : ignorée
		esac
		if [ -z "${!key+x}" ]; then
			value="${value%\"}"; value="${value#\"}"
			value="${value%\'}"; value="${value#\'}"
			export "$key=$value"
		fi
	done < .env
fi

echo "==> 1/6 Base de données"
docker compose up -d db

echo "==> 2/6 Sauvegarde avant déploiement"
./scripts/backup.sh

echo "==> 3/6 Images"
if [ -n "${APP_IMAGE:-}" ]; then
	docker compose pull app caddy db
else
	docker compose build app
fi
if [ -n "${TOOLS_IMAGE:-}" ]; then
	docker compose pull migrate
else
	docker compose build migrate
fi

echo "==> 4/6 Migrations de schéma"
docker compose run --rm migrate

echo "==> 5/6 Services"
docker compose up -d

echo "==> 6/6 Ménage des images obsolètes"
docker image prune -f

echo "==> Déploiement terminé"
docker compose ps
