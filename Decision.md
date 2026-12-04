# Entscheidungen bei der Umsetzung von Release 1

Umsetzung der [Spec: Release 1](https://github.com/Bene77-w/Congresstracker_v2/issues/20) mit Skill `implement`, sequenziell auf dem Integrationsbranch `t3/release-one-foundation`. Ausgangscommit (Anker für das Final Review): `72dbe54`.

Hier stehen Entscheidungen, die im Code leicht änderbar sind oder das Ergebnis nicht grundlegend verändern. Dauerhafte Architekturentscheidungen stehen in `docs/ADR.md`.

## #22 Projektgerüst, Prüfskript und Image

- **SQLite-Kapsel als eigenes Modul `src/db`.** `shared` muss im Browser laufen und darf keine Node-Module laden, der SQLite-Zugriff gehört also nicht dorthin. Server und Jobs nutzen beide SQLite, keiner darf vom anderen abhängen. Deshalb ein fünftes Modul `src/db`, das nur `shared` nutzt. dependency-cruiser erlaubt `node:sqlite` nur dort.
- **TypeScript 6 statt 7.** dependency-cruiser braucht die Compiler-API, die TypeScript 7.0 nicht bietet (unterstützt ab 7.1). Wechsel, sobald 7.1 stabil ist.
- **Server und Jobs laufen ohne Build.** Node 26 führt TypeScript per Type Stripping direkt aus (`erasableSyntaxOnly`, Importe mit `.ts`). Nur die SPA baut Vite. Das spart einen Build-Schritt und Quellkarten im Image.
- **Frontend-Pakete sind Build-Abhängigkeiten.** React, TanStack und die shadcn-Hilfen landen im Vite-Bundle; im Image stehen nur die Laufzeitpakete von Server und Jobs (`hono`, `@hono/node-server`, `zod`).
- **Routing mit TanStack Router, Serverzustand mit TanStack Query.** Der Router prüft Suchparameter typisiert, was die Filter in der URL (#32) trägt; Query übernimmt Cache und optimistische Updates für „gelesen“ (#24).
- **URLs.** `/posteingang/neu`, `/posteingang/alle`, `/meldungen`, `/trades`, `/filter`, `/abgeordnete`, `/ausschuesse`; `/` leitet auf `/posteingang/neu`. Der Server liefert jeden Pfad außer `/api/*` und `/assets/*` als SPA aus, damit Pfade mit Punkt (etwa ein Symbol `BRK.B`) funktionieren.
- **Konfiguration über Umgebungsvariablen.** `CT_DATA_ROOT` und `CT_USER_ID` sind Pflicht, `CT_PORT` (8080) und `CT_WEB_ROOT` (`dist/web`) haben Standardwerte. `readConfig` liegt in `shared`, weil es eine reine Funktion über die übergebene Umgebung ist.
- **Design-Tokens.** Die Farben aus Variante D stehen als Tailwind-Theme in `src/web/styles.css`. Die Standardpalette von Tailwind ist abgeschaltet, damit nur Tokens nutzbar sind. Die Navigation steht ab 1024 px links, darunter klappt sie über „Menü“ auf; so greift die schmale Ansicht auch bei 400 % Zoom.
- **gitleaks.** `pnpm check` prüft die ganze Git-Historie (`gitleaks git --redact`), der Pre-commit-Hook unter `.githooks/` die vorgemerkten Änderungen. `pnpm install` setzt `core.hooksPath` per `prepare`. Fehlt gitleaks, schlägt der Hook fehl statt still durchzulassen.
- **Dependabot** bündelt npm, GitHub Actions und Docker über eine `multi-ecosystem-group` zu einem wöchentlichen PR.
- **E2E** prüft jede Seite zusätzlich mit axe gegen WCAG 2.2 A/AA; eine Fixture lässt jeden Test bei Konsolenfehlern scheitern.
