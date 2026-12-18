#!/usr/bin/env bash
# Restauration d'une sauvegarde PostgreSQL (fichier .sql.gz produit par
# scripts/backup.sh).
#
# ATTENTION : remplace le contenu actuel de la base. L'application est
# arrêtée pendant l'opération et un dump de sécurité de l'état actuel est
# pris au préalable (dans BACKUP_DIR, comme une sauvegarde normale).
#
# Usage : ./scripts/restore.sh backups/repaircafe-20251217-030000.sql.gz

set -euo pipefail

if [ $# -ne 1 ]; then
	echo "Usage : $0 <sauvegarde.sql.gz>" >&2
	exit 1
fi
file="$1"
if [ ! -f "$file" ]; then
	echo "ERREUR : fichier introuvable : $file" >&2
	exit 1
fi

cd "$(dirname "$0")/.."

echo "ATTENTION : le contenu actuel de la base sera remplacé par :"
echo "  $file"
read -r -p "Confirmer la restauration ? [y/N] " answer
if [ "$answer" != "y" ] && [ "$answer" != "Y" ]; then
	echo "Annulé."
	exit 0
fi

echo "==> Sauvegarde de sécurité de l'état actuel"
./scripts/backup.sh

echo "==> Arrêt de l'application"
docker compose stop app caddy

echo "==> Restauration dans la base repaircafe"
# Le dump contient --clean --if-exists : les objets existants sont supprimés
# puis recréés. ON_ERROR_STOP interrompt dès la première erreur SQL.
gunzip -c "$file" | docker compose exec -T db psql -U postgres -d repaircafe -v ON_ERROR_STOP=1 -q

echo "==> Redémarrage des services"
docker compose start app caddy

echo "==> Restauration terminée. Vérification : docker compose ps"
