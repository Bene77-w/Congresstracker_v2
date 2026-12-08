#!/usr/bin/env bash
# Joblauf auf dem Host, gestartet vom Timer congresstracker-joblauf (README, Betrieb):
# neuestes Image ziehen, Tages- und Wochenjob im Container ausführen, den Containerlauf in den
# Job-Status schreiben und erst nach einem erfolgreichen Lauf das Dashboard auf das Image bringen.
# Es gibt keinen automatischen Rückfall: Scheitert der Job, bleibt das Dashboard beim bisherigen Image.
set -uo pipefail

config_dir=${CT_CONFIG:-$HOME/.config/congresstracker}
set -a
# shellcheck source=/dev/null
. "$config_dir/einstellungen"
set +a
ref="$CT_IMAGE:$CT_TAG"
now() { date -u +%Y-%m-%dT%H:%M:%S.%3NZ; }

beginn=$(now)
# Ohne Netz läuft der Job mit dem lokalen Image weiter; fehlt auch das, scheitert `docker run`.
docker pull --quiet "$ref" >/dev/null || echo "Ziehen von $ref gescheitert, nutze das lokale Image" >&2
labels=$(docker image inspect --format \
  '{{index .Config.Labels "org.opencontainers.image.version"}} {{index .Config.Labels "org.opencontainers.image.revision"}}' \
  "$ref" 2>/dev/null) || labels=""
read -r tag sha <<<"$labels"

data=(daten-repo congress-legislators lesekopie job-status nutzerdaten)
mounts=()
for dir in "${data[@]}"; do mounts+=(--volume "$CT_ROOT/$dir:/data/$dir"); done
# Den FMP-Key braucht der Job nur, wenn ein Teil FMP nutzt; ohne Datei bekommt er keinen.
if [ -s "$config_dir/fmp-key" ]; then
  mounts+=(--volume "$config_dir/fmp-key:/run/secrets/fmp-key:ro" --env CT_FMP_KEY_FILE=/run/secrets/fmp-key)
fi
docker run --rm --name congresstracker-joblauf \
  "${mounts[@]}" \
  --volume "$config_dir/deploy-key:/run/secrets/deploy-key:ro" \
  --volume "$config_dir/known_hosts:/etc/ssh/ssh_known_hosts:ro" \
  --env CT_USER_ID --env CT_DATA_REPO_REMOTE --env CT_DEPLOY_KEY_FILE=/run/secrets/deploy-key \
  --env CT_QUELLE_TRADES --env CT_QUELLE_KURSE --env CT_QUELLE_SEKTOR --env CT_QUELLE_KONGRESS \
  "$ref" node src/jobs/main.ts
code=$?

printf '{"typ":"container","beginn":"%s","ende":"%s","image":{"tag":"%s","sha":"%s"},"exitCode":%d}\n' \
  "$beginn" "$(now)" "${tag:-unbekannt}" "${sha:-unbekannt}" "$code" >>"$CT_ROOT/job-status/laeufe.jsonl"

if [ "$code" -eq 0 ]; then
  # Erst jetzt passt die Lesekopie zum Image; `up` erzeugt das Dashboard nur bei geändertem Image neu.
  docker compose --env-file "$config_dir/einstellungen" --file "$(dirname "$0")/compose.yaml" up --detach || exit
fi
exit "$code"
