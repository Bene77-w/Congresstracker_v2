# Audit Release 1: Ist gegen Soll

Ticket [#51](https://github.com/Bene77-w/Congresstracker_v2/issues/51), geprüft am 2026-12-22 gegen `main` @ `913770c` und den laufenden Betrieb auf `nuk` (nur lesend, Image `9164b46`). Maßstab: [Spec Release 1](https://github.com/Bene77-w/Congresstracker_v2/issues/20), [Karte](https://github.com/Bene77-w/Congresstracker_v2/issues/1), [Betrieb](https://github.com/Bene77-w/Congresstracker_v2/issues/8), README, ADR. Die Bewertung beruht auf Code, vorhandenen Tests, grüner CI und Betriebsdaten; die Oberfläche wurde nicht erneut von Hand durchgeklickt.

## Ergebnis

Release 1 erfüllt seine Spec bis auf zwei Lücken, die erst der Betrieb gezeigt hat:

1. **Von der Quelle geänderte PTR-Meldungen.** FMP hat in einem Wochenabruf mehrere Meldungen neu geschrieben: Name und Typ anders, bei einigen zusätzliche Zeilen. Jeder alte Trade erzeugt eine eigene Meldung „Nicht mehr geliefert“, obwohl fast alle in neuer Form weiter da sind. Umgekehrt bleibt eine schon gelesene PTR-Meldung gelesen, auch wenn neue Trades hinzukommen; diese Trades erscheinen nie unter „Neu“.
   Dazu kommt ein Zählfehler: Die letzte Seite eines Abrufs enthält auch Trades mit Meldedatum vor der Zeitgrenze. Der Neubau übernimmt sie, entfernt dort aber nichts. Eine umgeschriebene Zeile steht dann doppelt in der Lesekopie (`src/jobs/trades/rebuild-trades.ts`, Zeile 49). Abhilfe: Zeilen vor der Zeitgrenze nicht übernehmen; über alle bisherigen Abrufe beider Kammern entfällt damit genau die eine doppelte Zeile.
2. **Netzausfall während des Joblaufs.** Am 14.12. war beim Start kein Netz da. Nach den gescheiterten Trade-Abrufen versuchte der Job jedes Kurssymbol einzeln, je rund vier Minuten lang. Der Lauf dauerte 18 Stunden. Datenverlust gab es nicht, der nächste Lauf war vollständig.

## Bestätigtes Ziel (2026-12-22)

Release 1 bleibt ein Werkzeug nur für den Nutzer, nur im Tailnet, ab dem 119. Kongress. Es gilt als fertig, sobald beide Lücken behoben sind:

- **Lücke 1:** eine Meldung je geänderter PTR-Meldung statt je Trade, mit alter und neuer Zahl der Trades, und keine doppelten Zeilen vor der Zeitgrenze. Gelesene PTR-Meldungen bleiben gelesen: Die Spec verlangt es nicht anders, und die Meldung nennt die neue Zahl. Preis: Reine Ergänzungen ohne ersetzte Trades fallen bei gelesenen PTR-Meldungen nicht auf. Die Trade-ID bleibt unverändert.
- **Lücke 2:** Scheitern die Trade-Abrufe beider Kammern, ruft der Lauf keine Kurse ab. Preis: Sie kommen einen Tag später.

## Ziele

| Ziel (User Story) | Stand | Fundstelle | Bewertung |
|---|---|---|---|
| Posteingang: neue PTR-Meldungen, Lesebereich, Zurück, Alle (1–4, 7) | erfüllt | `src/web/pages/inbox/`, `src/web/router.tsx` | Beginnt mit dem ganzen Bestand seit 2025 als ungelesen; einmal „Alle als gelesen markieren“ genügt. |
| Gelesen setzen, übersteht Neustart (5, 6) | teilweise | `src/server/app.ts` (`/api/gelesen`), `src/storage/user-data.ts` | Gelesen hängt nur an der PTR-ID: nachträglich hinzugekommene Trades bleiben unbemerkt (Lücke 1). |
| Trade-Tabelle mit Facetten, Zählern, Gruppen, Rendite, URL (8–12) | erfüllt | `src/shared/trade-filter.ts`, `src/web/pages/trades/` | Zusätzlich Facette „Person“. |
| Gespeicherte Filter (13) | erfüllt | `src/web/pages/trades/SavedFiltersPage.tsx` | Im Betrieb noch ungenutzt. |
| Filtern sofort, über den ganzen Bestand (14) | abweichend | ADR „Der Server filtert und blättert …“ | Server statt Browser, begründet (#44, #71); das Ziel ist erreicht. |
| „Nicht zugeordnet“ sichtbar (15) | erfüllt | `src/jobs/trades/rebuild-trades.ts` | Zuordnung über House-Wahlkreis und PTR-Meldung geht über die Spec hinaus und ist begründet (#41). |
| Trade-Seite: Felder, PDF, Ausschüsse am Handelsdatum, Chart, Rendite, Hinweise (16–20) | erfüllt | `src/web/pages/trade/TradePage.tsx`, `src/shared/prices.ts` | |
| Wertpapier-Seite, Tickerwechsel (21–23) | erfüllt | `src/web/pages/security/`, `src/shared/symbol-changes.ts` | Tickerwechsel strenger als die Spec: nur vor ihrem Datum (ADR, #53). |
| Abgeordnete, Profil, Zeitstrahl, Rollen (24–27) | erfüllt | `src/web/pages/members/` | |
| Ausschüsse und Trades während der Mitgliedschaft (28–30) | erfüllt | `src/web/pages/committees/` | |
| Korrekturen von Hand (31, 32) | erfüllt | `src/jobs/profiles/corrections.ts`, `src/shared/committees.ts` (`applyCorrections`) | Noch keine angelegt. |
| „Meldungen“ gesammelt, jedes Problem einmal (33, 34, 37) | teilweise | `src/jobs/trades/rebuild-trades.ts` (`nicht-mehr-geliefert`) | Ein Ereignis der Quelle ergibt eine Meldung je Trade (Lücke 1). |
| Letzter vollständiger Abruf, nach 168 h rot (35) | erfüllt | `src/web/components/StatusBar.tsx` | |
| Probleme von Quelle, Profil-Update, Image, Push, Neubau (36, 38–40) | erfüllt | `src/jobs/entry-check.ts`, `src/jobs/jobs.ts`, `src/storage/job-status.ts` | Unvollständiger Abruf und abgebrochener Container sind im Betrieb richtig erschienen. |
| Schmale Ansicht, Tastatur, WCAG AA, stabile URLs (41–43) | erfüllt | `e2e/`, `src/web/components/` | Automatisch geprüft (Playwright, axe). |
| Nur im Tailnet (44, 51) | erfüllt | `betrieb/compose.yaml`, `betrieb/installieren.sh` | Port nur an `127.0.0.1`, ohne Funnel; Geheimnisse nur im Job-Container. |
| Täglich 07:00, sonntags Wochenjob, Nachholen (45) | teilweise | `src/jobs/jobs.ts`, `src/jobs/adapters/fmp/client.ts` | Läuft; ohne Netz blockiert ein Lauf den Tag (Lücke 2). |
| Merge am nächsten Morgen in Betrieb, Rückkehr per Tag (46, 47) | erfüllt | `betrieb/joblauf.sh`, `src/storage/read-copy.ts` | Mehrere Image-Wechsel ohne Eingriff. |
| Installation per Skript, Erstabruf, Sicherung (48–50) | erfüllt | `betrieb/installieren.sh`, `src/storage/user-data.ts` | |
| Ablauf bei Abo-Ende (52) | teilweise | README „Ende des FMP-Abos“ | Nannte feste Pfade; bei anderem `CT_ROOT` wären die Daten liegen geblieben. Mit diesem Audit korrigiert. |
| Andockpunkte für Release 2, `user_id` (53–55) | erfüllt | `src/shared/api.ts`, `src/shared/committees.ts` (`membershipsOn`) | |

## Über das Ziel hinaus

- **Austauschbare Quellen ([#49](https://github.com/Bene77-w/Congresstracker_v2/issues/49)):** nicht in der Spec von Release 1, sondern später eigens beschlossen, um FMP ersetzen und Profile aus amtlichen Quellen beziehen zu können. README und Karte sagen weiter „einziger Anbieter ist FMP“. Einen zweiten Adapter gibt es nur für Tests. Der Nutzer plant einen Ersatz für FMP oder amtliche Profilquellen, deshalb bleibt der Wechsel per Einstellung.
- **Kongresswechsel ([#47](https://github.com/Bene77-w/Congresstracker_v2/issues/47)):** kein Überbau. Der 120. Kongress beginnt am 3. Januar 2027, dann greift die Aufbauphase zum ersten Mal im Betrieb.

## Folgetickets

- **Vor „Release 1 fertig“:** [Geänderte PTR-Meldungen: eine Meldung statt einer je Trade](https://github.com/Bene77-w/Congresstracker_v2/issues/76), [Joblauf ohne Netz: keine Kursabrufe](https://github.com/Bene77-w/Congresstracker_v2/issues/77). Der Zählfehler aus Lücke 1 wird direkt zu #51 behoben.
- **Vereinfachungen:** [Verschobene Seite 0: drei Versuche im Abstand von einer Stunde](https://github.com/Bene77-w/Congresstracker_v2/issues/78), [Übersetzung alter Filterwerte entfernen](https://github.com/Bene77-w/Congresstracker_v2/issues/79).

## Vereinfachungen

| Stelle | Vorschlag | Was wegfällt | Empfehlung |
|---|---|---|---|
| Wiederholung bis 6 Stunden mit wachsender Pause, wenn sich Seite 0 verschiebt (`fetch-trades.ts`) | Höchstens drei Versuche mit je einer Stunde Abstand, sonst unvollständig | Wachsende Pause und Zeitgrenze. Ein Endpunkt wartet höchstens zwei statt sechs Stunden. Bisher war nie ein zweiter Versuch nötig. | umsetzen |
| Alter Verweis `aktuell.json` bis Schemaversion 8 (`read-copy.ts`) | Behalten | Nur ein Sonderfall im Namen; dafür bleibt die Rückkehr zu Images vor #48 möglich. | nicht ändern (Entscheidung des Nutzers) |
| Übersetzung alter Filterwerte (`trade-filter.ts`: `normalized`, `tradeTypeValue`, `amountValue`) | Entfernen; es gibt keine gespeicherten Filter mit alten Werten | Drei Funktionen, zwei Unit-, ein Server- und ein E2E-Test. Preis: Alte Lesezeichen mit „Purchase“ filtern nicht mehr. | umsetzen |
| Quellenwechsel im Betrieb: vier `CT_QUELLE_*`, Auswahl und Prüfung (`sources.ts`), Wechsel und Rückwechsel (`update-profiles.ts`), erfundener Adapter und `source-switch.test.ts` (zusammen 868 Zeilen) | Quelle im Quellen-Verzeichnis im Code festlegen, Adapter behalten | Einstellungen, Rückwechsel, ein Großteil der Wechseltests. Preis: Ein Wechsel braucht einen Merge statt einer Einstellung. | nicht ändern, Ersatz ist geplant |
| `CT_USER_DATA_BACKUP`, `CT_LEGISLATORS_REMOTE` | Behalten | Je eine Zeile; das erste verlangt Story 55, das zweite brauchen Tests. | nicht ändern |
| Neubau aus allen Rohdaten bei jedem Lauf | Behalten | Kern der Architektur (ADR). Die Laufzeit entsteht vor allem beim Abruf. | nicht ändern |

## Offene Issues

- **#46, #47, #48, #49** sind umgesetzt und geschlossen. #46 und #48 behoben Mängel an Zielen von Release 1, #47 sichert den Kongresswechsel ab, #49 ist eine Erweiterung.
- **#17** (Profile aus amtlichen Quellen) und **#70** (TypeScript 7) gehören nicht zu Release 1.
- **Dependabot-PR #68** ist rot: Er enthält den Hauptversionssprung auf Hono 5, der einen Typfehler in `src/server/app.ts` auslöst.

`Decision.md` wurde schon mit PR #72 aufgelöst; dauerhafte Regeln stehen in ADR und Glossar.
