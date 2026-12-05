#!/usr/bin/env bash
# Prüft die Modulgrenzen mit dependency-cruiser (.dependency-cruiser.cjs).
# Bricht zusätzlich ab, wenn eine TypeScript-Datei unter src nicht erfasst wurde: Ohne passenden
# TypeScript-Parser findet dependency-cruiser keine Module und meldet sonst trotzdem Erfolg.
set -euo pipefail

ergebnis=$(mktemp)
trap 'rm -f "$ergebnis"' EXIT

depcruise src --config .dependency-cruiser.cjs --output-type json --output-to "$ergebnis"

node --input-type=module - "$ergebnis" <<'JS'
import { readdirSync, readFileSync } from "node:fs";

const erfasst = new Set(JSON.parse(readFileSync(process.argv[2], "utf8")).modules.map((m) => m.source));
const fehlend = readdirSync("src", { recursive: true })
  .filter((datei) => /\.tsx?$/.test(datei))
  .map((datei) => `src/${datei}`)
  .filter((datei) => !erfasst.has(datei));

if (fehlend.length > 0) {
  console.error(`dependency-cruiser hat ${fehlend.length} Dateien nicht erfasst, z. B. ${fehlend.slice(0, 3).join(", ")}.`);
  console.error("Meist fehlt ein unterstützter TypeScript-Parser (Hinweis in der Ausgabe oben).");
  process.exit(1);
}
JS

depcruise-fmt --output-type err --exit-code "$ergebnis"
