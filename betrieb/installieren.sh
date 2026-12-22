#!/usr/bin/env bash
# Macht einen Host betriebsbereit (README, Betrieb): Einstellungen, Prüfung der Geheimnisse,
# Verzeichnisse, Units mit Linger, Dashboard per Compose und `tailscale serve`. Ein zweiter Lauf
# ändert nichts. Den Timer aktiviert erst `installieren.sh --timer`.
# Die Klone legt der erste Joblauf selbst an (Decision.md, #35).
set -euo pipefail

timer=false
case "${1:-}" in
  "") ;;
  --timer) timer=true ;;
  *)
    echo "Aufruf: $0 [--timer]" >&2
    exit 2
    ;;
esac

src=$(cd "$(dirname "$0")" && pwd)
config_dir=${CT_CONFIG:-$HOME/.config/congresstracker}
unit_dir=${CT_SYSTEMD_DIR:-$HOME/.config/systemd/user}
unit=congresstracker-joblauf
# Fingerabdruck des ed25519-Host-Schlüssels von github.com laut GitHub-Doku.
github_fingerprint="SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU"
changed=false

fail() {
  echo "Fehler: $*" >&2
  exit 1
}
note() {
  echo "$*"
  changed=true
}
# Legt eine Datei nur an oder ersetzt sie, wenn sich ihr Inhalt oder ihre Rechte ändern.
place() {
  local from=$1 to=$2 mode=$3
  if [ -f "$to" ] && cmp --silent "$from" "$to" && [ "$(stat -c %a "$to")" = "$mode" ]; then return 1; fi
  install -D --mode="$mode" "$from" "$to"
  note "geschrieben: $to"
}

for cmd in docker git jq loginctl ssh-keygen ssh-keyscan systemctl tailscale; do
  command -v "$cmd" >/dev/null || fail "$cmd fehlt"
done
docker compose version >/dev/null 2>&1 || fail "docker compose fehlt"
# Das Image läuft als node (UID 1000) und schreibt in die eingebundenen Verzeichnisse.
[ "$(id -u)" = 1000 ] || fail "der Betrieb braucht einen Nutzer mit UID 1000 (wie node im Image)"

# Einstellungen: beim ersten Lauf aus der Umgebung oder den Standardwerten, danach nur von Hand.
settings=$config_dir/einstellungen
if [ ! -d "$config_dir" ]; then
  mkdir --parents "$config_dir"
  chmod 700 "$config_dir"
  note "angelegt: $config_dir"
fi
if [ ! -f "$settings" ]; then
  cat >"$settings" <<EOF
# Einstellungen des Congresstracker-Betriebs (README, Betrieb). Keine Geheimnisse hier.
CT_ROOT=${CT_ROOT:-$HOME/congresstracker_v2}
CT_IMAGE=${CT_IMAGE:-ghcr.io/bene77-w/congresstracker_v2}
# main folgt jedem Merge; ein Commit-SHA setzt das Image fest (Rückkehr zu einem älteren Stand).
CT_TAG=${CT_TAG:-main}
CT_PORT=${CT_PORT:-8080}
CT_USER_ID=${CT_USER_ID:-nutzer}
# Git-Remote des privaten Daten-Repos, z. B. git@github.com:<konto>/<repo>.git
CT_DATA_REPO_REMOTE=${CT_DATA_REPO_REMOTE:-}
# Quelle je Teil (README, Betrieb). Ohne Wert gilt fmp für Trades, Kurse und Sektor und
# congress-legislators für Kongress.
CT_QUELLE_TRADES=${CT_QUELLE_TRADES:-}
CT_QUELLE_KURSE=${CT_QUELLE_KURSE:-}
CT_QUELLE_SEKTOR=${CT_QUELLE_SEKTOR:-}
CT_QUELLE_KONGRESS=${CT_QUELLE_KONGRESS:-}
EOF
  note "angelegt: $settings"
fi
# shellcheck source=/dev/null
. "$settings"
[ -n "${CT_DATA_REPO_REMOTE:-}" ] || fail "CT_DATA_REPO_REMOTE in $settings eintragen"

# Geheimnisse: nur prüfen, nie anzeigen oder anlegen. Den FMP-Key braucht nur, wer einen Teil von FMP
# bezieht (ohne Einstellung Trades, Kurse und Sektor).
secrets=(deploy-key)
for source in "${CT_QUELLE_TRADES:-fmp}" "${CT_QUELLE_KURSE:-fmp}" "${CT_QUELLE_SEKTOR:-fmp}" \
  "${CT_QUELLE_KONGRESS:-congress-legislators}"; do
  if [ "$source" = fmp ]; then
    secrets=(fmp-key deploy-key)
    break
  fi
