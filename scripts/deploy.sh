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

set -euo pipefail

cd "$(dirname "$0")/.."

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
