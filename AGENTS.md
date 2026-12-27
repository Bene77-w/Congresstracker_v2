# Congresstracker v2

- Kontext, Quellen im Altbestand und offene Entscheidungen stehen in `README.md`. Vor jeder Planung lesen.
- Der Altbestand (`/home/bene/Projekte/bmb_trdprg/congress_tracker`) wird nur gelesen, nie geändert. Nichts daraus ungeprüft übernehmen.
- Konventionen entstehen in der Planung und werden hier ergänzt.

## Stack

Festgelegt in [Stack und Prüfskript](https://github.com/Bene77-w/Congresstracker_v2/issues/7).

- TypeScript durchgehend, Node 26 LTS, `pnpm`. Ein Paket mit `src/web` (React-SPA mit Vite, Tailwind, shadcn/ui, TanStack Router/Query/Table), `src/server` (Hono: liefert die SPA aus und eine JSON-API), `src/jobs` (Abruf, Profil-Update, Lesekopie), `src/storage` (dauerhafte Speicher: einziger Zugriff auf SQLite, Job-Status) und `src/shared` (gemeinsame Typen und Domänenfunktionen, läuft auch im Browser). Die Grenzen stehen in `.dependency-cruiser.cjs`.
- `zuordnung/` ist ein eigenes lokales Werkzeug neben dem Dashboard: `pnpm zuordnung <ordner>` erzeugt je Kongress das Mapping von Ausschüssen zu Industries. Es nutzt Farben und Button aus `src/web`, `src` importiert nichts daraus.
- Server und Jobs laufen per Type Stripping direkt als TypeScript (Importe mit `.ts`, nur löschbare Syntax); nur die SPA wird gebaut. Tests liegen als `*.test.ts` neben dem Code, E2E-Tests unter `e2e/`.
- Daten: Rohdaten als `jsonl.gz` je Abruflauf und Endpunkt im privaten Daten-Repo, nie geändert. Lesekopie und Nutzerdaten je eine SQLite-Datei über `node:sqlite`, gekapselt in einem Modul. Begriffe in `docs/GLOSSARY.md`, Gründe in `docs/ADR.md`.
- Eintrittsprüfung mit Zod für FMP-Antworten und congress-legislators. Unbekannte neue Felder und fehlerhafte Zeilen landen auf „Meldungen“.
- Betrieb: ein Docker-Image für Dashboard und Jobs. Die Jobs starten systemd-Timer als kurzlebige Container, das Dashboard läuft dauerhaft und nur lokal bzw. über Tailscale erreichbar.
- Frontend: Jede Seite und jeder Filterzustand hat eine eigene URL. Desktop ab 1280 px, schmale Ansicht für Mobil und Reflow. Tastatur und WCAG AA. Gestaltung nur über Tailwind und gemeinsame Design-Tokens.
- Architektur muss eine spätere öffentliche Version mit mehreren Nutzern tragen: Nutzerdaten je `user_id`, nichts an einen Rechner gebunden.

## Qualitätsgrenze

Die Skripte entstehen mit dem ersten Ticket der Spec (Projektgerüst).

- Vor der Übergabe jeder Codeänderung muss `pnpm check` erfolgreich laufen. Es bündelt Biome (Lint und Format), `tsc` im Strict-Modus, Vitest, gitleaks mit maskierter Ausgabe und dependency-cruiser für die Grenzen zwischen `src/web`, `src/server`, `src/jobs` und `src/shared`. Zu den Tests gehören der Profil-Replay aller Quellstände seit 2025 und Job-Tests mit erfundenen Lieferungen (fehlende Seiten, identische Lots, gescheiterter Rebuild).
- Bei Änderungen am Frontend muss zusätzlich `pnpm e2e` (Playwright gegen Testdaten am gebauten Dashboard und an der Seite der Zuordnung) erfolgreich laufen: jede Seite ohne Konsolenfehler, Direktlinks und Zurück, Filter in der URL, „gelesen“ übersteht einen Neustart.
- GitHub Actions führt `check` und `e2e` bei jedem Push und PR aus. Beide sind Pflicht-Checks für `main`. gitleaks läuft auch lokal vor dem Commit. Dependabot öffnet wöchentlich einen gebündelten PR, der nur mit grüner CI gemergt wird.
- Das Code-Repo ist öffentlich: Keine echten FMP-Antworten oder daraus berechneten Daten im Repo, auch nicht als Testdaten. Testdaten nutzen echte FMP-Feldnamen mit erfundenen Werten. Daten aus congress-legislators (CC0) sind erlaubt. Geprüft im Review.
- Kein Zeilenbudget. Im Review wird geprüft, ob Bestehendes angepasst statt Neues danebengestellt werden kann.