done
problems=()
for secret in "${secrets[@]}"; do
  file=$config_dir/$secret
  if [ ! -s "$file" ]; then
    problems+=("$file fehlt oder ist leer")
  elif [ "$(stat -c %a "$file")" != 600 ]; then
    problems+=("$file braucht Rechte 600 (chmod 600 $file)")
  fi
done
[ ${#problems[@]} -eq 0 ] || fail "$(printf '\n  %s' "${problems[@]}")"

# Host-Schlüssel von GitHub für den Push im Container, geprüft gegen den veröffentlichten Fingerabdruck.
known_hosts=$config_dir/known_hosts
if [ ! -s "$known_hosts" ]; then
  scan=$(mktemp)
  ssh-keyscan -t ed25519 github.com >"$scan" 2>/dev/null || true
  ssh-keygen -l -f "$scan" 2>/dev/null | grep --fixed-strings "$github_fingerprint" >/dev/null ||
    fail "Host-Schlüssel von github.com passt nicht zum veröffentlichten Fingerabdruck"
  install --mode=644 "$scan" "$known_hosts"
  rm -f "$scan"
  note "geschrieben: $known_hosts"
fi
GIT_SSH_COMMAND="ssh -i '$config_dir/deploy-key' -o IdentitiesOnly=yes -o UserKnownHostsFile='$known_hosts'" \
  git ls-remote --heads "$CT_DATA_REPO_REMOTE" >/dev/null ||
  fail "Daten-Repo mit dem Deploy-Key nicht erreichbar: $CT_DATA_REPO_REMOTE"

for dir in daten-repo congress-legislators lesekopie job-status nutzerdaten betrieb; do
  if [ ! -d "$CT_ROOT/$dir" ]; then
    mkdir --parents "$CT_ROOT/$dir"
    note "angelegt: $CT_ROOT/$dir"
  fi
done
place "$src/joblauf.sh" "$CT_ROOT/betrieb/joblauf.sh" 755 || true
place "$src/compose.yaml" "$CT_ROOT/betrieb/compose.yaml" 644 || true

if [ "$(loginctl show-user "$USER" --property=Linger --value)" != yes ]; then
  loginctl enable-linger "$USER"
  note "Linger aktiviert"
fi
rendered=$(mktemp)
units_changed=false
sed "s|@BETRIEB@|$CT_ROOT/betrieb|g" "$src/$unit.service" >"$rendered"
place "$rendered" "$unit_dir/$unit.service" 644 && units_changed=true
place "$src/$unit.timer" "$unit_dir/$unit.timer" 644 && units_changed=true
rm -f "$rendered"
if $units_changed; then systemctl --user daemon-reload; fi
if $timer && ! systemctl --user is-enabled --quiet "$unit.timer"; then
  systemctl --user enable --now "$unit.timer"
  note "Timer aktiviert"
fi

# Dashboard nur beim ersten Mal starten; danach bringt es der Joblauf nach einem erfolgreichen Job
# auf ein neues Image, damit die Reihenfolge Job vor Dashboard immer gilt.
compose=(docker compose --env-file "$settings" --file "$CT_ROOT/betrieb/compose.yaml")
if [ -z "$("${compose[@]}" ps --all --quiet dashboard)" ]; then
  "${compose[@]}" up --detach
  note "Dashboard gestartet"
fi

target="http://127.0.0.1:$CT_PORT"
serve=$(tailscale serve status --json)
if ! jq --exit-status --arg t "$target" '[.. | .Proxy? // empty] | index($t)' <<<"$serve" >/dev/null; then
  tailscale serve --bg "$target"
  note "tailscale serve: HTTPS im Tailnet auf $target"
fi
if jq --exit-status '[.AllowFunnel // {} | .[]] | any' <<<"$serve" >/dev/null; then
  echo "Warnung: Funnel ist aktiv, das Dashboard wäre öffentlich. Abschalten: tailscale funnel reset" >&2
fi
# Die Richtlinie selbst ist ohne API-Zugang nicht lesbar; sichtbare Geräte anderer Nutzer zeigen, dass
# sie den Zugriff nicht auf die eigenen Geräte beschränkt.
others=$(tailscale status --json | jq '.Self.UserID as $me | [.Peer // {} | .[] | select(.UserID != $me)] | length')
if [ "$others" -gt 0 ]; then
  echo "Warnung: $others Geräte anderer Nutzer oder mit Tags sehen diesen Host; Tailnet-Richtlinie prüfen" >&2
fi

if $changed; then echo "Fertig."; else echo "Keine Änderung."; fi
systemctl --user is-enabled --quiet "$unit.timer" || echo "Timer noch nicht aktiviert; nach der Probe: $0 --timer"
