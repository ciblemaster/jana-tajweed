#!/usr/bin/env bash
# Runs ON the server (deploy/deploy-server.sh sends it): installs or updates the accounts server and the voice checker.
# Safe to run again: the database, its password and the session secret are made once and kept.
set -euo pipefail
ROOT=/opt/janatajweed
PORT="${API_PORT:-8787}"

id janatajweed >/dev/null 2>&1 || useradd --system --home-dir "$ROOT" --shell /sbin/nologin janatajweed
mkdir -p "$ROOT/server" "$ROOT/voice"

# Database: its own user and database, next to anything else on this Postgres.
if ! sudo -u postgres psql -Atc "select 1 from pg_roles where rolname='janatajweed'" | grep -q 1; then
  DBPASS="$(openssl rand -hex 24)"
  sudo -u postgres psql -qc "create role janatajweed login password '$DBPASS'"
  sudo -u postgres psql -qc "create database janatajweed owner janatajweed"
  umask 077
  cat > "$ROOT/server/.env" <<ENV
NODE_ENV=production
DATABASE_URL=postgres://janatajweed:$DBPASS@127.0.0.1:5432/janatajweed
SESSION_SECRET=$(openssl rand -hex 32)
HOST=127.0.0.1
PORT=$PORT
SPEECH_URL=http://127.0.0.1:8790
ENV
fi
[ -f "$ROOT/server/.env" ] || { echo "The database exists but $ROOT/server/.env is missing: restore it first." >&2; exit 1; }

# Accounts server.
cd "$ROOT/server"
npm ci --omit=dev --no-audit --no-fund --loglevel=error

# Voice checker: CPU torch, and an ffmpeg of its own (none from the system packages).
cd "$ROOT/voice"
if [ ! -x .venv/bin/python ]; then
  python3 -m venv .venv
  .venv/bin/pip install -q --upgrade pip
  .venv/bin/pip install -q --index-url https://download.pytorch.org/whl/cpu torch==2.5.1 torchaudio==2.5.1
  .venv/bin/pip install -q numpy imageio-ffmpeg
fi
ln -sf "$(.venv/bin/python -c 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())')" .venv/bin/ffmpeg
# The aligner model (1.2 GB) is fetched once, before the service starts.
TORCH_HOME="$ROOT/voice/torch" .venv/bin/python -c 'import torchaudio; torchaudio.pipelines.MMS_FA.get_model(with_star=False)'

chown -R janatajweed:janatajweed "$ROOT"
chmod 600 "$ROOT/server/.env"
cp "$ROOT/deploy/janatajweed-api.service" "$ROOT/deploy/janatajweed-voice.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q janatajweed-voice janatajweed-api
systemctl restart janatajweed-voice
for _ in $(seq 60); do curl -fs http://127.0.0.1:8790/health >/dev/null && break; sleep 2; done
systemctl restart janatajweed-api
for _ in $(seq 30); do curl -fs "http://127.0.0.1:$PORT/api/voice" && break; sleep 1; done
echo
systemctl --no-pager --lines=0 status janatajweed-api janatajweed-voice | grep -E "●|Active"
