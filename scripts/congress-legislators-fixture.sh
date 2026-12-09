#!/usr/bin/env bash
# Baut die Testdaten für den Profil-Replay: alle Quellstände von congress-legislators (CC0) seit
# 2025-01-01 auf `main` (--first-parent), je Quellstand ein Commit mit Originaldatum und nur den
# gelesenen Dateien, davor der letzte Stand von 2024 (Bezug der Aufbauphase des 119. Kongresses).
# Ergebnis ist ein Git-Bundle; die Commit-Nachricht nennt den Original-Commit.
# Aufruf: scripts/congress-legislators-fixture.sh [<Commit von main, Standard: aktueller Stand>]
set -euo pipefail
out="$(cd "$(dirname "$0")/.." && pwd)/src/jobs/profiles/testdata/congress-legislators.bundle"
files=(legislators-current.yaml legislators-historical.yaml committee-membership-current.yaml committees-current.yaml)
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

git clone --quiet --filter=blob:none --no-checkout https://github.com/unitedstates/congress-legislators.git "$work/src"
end="${1:-$(git -C "$work/src" rev-parse origin/main)}"
git init --quiet --initial-branch=main "$work/fixture"
{
  git -C "$work/src" log -1 --first-parent --format='%H %cI %aI' --until=2024-12-31T23:59:59Z "$end" -- "${files[@]}"
  git -C "$work/src" log --first-parent --reverse --format='%H %cI %aI' --since-as-filter=2025-01-01 "$end" -- "${files[@]}"
} |
  while read -r sha committed authored; do
    for f in "${files[@]}"; do
      git -C "$work/src" show "$sha:$f" >"$work/fixture/$f" 2>/dev/null || rm -f "$work/fixture/$f"
    done
    git -C "$work/fixture" add -A
    GIT_AUTHOR_DATE="$authored" GIT_COMMITTER_DATE="$committed" \
      git -C "$work/fixture" -c user.name=congress-legislators -c user.email=fixture@example.invalid \
      commit --quiet --allow-empty -m "upstream $sha"
  done
git -C "$work/fixture" bundle create "$out" main
echo "$(git -C "$work/fixture" rev-list --count main) Quellstände bis $end → $out"
