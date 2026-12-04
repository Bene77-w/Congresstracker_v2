# Entscheidungen bei der Umsetzung von Release 1

Umsetzung der [Spec: Release 1](https://github.com/Bene77-w/Congresstracker_v2/issues/20) mit Skill `implement`, sequenziell auf dem Integrationsbranch `t3/release-one-foundation`. Ausgangscommit (Anker für das Final Review): `72dbe54`.

Hier stehen Entscheidungen, die im Code leicht änderbar sind oder das Ergebnis nicht grundlegend verändern. Dauerhafte Architekturentscheidungen stehen in `docs/ADR.md`.

## #22 Projektgerüst, Prüfskript und Image

- **SQLite-Kapsel als eigenes Modul** (zuerst `src/db`, seit #23 `src/storage`). `shared` muss im Browser laufen und darf keine Node-Module laden, der SQLite-Zugriff gehört also nicht dorthin. Server und Jobs nutzen beide SQLite, keiner darf vom anderen abhängen. Deshalb ein fünftes Modul, das nur `shared` nutzt. dependency-cruiser erlaubt `node:sqlite` nur dort.
- **TypeScript 6 statt 7.** dependency-cruiser braucht die Compiler-API, die TypeScript 7.0 nicht bietet (unterstützt ab 7.1). Wechsel, sobald 7.1 stabil ist.
- **Server und Jobs laufen ohne Build.** Node 26 führt TypeScript per Type Stripping direkt aus (`erasableSyntaxOnly`, Importe mit `.ts`). Nur die SPA baut Vite. Das spart einen Build-Schritt und Quellkarten im Image.
- **Frontend-Pakete sind Build-Abhängigkeiten.** React, TanStack und die shadcn-Hilfen landen im Vite-Bundle; im Image stehen nur die Laufzeitpakete von Server und Jobs (`hono`, `@hono/node-server`, `zod`, `@noble/hashes`).
- **Routing mit TanStack Router, Serverzustand mit TanStack Query.** Der Router prüft Suchparameter typisiert, was die Filter in der URL (#32) trägt; Query übernimmt Cache und optimistische Updates für „gelesen“ (#24).
- **URLs.** `/posteingang/neu`, `/posteingang/alle`, `/meldungen`, `/trades`, `/filter`, `/abgeordnete`, `/ausschuesse`; `/` leitet auf `/posteingang/neu`. Der Server liefert jeden Pfad außer `/api/*` und `/assets/*` als SPA aus, damit Pfade mit Punkt (etwa ein Symbol `BRK.B`) funktionieren.
- **Konfiguration über Umgebungsvariablen.** `CT_DATA_ROOT` und `CT_USER_ID` sind Pflicht, `CT_PORT` (8080) und `CT_WEB_ROOT` (`dist/web`) haben Standardwerte. `readConfig` liegt in `shared`, weil es eine reine Funktion über die übergebene Umgebung ist.
- **Design-Tokens.** Die Farben aus Variante D stehen als Tailwind-Theme in `src/web/styles.css`. Die Standardpalette von Tailwind ist abgeschaltet, damit nur Tokens nutzbar sind. Die Navigation steht ab 1024 px links, darunter klappt sie über „Menü“ auf; so greift die schmale Ansicht auch bei 400 % Zoom.
- **gitleaks.** `pnpm check` prüft die ganze Git-Historie (`gitleaks git --redact`), der Pre-commit-Hook unter `.githooks/` die vorgemerkten Änderungen. `pnpm install` setzt `core.hooksPath` per `prepare`. Fehlt gitleaks, schlägt der Hook fehl statt still durchzulassen.
- **Dependabot** bündelt npm, GitHub Actions und Docker über eine `multi-ecosystem-group` zu einem wöchentlichen PR.
- **E2E** prüft jede Seite zusätzlich mit axe gegen WCAG 2.2 A/AA; eine Fixture lässt jeden Test bei Konsolenfehlern scheitern.

## #23 Tagesabruf der Trades bis in den Posteingang

- **Speichermodul heißt `src/storage`.** Es kapselt neben SQLite (Lesekopie, später Nutzerdaten) auch den Job-Status, also alle dauerhaften Speicher, die Server und Jobs teilen.
- **Job-Status als JSON-Zeilen** (`<Datenwurzel>/job-status/laeufe.jsonl`). Der Wrapper auf dem Host (#36) kann so ohne SQLite anhängen, auch wenn der Container vor der Anwendung abbricht. Unlesbare Zeilen überspringt der Leser.
- **Rohdaten-Zeilen tragen Versuch, Rolle und Seite** zusätzlich zu URL ohne Key, Abrufzeit, Status und Body (unverändert als Text). Jede Zeile ist ein eigenes gzip-Mitglied; bricht ein Lauf ab, bleibt alles bis dahin Geschriebene lesbar. Das Protokoll liegt je Endpunkt als `<endpunkt>.protokoll.json` neben den Rohdaten und wird einmal am Ende des Endpunkts geschrieben. Ablage: `daten-repo/rohdaten/fmp/<Jahr>/<laufId>/`.
- **Angenommener Versuch.** Ein Versuch wird angenommen, wenn der Prüfabruf von Seite 0 am Ende denselben Body liefert wie Seite 0 zu Beginn, auch wenn eine Seite davor scheiterte (dann zählen die Seiten bis dorthin). Scheitert Seite 0 oder der Prüfabruf, gibt es keinen angenommenen Versuch. Die Wiederholung bei Verschiebung folgt in #25.
- **Ende der Daten zählt als erreichte Zeitgrenze.** Eine leere Seite heißt, FMP hat keine älteren Trades; der Abruf ist dann vollständig, außer die leere Seite ist Seite 0 (das belegt keinen Bestand). Für die Zeitgrenze zählen nur gültige Meldedaten. Unvollständig bleibt er bei Seitengrenze (Seite 100), gescheiterter Seite, unerwartetem Format oder instabiler Seite 0. Die Zeitgrenze gilt als erreicht, sobald eine Seite ein Meldedatum vor ihr enthält. Ob FMP nach Meldedatum absteigend liefert, prüft die Inbetriebnahme (#37).
- **Erstabruf** wird aus den Protokollen abgeleitet (vollständiger Abruf der Kammer mit Zeitgrenze ≤ 2025-01-01), nicht aus dem Job-Status, damit er allein aus dem Daten-Repo rekonstruierbar ist. „Einen Monat zurück“ ist ein Kalendermonat (UTC), am Monatsende auf den letzten Tag des Vormonats gekürzt.
- **Drosselung und Backoff** liegen im Job, nicht im Transport: mindestens 240 ms zwischen Abrufen, bei 429, 5xx oder fehlender Antwort bis zu vier Wiederholungen nach 5 s, 15 s, 45 s und 120 s. So landet jede Antwort in den Rohdaten. Der FMP-Key kommt aus einer Datei (`CT_FMP_KEY_FILE`) und erscheint nie in URLs der Rohdaten oder in Fehlermeldungen.
- **Feste Feldliste** beider Kammern (vorläufig gleich): `symbol, senateID, disclosureDate, transactionDate, firstName, lastName, office, district, owner, assetDescription, assetType, type, amount, capitalGainsOver200USD, comment`; `link` steht in der Serialisierung vorn. SHA-256 kommt aus `@noble/hashes`, weil `shared` auch im Browser laufen muss.
- **Eintrittsprüfung:** Pflicht sind `link` und `disclosureDate` (gültiges Kalenderdatum JJJJ-MM-TT), die übrigen Felder sind Text oder fehlen, auch `transactionDate`; unbekannte Felder bleiben erhalten. Die Anzeige zeigt ein Handelsdatum, das kein Datum ist, als Text.
- **Bestand ab 2025-01-01.** Die letzte Seite des Erstabrufs enthält ältere Meldungen; der Rebuild übernimmt nur Trades mit Meldedatum ab 2025-01-01 (Kongresse vor dem 119. sind nicht im Umfang). Die laufende Nummer zählt vorher, damit IDs davon unabhängig bleiben.
- **„Letzter vollständiger Abruf“** ist das Ende des letzten Laufs, in dem jeder Trade-Endpunkt vollständig war.
- **Fokus im Lesebereich.** Jeder neu geöffnete Inhalt bekommt den Fokus auf seine Überschrift, außer beim Laden der Seite per Direktlink. Der Bestand wird höchstens minütlich neu geladen, Liste und Lesebereich teilen ihn.
- **Lesebereich und Zurück.** URLs `/posteingang/<ordner>/<ptrId>` und `/posteingang/<ordner>/<ptrId>/trade/<tradeId>`. Der Zurück-Stapel ist die Browser-Historie: „← Zurück“ erscheint, wenn es einen vorigen Eintrag gibt; der Pfad führt immer zur PTR-Meldung zurück. Die Detailseite des Trades (#30) ersetzt später die Ansicht im Lesebereich.
- **Speichertests unterhalb der Job-Ebene:** Die Prüfung der Schemaversion und das Umschalten des Verweises sind über den Tagesjob nicht auslösbar und werden deshalb direkt an `createReadCopySource` getestet.

## #24 Gelesen-Status im Posteingang

- **Nutzerdaten** liegen in `<Datenwurzel>/nutzerdaten/nutzerdaten.sqlite`, Tabelle `nutzerdaten (user_id, art, schlüssel, wert)` als `STRICT`, Primärschlüssel über die ersten drei Spalten. Die Tabelle entsteht beim Öffnen, Migrationen gibt es keine. Das Modul (`src/storage/user-data.ts`) kennt nur Schlüssel lesen und Werte setzen oder entfernen, damit gespeicherte Filter (#32) dieselbe Tabelle nutzen.
- **Gelesen** ist die Art `gelesen` mit Schlüssel `<bereich>:<id>` (heute `ptr:<PTR-ID>`, mit #25 `meldung:<Schlüssel>`) und dem Zeitpunkt als Wert. Zurücksetzen löscht die Zeile.
- **API:** `GET /api/gelesen/<bereich>` liefert die gelesenen IDs, `POST /api/gelesen/<bereich>` mit `{ ids, gelesen }` setzt oder setzt zurück, einzeln wie für alle sichtbaren, in einer Transaktion. Der Status liegt bewusst nicht in `/api/ptr-meldungen`, damit ein Klick nicht den ganzen Bestand neu lädt; die SPA setzt ihn optimistisch und nimmt ihn bei Ablehnung zurück.
- **Bedienung:** Gelesen wird nur ausdrücklich gesetzt (Schalter im Lesebereich, „Alle als gelesen markieren“ über der Liste), nicht beim Öffnen. Ungelesenes steht fett mit Punkt, für Screenreader mit „gelesen“/„ungelesen“ im Linknamen.
- **E2E-Neustart:** Der Test startet ein eigenes Dashboard auf eigener Datenwurzel (`e2e/dashboard.ts`), stoppt es und startet es neu; so bleibt der gemeinsame Testserver der übrigen Tests unberührt.

## #25 Seite „Meldungen“ und Prüfung der Lieferungen

- **Ein Problem, drei Quellen.** Probleme der Jobläufe (unvollständiger Abruf, gescheiterter Neubau) schreibt der Lauf als `meldungen` in seinen Job-Status-Eintrag. Probleme der Rohdaten (fehlerhafte Zeile, neues Feld) entstehen beim Rebuild und liegen in der Lesekopie (Tabelle `meldungen`, Schemaversion 2). Die 168-Stunden-Meldung berechnet der Server aus dem Job-Status und seiner Uhr. `GET /api/meldungen` vereint alle, je Schlüssel einmal, neueste zuerst.
- **Schlüssel sind Daten:** Sie enthalten Feldnamen und IDs der Quellen; der Server nimmt für „gelesen“ jeden Schlüssel bis 1000 Zeichen an, statt Zeichen einzuschränken (Review Etappe 2). Schreibende API-Anfragen müssen `application/json` senden, damit fremde Seiten nicht ohne CORS-Vorabfrage schreiben.
- **Stabile Schlüssel:** `abruf-unvollstaendig:<Lauf>:<Endpunkt>` und `neubau-gescheitert:<Lauf>` gelten je Lauf (ein neuer Ausfall erscheint neu); `fehlerhafte-zeile:<Endpunkt>:<Hash der Zeile>` und `neues-feld:<Endpunkt>:<Feld>` gelten über alle Läufe, mit dem Zeitpunkt des ersten Auftretens; `abruf-ueberfaellig:<letzter vollständiger Abruf>` gilt, bis wieder ein vollständiger Abruf gelingt.
- **Neues Feld** heißt: nicht `link` und nicht in der festen Feldliste der Kammer. Eine Meldung je Feld und Endpunkt, nicht je Zeile.
- **Seitenverschiebung:** Pause vor dem nächsten Versuch 1, 2, 4, 8, danach 15 Minuten. Ein weiterer Versuch beginnt nur, wenn er nach der Pause noch innerhalb von 6 Stunden seit Beginn des Endpunkts startet; sonst endet der Abruf ohne angenommenen Versuch mit Grund „seite 0 nicht stabil“. Scheitert nur der Prüfabruf, gibt es keine Wiederholung (Grund „seite fehlgeschlagen“).
- **Rote Anzeige:** Der Server liefert `fetchOverdue` im Betriebsstatus, damit Anzeige und Meldung dieselbe Uhr nutzen. Ohne jeden vollständigen Abruf bleibt die Anzeige neutral („noch keiner“); dann melden die Läufe selbst, warum.
- **Aufbau wie der Posteingang:** Liste und Lesebereich sind ein gemeinsamer Baustein (`MasterDetail`), ebenso Gelesen-Schalter und „Alle als gelesen markieren“. Die Liste trennt „Ungelesen“ und „Erledigt“, je neueste zuerst. URLs `/meldungen` und `/meldungen/<Schlüssel>`.
- **E2E-Uhr:** Das Test-Dashboard (`e2e/serve.ts`) baut den Server selbst und gibt ihm eine feste Uhr (`E2E_NOW`), damit die 168-Stunden-Grenze nicht vom Testtag abhängt.

## #26 Wochenabruf der Trades und „nicht mehr geliefert“

- **Ein Ablauf für beide Jobs.** `src/jobs/jobs.ts` (vorher `daily.ts`) enthält Tages- und Wochenjob als Varianten desselben Ablaufs; sie unterscheiden sich nur in der Zeitgrenze. `runScheduledJobs` ist der Einstieg des Containers: erst der Tagesjob, danach der Wochenjob, wenn er fällig ist. Beide bauen die Lesekopie neu, sonntags also zweimal.
- **Zeitgrenze des Wochenabrufs:** 365 Tage vor dem Lauftag, nicht vor 2025-01-01.
- **Fällig** ist der Wochenjob sonntags (UTC) oder wenn der letzte erfolgreiche Wochenlauf (alle Abrufe vollständig, Lesekopie neu gebaut) mindestens 7 Tage zurückliegt oder fehlt.
- **Das Protokoll trägt die Art des Laufs** (`art`), damit der Rebuild allein aus den Rohdaten erkennt, welcher Abruf ein Wochenabruf war.
- **„Nicht mehr geliefert“ prüft gegen jeden vollständigen Wochenabruf je Kammer nach der letzten Lieferung**, wie im Glossar: Ein Trade fehlt, wenn ein solcher Abruf sein Meldedatum abdeckte (ab dessen Zeitgrenze) und keine fehlerhafte Zeile seiner PTR-Meldung (oder ohne lesbaren `link`) enthielt. Zeitpunkt der Meldung ist dieser erste Abruf. Nur der jüngste Abruf reichte nicht: Rückt das Meldedatum aus dem 365-Tage-Fenster, käme ein von FMP korrigierter Trade sonst in alter Fassung zurück (Review Etappe 2).
- Die Meldung hat den Schlüssel `nicht-mehr-geliefert:<Trade-ID>` und besteht, solange der Trade fehlt.
