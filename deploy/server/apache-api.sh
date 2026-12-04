#!/usr/bin/env bash
# Runs ON the server, once: sends https://quranvideomaker.com/janatajweed/api/ to the Jana Tajweed accounts server.
# Backs up site-quran.conf, adds the lines above "ProxyPass /janatajweed !", and reloads Apache gracefully only if
# the config test passes; otherwise it puts the backup back. From the Mac:
#   ssh -i ~/.ssh/id_ed25519_20260602-192929 -o AddressFamily=inet root@vmi3342910.contaboserver.net 'bash -s' < deploy/server/apache-api.sh
set -euo pipefail
F=/etc/httpd/conf.d/site-quran.conf
BAK=/root/site-quran.conf.bak-before-janatajweed-api
if grep -q "janatajweed/api" "$F"; then echo "Already there."; exit 0; fi
cp -a "$F" "$BAK"
python3 - "$F" <<'PY'
import sys
p = sys.argv[1]
s = open(p).read()
anchor = "    ProxyPass /janatajweed !\n"
assert anchor in s, "ProxyPass /janatajweed ! not found"
add = """    # Jana Tajweed accounts server and voice checker (jana-tajweed repo deploy/apache-janatajweed.conf).
    <Location /janatajweed/api/>
        RequestHeader set X-Forwarded-Proto "https"
    </Location>
    ProxyPass /janatajweed/api/ http://127.0.0.1:8787/api/ timeout=60
    ProxyPassReverse /janatajweed/api/ http://127.0.0.1:8787/api/
"""
open(p, "w").write(s.replace(anchor, add + anchor, 1))
PY
if apachectl configtest; then
  systemctl reload httpd
  echo "Added and reloaded. Backup: $BAK"
else
  cp -a "$BAK" "$F"
  echo "Config test failed: the backup is back in place, nothing reloaded." >&2
  exit 1
fi
sleep 2
curl -s -o /dev/null -w "quranvideomaker.com: %{http_code}\n" https://quranvideomaker.com/
curl -s https://quranvideomaker.com/janatajweed/api/voice; echo
