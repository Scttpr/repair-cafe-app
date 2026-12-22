#!/usr/bin/env bash
# Sauvegarde PostgreSQL de l'application Repair Café.
#
# - Dump complet (pg_dump --clean --if-exists) compressé en .sql.gz, avec
#   vérification d'intégrité avant de le conserver.
# - Rétention : les sauvegardes de plus de RETENTION_DAYS jours sont
#   supprimées, SAUF celle du 1er de chaque mois, conservée 12 mois.
# - Copie externe optionnelle (règle 3-2-1) : si BACKUP_HOOK est défini,
#   il est exécuté avec le chemin du fichier en argument (ex. un script
#   qui appelle restic ou rclone).
#
# Variables (dans .env ou dans l'environnement — le .env du projet est
# chargé automatiquement ci-dessous, sans écraser l'environnement) :
#   BACKUP_DIR      répertoire de destination (défaut : ./backups)
#   RETENTION_DAYS  rétention des sauvegardes quotidiennes en jours (défaut : 35)
#   BACKUP_HOOK     commande de copie externe, appelée avec $1 = fichier
#
# Automatisation sur le VPS : voir deploy/repair-cafe-backup.service et
# deploy/repair-cafe-backup.timer (systemd, exécution quotidienne).

set -euo pipefail

# Les dumps contiennent des données personnelles : fichiers lisibles par le
# seul propriétaire (600), répertoire créé en 700.
umask 077

cd "$(dirname "$0")/.."

# Charge le .env du projet (BACKUP_DIR, RETENTION_DAYS, BACKUP_HOOK...) de
# façon sûre : simples affectations KEY=VALUE lues ligne à ligne, sans
# exécuter le fichier. Une variable déjà présente dans l'environnement
# garde la priorité sur le .env.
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

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-35}"
mkdir -p "$BACKUP_DIR"

timestamp=$(date +%Y%m%d-%H%M%S)
file="$BACKUP_DIR/repaircafe-$timestamp.sql.gz"

echo "==> Dump PostgreSQL dans $file"
if ! docker compose exec -T db pg_dump -U postgres -d repaircafe --clean --if-exists --no-owner | gzip > "$file"; then
	echo "ERREUR : dump échoué, fichier supprimé : $file" >&2
	rm -f "$file"
	exit 1
fi

# Un dump vide, tronqué ou qui ne ressemble pas à du pg_dump ne doit pas
# passer inaperçu : on le supprime et on échoue bruyamment.
# La mention « PostgreSQL database dump » est en 2e ligne du dump (la 1re
# est « -- ») ; sed lit le flux jusqu'à EOF (pas de SIGPIPE avec pipefail).
header=$(zcat "$file" 2>/dev/null | sed -n '1,3p' || true)
if [ ! -s "$file" ] || ! gzip -t "$file" 2>/dev/null || [[ "$header" != *"PostgreSQL database dump"* ]]; then
	echo "ERREUR : sauvegarde invalide, fichier supprimé : $file" >&2
	rm -f "$file"
	exit 1
fi
echo "    $(du -h "$file" | cut -f1) — intégrité vérifiée"

# Rétention : quotidien glissant + une sauvegarde par mois pendant 12 mois.
find "$BACKUP_DIR" -maxdepth 1 -name 'repaircafe-*.sql.gz' -mtime +"$RETENTION_DAYS" ! -name 'repaircafe-??????01-*' -delete
find "$BACKUP_DIR" -maxdepth 1 -name 'repaircafe-??????01-*.sql.gz' -mtime +365 -delete

# Copie externe optionnelle (règle 3-2-1 : au moins une copie hors du VPS).
if [ -n "${BACKUP_HOOK:-}" ]; then
	echo "==> Copie externe via BACKUP_HOOK"
	"$BACKUP_HOOK" "$file"
fi

echo "==> Sauvegarde terminée : $file"
