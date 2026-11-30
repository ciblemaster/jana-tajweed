#!/usr/bin/env bash
# Puts the accounts server (server/) and the voice checker (scripts/tajweed) on the quranvideomaker.com server, in
# /opt/janatajweed, as two systemd services. Apache sends https://quranvideomaker.com/janatajweed/api/ to it
# (deploy/apache-janatajweed.conf). Secrets are made on the server and stay there.
set -euo pipefail
HOST="${DEPLOY_HOST:-root@vmi3342910.contaboserver.net}"
SSH_KEY="${DEPLOY_SSH_KEY:-$HOME/.ssh/id_ed25519_20260602-192929}"
# One connection for the whole deploy: the server's SSH can stall when many logins come at once.
SSH_OPTS=(-i "$SSH_KEY" -o StrictHostKeyChecking=accept-new -o AddressFamily=inet -o ConnectTimeout=30
  -o ControlMaster=auto -o "ControlPath=/tmp/jana-deploy-%C" -o ControlPersist=10m)
ROOT=/opt/janatajweed

cd "$(dirname "$0")/.."
if [ -n "$(git status --porcelain -- server scripts/tajweed deploy)" ]; then
  echo "Commit the server's changes first, so the live server matches a commit." >&2
  exit 1
fi
COMMIT="$(git rev-parse HEAD)"
read -r -p "Deploy the accounts server and voice checker ${COMMIT:0:8} to $HOST:$ROOT? Type yes: " answer
[ "$answer" = yes ] || { echo "Stopped."; exit 1; }

echo "==> Uploading"
ssh "${SSH_OPTS[@]}" "$HOST" "mkdir -p $ROOT/server $ROOT/voice $ROOT/deploy"
rsync -az --delete -e "ssh ${SSH_OPTS[*]}" --exclude node_modules --exclude .env --exclude test server/ "$HOST:$ROOT/server/"
rsync -az -e "ssh ${SSH_OPTS[*]}" scripts/tajweed/serve.py scripts/tajweed/sounds.py "$HOST:$ROOT/voice/"
rsync -az -e "ssh ${SSH_OPTS[*]}" deploy/server/ "$HOST:$ROOT/deploy/"
ssh "${SSH_OPTS[@]}" "$HOST" "echo '$COMMIT $(date -u +%Y-%m-%dT%H:%M:%SZ)' > $ROOT/deployed-commit.txt"

echo "==> Installing and restarting"
ssh "${SSH_OPTS[@]}" "$HOST" "bash $ROOT/deploy/setup.sh"

echo "==> Checking"
curl -fsS https://quranvideomaker.com/janatajweed/api/voice && echo
