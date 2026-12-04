#!/usr/bin/env bash
# Runs ON the server (deploy/deploy-server.sh sends it): installs or updates the accounts server and the voice checker.
# Safe to run again: the database and the session secret are made once and kept.
set -euo pipefail
cd /tmp  # sudo -u postgres cannot read root's home
ROOT=/opt/janatajweed
PORT="${API_PORT:-8787}"

id janatajweed >/dev/null 2>&1 || useradd --system --home-dir "$ROOT" --shell /sbin/nologin janatajweed
mkdir -p "$ROOT/server" "$ROOT/voice"

# Database: its own user and database, next to anything else on this Postgres. The service logs in through the local
# socket as the system user of the same name (peer), so there is no database password to keep.
if ! sudo -u postgres psql -Atc "select 1 from pg_roles where rolname='janatajweed'" | grep -q 1; then
  sudo -u postgres psql -qc "create role janatajweed login"
  sudo -u postgres psql -qc "create database janatajweed owner janatajweed"
fi
if [ ! -f "$ROOT/server/.env" ]; then
  umask 077
  cat > "$ROOT/server/.env" <<ENV
NODE_ENV=production
DATABASE_URL=postgres://janatajweed@/janatajweed?host=/tmp
SESSION_SECRET=$(openssl rand -hex 32)
HOST=127.0.0.1
PORT=$PORT
SPEECH_URL=http://127.0.0.1:8790
ENV
  umask 022
fi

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
# Live recitation: the Quran speech model (about 300 MB), fetched once, before the service starts.
.venv/bin/python -c 'import transformers' 2>/dev/null || .venv/bin/pip install -q transformers==4.46.3
HF_HOME="$ROOT/voice/hf" .venv/bin/python -c 'from transformers import WhisperForConditionalGeneration, WhisperProcessor as P; n = "tarteel-ai/whisper-base-ar-quran"; P.from_pretrained(n); WhisperForConditionalGeneration.from_pretrained(n)'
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
