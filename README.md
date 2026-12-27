# Congresstracker v2

Neubau des Congress Trade Trackers. Die Architektur und die Konventionen entstehen in der Planung und gelten als einziger Maßstab.

**Stand:** Release 1 ([Spec](https://github.com/Bene77-w/Congresstracker_v2/issues/20)) läuft täglich und ist fertig. Die zwei Lücken aus dem [Audit](docs/reviews/audit-release-1.md), von der Quelle geänderte PTR-Meldungen (#76) und Jobläufe ohne Netz (#77), sind behoben.

**Entschieden (2026-11-28, bestätigt 2026-12-22):** Release 1 ist ein Werkzeug nur für den Nutzer selbst, nur im Tailnet erreichbar, ab dem 119. Kongress. Aktiver Anbieter für Trades, Kurse und Sektor/Industry ist FMP (Financial Modeling Prep), Tarif Starter. Er bleibt austauschbar, ebenso die Quelle der Politikerprofile, weil ein Ersatz geplant ist (siehe Austauschbare Quellen). Die Planung läuft auf der Karte [Congresstracker v2: Release 1 planen](https://github.com/Bene77-w/Congresstracker_v2/issues/1).

## Entwicklung

Voraussetzungen: Node 26, `pnpm` 11, [gitleaks](https://github.com/gitleaks/gitleaks) im `PATH` (Pre-commit-Hook und `pnpm check`), `shellcheck` und `jq` (`pnpm check` prüft die Skripte unter `betrieb/`).

```sh
pnpm install                 # setzt auch den Pre-commit-Hook (.githooks/)
pnpm check                   # Biome, tsc, Vitest, gitleaks, dependency-cruiser
pnpm e2e                     # baut die SPA und prüft sie mit Playwright
pnpm dev:web                 # Vite-Entwicklungsserver, /api geht an Port 8080
pnpm build && CT_DATA_ROOT=/tmp/ct CT_USER_ID=ich pnpm start   # Dashboard aus dist/web
```

Das Image entsteht lokal mit `docker build .`, in Betrieb kommt es über GHCR (siehe Betrieb). Der Container startet das Dashboard, der Joblauf startet mit `docker run --rm <image> node src/jobs/main.ts`. Umgebung des Jobs: `CT_USER_ID`, `CT_FMP_KEY_FILE` (nur wenn ein Teil FMP nutzt), `CT_QUELLE_TRADES`, `CT_QUELLE_KURSE`, `CT_QUELLE_SEKTOR` und `CT_QUELLE_KONGRESS` (Quelle je Teil, siehe Austauschbare Quellen), `CT_DATA_REPO_REMOTE` mit dem Git-Remote des privaten Daten-Repos und `CT_DEPLOY_KEY_FILE` mit dem Pfad zu dessen Deploy-Key, optional `CT_USER_DATA_BACKUP` als Sicherungsziel der Nutzerdaten statt `daten-repo/nutzerdaten/nutzerdaten.sqlite` und `CT_LEGISLATORS_REMOTE` statt des GitHub-Repos von congress-legislators.

## Mapping je Kongress

`pnpm zuordnung <ordner>` startet die lokale Seite, auf der je Kongress das Mapping von Ausschüssen zu Industries entsteht (<http://localhost:8090>). Der Ordner liegt im privaten Daten-Repo, je Kongress legt die Seite einen Unterordner an.

1. Drei Eingabedateien ablegen. Format und Vorlagen: [zuordnung/EINGABE.md](zuordnung/EINGABE.md).
2. Musterlösung für schwierige Ausschüsse festlegen. Die Antworten der Modelle bleiben bis dahin verborgen.
3. Modelle vergleichen und eines wählen. Claude läuft über Claude Code, GPT über Codex, andere über OpenCode, Jev über OpenRouter (Schlüssel auf der Seite eingeben oder als `OPENROUTER_API_KEY`). Damit alle dasselbe lesen, blendet `bwrap` persönliche Regeldateien wie `~/.codex/AGENTS.md` für den Aufruf aus.
4. Alle Ausschüsse zuordnen lassen. Ein angehaltener Lauf holt beim nächsten Start nur den Rest nach.
5. Zuordnungen ansehen, ändern und freigeben. Das Ergebnis steht in `mapping.json`.

## Betrieb

Release 1 läuft auf `nuk` (früher `agentbox`) und ist nur im Tailnet erreichbar. Alle Dateien dafür liegen unter `betrieb/`.

- **Image:** Jeder Merge auf `main` baut in GitHub Actions ein Image für Dashboard und Jobs und legt es in GHCR ab (`ghcr.io/bene77-w/congresstracker_v2`), getaggt mit `main` und dem Commit-SHA. Die Statusleiste des Dashboards zeigt den laufenden Tag.
- **Joblauf:** Der Timer `congresstracker-joblauf.timer` (systemd-User-Unit mit Linger) startet täglich um 07:00 Europe/Berlin `joblauf.sh`; verpasste Läufe holt er nach dem Start nach. Bekommen die Trade-Abrufe beider Kammern keine Antwort, etwa ohne Netz, ruft der Lauf bei dieser Quelle auch keine Kurse und keine Klassifikation ab; der nächste holt sie nach. Der Wrapper zieht das Image, führt im Container den Tagesjob und danach den Wochenjob aus, wenn er fällig ist, und schreibt Image-Tag, Commit-SHA, Exit-Code und Zeit in den Job-Status, auch wenn der Container abbricht. Erst nach einem erfolgreichen Lauf bringt `docker compose up` das Dashboard auf das neue Image, denn dann passt die Lesekopie zu ihm. Scheitert der Lauf, bleibt das Dashboard beim bisherigen Image und „Meldungen“ zeigt „Job mit neuem Image gescheitert“ mit Tag und SHA; einen automatischen Rückfall gibt es nicht. Jede Schemaversion der Lesekopie hat einen eigenen Verweis (`aktuell-v<n>.json`, bis Version 8 `aktuell.json`), deshalb liest das bisherige Dashboard bis dahin weiter seine Lesekopie; Verweise anderer Versionen samt Lesekopie entfallen erst, wenn sie 14 Tage nicht umgeschaltet wurden (#48).
- **Quellen:** je Teil eine, über die Einstellungen wählbar (siehe Austauschbare Quellen).
- **Dashboard:** per Compose mit `restart: unless-stopped`, Port nur an `127.0.0.1`, per `tailscale serve` als HTTPS im Tailnet (ohne Funnel). Es bindet Lesekopie und Job-Status schreibgeschützt und die Nutzerdaten beschreibbar ein und bekommt keine Geheimnisse.
- **Ablage:** Einstellungen und Geheimnisse in `~/.config/congresstracker/` (`einstellungen`, `fmp-key` (nur wenn ein Teil FMP nutzt), `deploy-key` mit Rechten `600`, `known_hosts` für GitHub). Daten unter der Wurzel `CT_ROOT` (Standard `~/congresstracker_v2/`): `daten-repo/`, `congress-legislators/`, `lesekopie/`, `job-status/`, `nutzerdaten/` und `betrieb/` mit Wrapper und Compose-Datei. Die Klone legt der erste Joblauf an.

### Installation

Voraussetzungen auf dem Host: Nutzer mit UID 1000 (wie `node` im Image), Docker mit Compose-Plugin und Zugriff für den Nutzer, Tailscale mit dem Nutzer als Operator (`sudo tailscale set --operator=$USER`, sonst scheitert `tailscale serve`), `git`, `jq`, systemd. Ist das Paket in GHCR privat, vorher `docker login ghcr.io`. Auf einem Ersatzhost vor dem ersten Start `nutzerdaten/nutzerdaten.sqlite` aus dem Daten-Repo nach `nutzerdaten/` unter `CT_ROOT` kopieren; sonst legt das Dashboard eine leere Datenbank an, und der erste Joblauf sichert sie über die vorhandene Sicherung (die alte bleibt nur in der Git-Historie).

1. FMP-Key nach `~/.config/congresstracker/fmp-key` (entfällt, wenn kein Teil FMP nutzt), den privaten Deploy-Key des Daten-Repos (mit Schreibrecht) nach `~/.config/congresstracker/deploy-key`, beide mit `chmod 600`.
2. `betrieb/installieren.sh` aus einem Checkout dieses Repos ausführen. Der erste Lauf legt `~/.config/congresstracker/einstellungen` an; dort `CT_DATA_REPO_REMOTE` eintragen (beim ersten Lauf auch als Umgebungsvariable möglich, ebenso `CT_ROOT`, `CT_TAG`, `CT_PORT`, `CT_USER_ID`) und das Skript erneut ausführen. Es prüft die Geheimnisse und den Zugriff aufs Daten-Repo, holt den Host-Schlüssel von GitHub (geprüft gegen den veröffentlichten Fingerabdruck), legt Verzeichnisse an, installiert die Units, startet das Dashboard und richtet `tailscale serve` ein. Es warnt, wenn Funnel aktiv ist oder Geräte anderer Nutzer den Host sehen; dann die Tailnet-Richtlinie so fassen, dass nur die eigenen Geräte `nuk` erreichen. Ein zweiter Lauf ändert nichts.
3. Probe der Inbetriebnahme (#37), erster Lauf von Hand: `systemctl --user start congresstracker-joblauf.service`, Ausgabe mit `journalctl --user -u congresstracker-joblauf`.
4. Erst danach den Timer aktivieren: `betrieb/installieren.sh --timer`.

Nach Änderungen unter `betrieb/` das Skript erneut ausführen; es ersetzt nur geänderte Dateien.

### Rückkehr zu einem älteren Image

In `~/.config/congresstracker/einstellungen` `CT_TAG` auf den Commit-SHA des gewünschten Images setzen und `systemctl --user start congresstracker-joblauf.service` ausführen (oder den nächsten Timer-Lauf abwarten). Es gilt dieselbe Reihenfolge: Erst baut der Job mit diesem Image die Lesekopie in seinem Schema, danach wechselt das Dashboard. Zurück zum laufenden Stand mit `CT_TAG=main`. Images vor #48 (Schemaversion 8 und älter) kennen nur `aktuell.json` und löschen beim Aufräumen auch die Lesekopie des neueren Dashboards; scheitert ihr Lauf, zeigt es bis zum nächsten erfolgreichen Lauf keine Daten.

### Austauschbare Quellen

Jede Datenart (Teil) hat eine eigene Quelle hinter einem Adapter (Spec #49, ADR „Datenquellen stehen hinter Adaptern“). Welche gilt, legen Einstellungen in `~/.config/congresstracker/einstellungen` fest; `joblauf.sh` reicht sie an den Job weiter:

| Einstellung | Teil | Standard |
| --- | --- | --- |
| `CT_QUELLE_TRADES` | Trades | `fmp` |
| `CT_QUELLE_KURSE` | Kurse und Tickerwechsel | `fmp` |
| `CT_QUELLE_SEKTOR` | Sektor (Klassifikation) | `fmp` |
| `CT_QUELLE_KONGRESS` | Profile, Ausschüsse, Sitze | `congress-legislators` |

- Ohne Wert gilt der Standard. Eine unbekannte Quelle oder eine, die den Teil nicht bedient, bricht den Joblauf vor dem ersten Abruf ab; „Meldungen“ nennt Teil und Wert, die bisherige Lesekopie bleibt. Den FMP-Key braucht der Lauf nur, wenn ein Teil FMP nutzt.
- Nach einem Wechsel der Trade-Quelle zeigt die Lesekopie nur deren Trades; eine neue Quelle beginnt mit einem Erstabruf bis 2025-01-01. Die Rohdaten jeder Quelle bleiben unter `rohdaten/<quelle>/`, ein Rückwechsel baut aus ihnen wieder auf und reicht bis einen Monat vor ihren letzten vollständigen Abruf zurück. Kurse und Sektor gelten ebenso je Quelle.
- Nach einem Wechsel der Kongress-Quelle liest der Wochenjob nur deren aktuellen Stand und vergleicht ihn mit den gespeicherten Profilen; eine Meldung nennt, wie viele Personen und Sitze sich dadurch ändern, oder dass die Quelle keinen Stand liefert. Ein Wechsel der Kongress- oder Sektor-Quelle macht den Wochenjob schon beim nächsten Joblauf fällig.
- Die Statusleiste nennt die Quelle je Teil der angezeigten Lesekopie; „Letzter vollständiger Abruf“ und die 168-Stunden-Grenze beziehen sich auf deren Trade-Quelle.

### Ende des FMP-Abos

Mit dem Abo endet das Recht, die FMP-Daten zu speichern. Die Rohdaten und alles daraus Berechnete werden gelöscht, die übrigen Daten ziehen um. Ein späterer Rückwechsel zu FMP (`CT_QUELLE_* = fmp`) baut Trades, Kurse und Sektor aus den FMP-Rohdaten wieder auf; er setzt voraus, dass diese noch aufbewahrt werden dürfen. Sind sie gelöscht, beginnt FMP wie beim ersten Lauf.

1. Timer und Dashboard stoppen: `systemctl --user disable --now congresstracker-joblauf.timer`, `docker compose --env-file ~/.config/congresstracker/einstellungen --file <CT_ROOT>/betrieb/compose.yaml down`, `tailscale serve reset`.
2. Ein neues privates Repo anlegen und die übrigen Daten aus dem Daten-Repo hineinkopieren, ohne Git-Historie: `profile/` (Politikerprofile und Quellstände) und `nutzerdaten/` (Sicherung der Nutzerdaten). Nicht mitnehmen: `rohdaten/` und alles andere, was aus FMP-Antworten entstand.
3. Das alte Daten-Repo auf GitHub löschen (Settings → Delete this repository), samt Forks und Deploy-Key.
4. Lokal entfernen: das Verzeichnis `CT_ROOT` (steht in `~/.config/congresstracker/einstellungen`, auf `nuk` `~/hosting/congresstracker_v2`; Daten-Repo-Klon, Lesekopien, Job-Status, Nutzerdaten, congress-legislators-Klon) sowie jede weitere Kopie des Daten-Repos oder der Lesekopie, etwa auf anderen Rechnern oder in Backups; dazu `~/.config/congresstracker/fmp-key`.

## Altbestand (v1)

Repo `Bene77-w/congress-trade-tracker`, lokal unter `/home/bene/Projekte/bmb_trdprg/congress_tracker`. Seit 2026-11-25 eingefroren. Er dient nur als Nachschlagewerk für gelöste Probleme. Verweise in diesem Repo zeigen auf den Checkout von v1-`main`.

| Quelle in v1 | Nutzen für v2 |
|---|---|
| `docs/sanierung/audit.md` | Maßgeblicher Befund vom 2026-11-20: Ist-Architektur, Defekte in den Zahlen (Abschn. 4), Skizze der Modulgrenzen (Abschn. 6), Entscheidungen E1–E5 und O1–O19 (Abschn. 11). Die Entscheidungen galten der Reparatur von v1. Für v2 gelten sie erst, wenn sie unten bestätigt sind. Alle Laufzahlen stammen aus Code vor Stufe 1. |
| `data/reference/` | Mitglieder, Ausschüsse, Mitgliedschaften und das freigegebene Ausschuss→Industry-Mapping `map-fullrun-20261016` (225 Units, 522 Zuordnungen). Begründungen in `docs/reviews/t3-1b43496c/entscheidungen.md`. |
| `organisation/DATA_STRUCTURE.md`, `organisation/tool_specific_md/` | Quellfelder, Ticker-Auflösung, PTR-Scraper. Nur zum Nachschlagen, das Design ist laut Audit teilweise fehlerhaft. |

Nicht als Wahrheit verwenden: `docs/sanierung/plan-stufe2-verworfen.md` (verworfener Plan), die Zahlen und Fristen in `CONSTRAINTS.md` (beziehen sich auf v1) sowie Statusangaben in `organisation/` und `CHANGELOG.md`. Das alte Rebuild-Audit vom 2026-10-17 ist abgelöst und nur noch in der Git-Historie (`git show 4f2dfa9^:organisation/rebuild_audit/00_GESAMTBERICHT.md`).

Analysen für die Übernahme stehen unter `docs/uebernahme/`.

## Offene Entscheidungen

Die Kernfragen in dieser Reihenfolge, weil die späteren von den früheren abhängen:

| # | Frage | Stand |
|---|---|---|
| 1 | **Trade-Quelle** | Entschieden: FMP Starter ([Datenanbieter wählen](https://github.com/Bene77-w/Congresstracker_v2/issues/4)). |
| 2 | **Kursquelle** | Entschieden: EOD-Kurse von FMP Starter (5 Jahre, US-Börsen). |
| 3 | **Kongressabdeckung** | Entschieden: ab dem 119. Kongress ([Spec](https://github.com/Bene77-w/Congresstracker_v2/issues/20)). |
| 4 | **Zweck des Scores** | Auffälligkeit erklärbar markieren oder Rendite vorhersagen. Braucht v2 einen Score oder nur Flags? Nie entschieden. |
| 6 | **Signale und Vote-Timing** | Welche Signale v2 baut (O6), ob Vote-Timing neu entsteht oder entfällt (O8). Belastbar erst nach einem Lauf auf sauberen Daten. |
| 7 | **Qualitätsvertrag** | Entschieden: Stack, Prüfskript und Qualitätsgrenze in `AGENTS.md`, kein Zeilenbudget ([Stack und Prüfskript](https://github.com/Bene77-w/Congresstracker_v2/issues/7)). |

Fachregeln aus dem Audit, die voraussichtlich übernommen werden und noch bestätigt werden müssen: ein Committee-Signal ohne Halbtreffer (E2), Vererbung von Elternausschüssen nur an Chair und Ranking Member (E4), Lots statt Duplikate (O3), Optionen und Closed-End-Fonds ausschließen und Ticker zum Handelsdatum auflösen (O9–O12), ein Schreibweg mit Datenvertrag (O14), knappe Doku-Regel (O16).
