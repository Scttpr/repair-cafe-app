#!/usr/bin/env bash
# Déploiement sur un VPS depuis le poste de l'administrateur, sans build
# sur le VPS (un petit VPS — 1 vCPU, 2 Go — ne tient pas le build Vite) et
# sans passer par GitHub : le code vient du dépôt local.
#
#   1. extrait le code de la référence git demandée (tag conseillé)
#   2. construit les images de production en local
#   3. vérifie la configuration du VPS (.env déjà en place)
#   4. envoie images et code par SSH (le .env du VPS est conservé, l'ancien
#      code reste dans <REMOTE_DIR>.prev)
#   5. lance scripts/deploy.sh sur le VPS (sauvegarde -> migrations -> up)
#
# Tant que SMTP_HOST, DOMAIN (domaine public), APP_URL (https://) et
# ADMIN_EMAIL ne sont pas renseignés dans le .env du VPS, le déploiement
# s'arrête après les migrations : base prête, app et Caddy non démarrés.
# Une fois tout renseigné : démarrage, seed (non destructif) et démarrage au
# boot (repair-cafe.service).
#
# Usage : ./scripts/deploy-remote.sh <utilisateur@hôte> <ref git>
#   ex. SSH_KEY=~/.ssh/vps-repair ./scripts/deploy-remote.sh debian@203.0.113.10 prod-2026-12-22
#
# Variables :
#   SSH_KEY     clé SSH (sinon ~/.ssh/config / agent)
#   REMOTE_DIR  dossier de l'app sur le VPS (défaut /opt/repair-cafe/repair-cafe-app)
#   IMAGE_NAME  nom des images (défaut repair-cafe-prod) — doit être celui du
#               .env du VPS

set -euo pipefail

if [ $# -ne 2 ]; then
	echo "Usage : $0 <utilisateur@hôte> <ref git>" >&2
	exit 1
fi
target="$1"
ref="$2"
REMOTE_DIR="${REMOTE_DIR:-/opt/repair-cafe/repair-cafe-app}"
IMAGE_NAME="${IMAGE_NAME:-repair-cafe-prod}"

cd "$(dirname "$0")/.."

sha=$(git rev-parse --verify "$ref^{commit}")
work=$(mktemp -d)
sock="$work/ssh.sock"
# Une seule connexion SSH réutilisée : le pare-feu du VPS (ufw limit)
# bloque les rafales de connexions.
ssh_opts=(-o ControlMaster=auto -o "ControlPath=$sock" -o ControlPersist=10m)
if [ -n "${SSH_KEY:-}" ]; then
	ssh_opts+=(-i "$SSH_KEY")
fi
remote() { ssh "${ssh_opts[@]}" "$target" "$@"; }
cleanup() {
	ssh "${ssh_opts[@]}" -O exit "$target" 2>/dev/null || true
	rm -rf "$work"
}
trap cleanup EXIT

echo "==> 1/5 Code de $ref (${sha:0:12})"
mkdir "$work/tree"
git archive "$sha" | tar -x -C "$work/tree"
printf '%s %s\n' "$ref" "$sha" > "$work/tree/REVISION"

echo "==> 2/5 Construction des images en local"
# Nom complet docker.io/library/... : identique pour Docker, et évite le
# préfixe localhost/ que Podman ajoute aux noms courts.
docker build -q --target production -t "docker.io/library/$IMAGE_NAME:local" "$work/tree" >/dev/null
docker build -q --target full -t "docker.io/library/$IMAGE_NAME:full" "$work/tree" >/dev/null
echo "    $IMAGE_NAME:local et $IMAGE_NAME:full construites"

echo "==> 3/5 Configuration du VPS"
if ! remote "sudo test -f '$REMOTE_DIR/.env'"; then
	echo "ERREUR : $REMOTE_DIR/.env absent sur le VPS (voir README, Déploiement VPS)" >&2
	exit 1
fi
# Lit une variable du .env distant (valeurs non secrètes uniquement).
remote_env() { remote "sudo sed -n 's/^$1=//p' '$REMOTE_DIR/.env' | tail -1"; }
remote_image=$(remote_env IMAGE_NAME)
if [ "$remote_image" != "$IMAGE_NAME" ]; then
	echo "ERREUR : IMAGE_NAME du VPS ($remote_image) différent de $IMAGE_NAME" >&2
	exit 1
fi
start=1
missing=()
[ -n "$(remote_env SMTP_HOST)" ] || missing+=(SMTP_HOST)
domain=$(remote_env DOMAIN)
case "$domain" in '' | *localhost*) missing+=(DOMAIN) ;; esac
case "$(remote_env APP_URL)" in https://*) ;; *) missing+=("APP_URL (https://)") ;; esac
[ -n "$(remote_env ADMIN_EMAIL)" ] || missing+=(ADMIN_EMAIL)
if [ ${#missing[@]} -gt 0 ]; then
	start=0
	echo "    à renseigner avant la mise en service : ${missing[*]}"
	echo "    -> déploiement jusqu'aux migrations, app non démarrée"
fi

echo "==> 4/5 Envoi des images et du code"
for tag in local full; do
	docker save "docker.io/library/$IMAGE_NAME:$tag" | gzip -1 | remote "gunzip | sudo docker load -q" >/dev/null
done
echo "    images chargées"
# Le script distant passe en argument : l'entrée standard porte l'archive.
swap_script="set -euo pipefail
dir='$REMOTE_DIR'
rm -rf \"\$dir.new\"
mkdir -p \"\$dir.new\"
tar -xzf - --no-same-owner -C \"\$dir.new\"
cp -p \"\$dir/.env\" \"\$dir.new/.env\"
rm -rf \"\$dir.prev\"
mv \"\$dir\" \"\$dir.prev\"
mv \"\$dir.new\" \"\$dir\""
tar -C "$work/tree" -czf - . | remote "sudo bash -c $(printf '%q' "$swap_script")"
echo "    code en place ($REMOTE_DIR, ancien code dans $REMOTE_DIR.prev)"

echo "==> 5/5 Déploiement sur le VPS"
remote "cd '$REMOTE_DIR' && sudo SKIP_BUILD=1 DEPLOY_START=$start ./scripts/deploy.sh"
if [ "$start" = "1" ]; then
	remote "cd '$REMOTE_DIR' && sudo docker compose run --rm migrate npm run db:seed && sudo systemctl enable -q repair-cafe.service"
	echo "==> En service : $(remote_env APP_URL)"
else
	echo "==> Base prête. Compléter le .env du VPS puis relancer ce script."
fi
