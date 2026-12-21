#!/usr/bin/env bash
# Raccourcis pour le développement local et les tests.
#
# La stack de dev utilise docker-compose.yml + docker-compose.dev.yml :
# app avec hot reload sur :5173, PostgreSQL sur :5432 et Mailpit sur :8025.

set -euo pipefail

cd "$(dirname "$0")/.."

COMPOSE=(docker compose --profile dev -f docker-compose.yml -f docker-compose.dev.yml)
test_db_name=""

usage() {
	cat <<'EOF'
Usage : ./scripts/dev.sh <commande>

Commandes :
  up          Démarre la stack de dev en arrière-plan, puis lance le seed
  dev         Démarre la stack de dev au premier plan (hot reload)
  down        Arrête la stack de dev sans supprimer les volumes
  logs        Suit les logs de l'app, ou des services indiqués (ex. logs db)
  seed        Initialise les paramètres et le compte admin (non destructif)
  test        Lance check + Vitest dans Docker sur une base jetable temporaire
  install-e2e Installe Chromium pour Playwright sur l'hôte
  test-e2e    Lance Playwright contre la stack de dev déjà démarrée
  help        Affiche cette aide

URLs :
  App     http://localhost:5173
  Mailpit http://localhost:8025

Prérequis : Docker + Compose et un .env configuré (cp .env.example .env).
Les commandes e2e demandent Node.js 22 + npm sur l'hôte.
La base temporaire de `test` est supprimée à la fin, même en cas d'échec.
EOF
}

require_docker() {
	if ! command -v docker >/dev/null 2>&1; then
		echo "ERREUR : Docker est requis pour cette commande." >&2
		exit 1
	fi
}

require_npm() {
	if ! command -v npm >/dev/null 2>&1; then
		echo "ERREUR : Node.js 22 et npm sont requis sur l'hôte pour cette commande." >&2
		echo "Sous NixOS, utiliser par exemple : nix-shell -p nodejs_22 --run './scripts/dev.sh test-e2e'" >&2
		exit 1
	fi
}

# Charge le .env pour les commandes Playwright sans exécuter son contenu.
# Une variable déjà présente dans l'environnement garde la priorité.
load_env() {
	if [ ! -f .env ]; then
		return
	fi

	local line key value
	while IFS= read -r line || [ -n "$line" ]; do
		line="${line%$'\r'}"
		case "$line" in
			''|'#'*) continue ;;
			*=*) ;;
			*) continue ;;
		esac
		key="${line%%=*}"
		value="${line#*=}"
		case "$key" in
			''|[0-9]*|*[!A-Za-z0-9_]*) continue ;;
		esac
		if [ -z "${!key+x}" ]; then
			value="${value%\"}"; value="${value#\"}"
			value="${value%\'}"; value="${value#\'}"
			export "$key=$value"
		fi
	done < .env
}

seed() {
	require_docker
	"${COMPOSE[@]}" run --rm migrate npm run db:seed
}

up() {
	require_docker
	"${COMPOSE[@]}" up -d --build
	seed
	cat <<'EOF'
==> Stack de dev prête :
    App     http://localhost:5173
    Mailpit http://localhost:8025
EOF
}

dev() {
	require_docker
	"${COMPOSE[@]}" up --build
}

down() {
	require_docker
	"${COMPOSE[@]}" down
}

logs() {
	require_docker
	if [ "$#" -eq 0 ]; then
		set -- app
	fi
	"${COMPOSE[@]}" logs -f "$@"
}

cleanup_test_db() {
	if [ -z "$test_db_name" ]; then
		return
	fi
	printf '==> Suppression de la base jetable %s\n' "$test_db_name"
	if ! "${COMPOSE[@]}" exec -T db dropdb -U postgres --if-exists --force "$test_db_name" >/dev/null; then
		printf 'ATTENTION : impossible de supprimer la base %s\n' "$test_db_name" >&2
	fi
	test_db_name=""
}

run_in_test_db() {
	local test_url="$1"
	shift
	"${COMPOSE[@]}" run --rm \
		-e DATABASE_URL="$test_url" \
		-e TEST_DATABASE_URL="$test_url" \
		migrate "$@"
}

run_tests() {
	require_docker
	local db_url test_url

	printf "==> Construction de l'image de test\n"
	"${COMPOSE[@]}" build migrate
	"${COMPOSE[@]}" up -d db

	# Récupère l'URL depuis Compose pour respecter le mot de passe du .env,
	# sans l'afficher ni le recopier dans le script.
	db_url=$("${COMPOSE[@]}" run --rm migrate printenv DATABASE_URL)
	case "$db_url" in
		*/repaircafe) ;;
		*)
			echo "ERREUR : DATABASE_URL doit cibler la base repaircafe du service db." >&2
			return 1
			;;
	esac

	test_db_name="repaircafe_test_$(date +%s)_$$"
	test_url="${db_url%/repaircafe}/$test_db_name"
	printf '==> Création de la base jetable %s\n' "$test_db_name"
	"${COMPOSE[@]}" exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
		-c "CREATE DATABASE $test_db_name"
	trap cleanup_test_db EXIT

	printf '==> Migrations de la base de test\n'
	run_in_test_db "$test_url" npm run db:migrate
	printf '==> Vérifications statiques\n'
	run_in_test_db "$test_url" npm run check
	printf '==> Tests Vitest\n'
	run_in_test_db "$test_url" npm run test
}

run_e2e() {
	require_npm
	load_env
	npm run test:e2e
}

install_e2e() {
	require_npm
	npx playwright install chromium
}

case "${1:-help}" in
	up|start)
		up
		;;
	dev)
		dev
		;;
	down|stop)
		down
		;;
	logs)
		shift
		logs "$@"
		;;
	seed)
		seed
		;;
	test)
		run_tests
		;;
	install-e2e)
		install_e2e
		;;
	test-e2e)
		run_e2e
		;;
	help|-h|--help)
		usage
		;;
	*)
		printf 'Commande inconnue : %s\n\n' "$1" >&2
		usage >&2
		exit 1
		;;
esac
