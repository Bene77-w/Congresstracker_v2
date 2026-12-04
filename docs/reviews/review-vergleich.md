# Vergleich der Reviewer

Je Review-Etappe der [Spec Release 1](https://github.com/Bene77-w/Congresstracker_v2/issues/20) prüfen drei Reviewer unabhängig mit identischem Auftrag (Generalist nach Skill `agent-review`). Der Auftraggeber ordnet jeden Befund selbst ein; doppelte Befunde zählen einmal.

- **GPT**: GPT-6.2 Sol, Effort xhigh (Codex)
- **Sonnet**: Claude Sonnet 5.5, Effort high
- **DeepSeek**: DeepSeek V4.1 Flash 1017, Variante max (OpenCode)

## Gesamtstand

| | GPT | Sonnet | DeepSeek |
|---|---|---|---|
| Befunde gemeldet | 42 | 28 | 23 |
| bestätigt | 31 | 18 | 17 |
| verworfen | 11 | 10 | 6 |
| bestätigt und nur von ihm gefunden | 19 | 7 | 4 |
| Fehleinstufungen der Schwere | 4 | 2 | 1 |

**Fazit bisher:** GPT findet die meisten und folgenreichsten Fehler (stille Falschdaten in Etappe 1 und 2, elf Alleinfunde in Etappe 3) und prüft im Browser nach. Dafür meldet GPT am meisten, was nicht hält, und stuft seit Etappe 3 zu hoch ein. Sonnet prüft am plantreuesten und belegt Testlücken durch Mutation. DeepSeek ist knapp und präzise bei Widersprüchen zu Decision.md, findet aber seit Etappe 2 nichts mehr allein. Den einzigen Fehler, der den Betrieb ganz verhindert hätte, fanden alle drei.

## Etappe 1 (nach #23, `72dbe54..fcc9fa5`)

Schwere in Klammern; ✓ = bestätigt, ✗ = verworfen.

| # | Befund | GPT | Sonnet | DeepSeek | Einordnung |
|---|---|---|---|---|---|
| 1 | Pflicht-Checks `check`/`e2e` für `main` fehlen | HOCH | HOCH | HOCH | ✓ HOCH. Liegt in den GitHub-Einstellungen; das Einrichten wurde im Lauf abgelehnt und bleibt beim User. |
| 2 | Leeres Meldedatum zählt als „vor der Zeitgrenze“ und beendet den Erstabruf | HOCH | – | – | ✓ HOCH, behoben: Nur gültige Daten zählen für die Zeitgrenze. |
| 3 | Leere Seite 0 gilt als vollständiger Abruf, Erstabruf gilt still als erledigt | – | MITTEL | – | ✓ MITTEL, behoben. |
| 4 | Unmögliches Datum (`2026-13-40`) besteht Zod, der Posteingang stürzt mit `RangeError` ab | MITTEL | – | MITTEL | ✓ MITTEL, behoben: `z.iso.date()`, `formatDay` zeigt Nicht-Daten als Text. |
| 5 | `transactionDate` strenger geprüft als in Decision.md vereinbart, die ganze Zeile fällt still weg | – | – | MITTEL | ✓ MITTEL, behoben: Text wie die übrigen Felder. |
| 6 | Trades vor 2025 (letzte Seite des Erstabrufs) landen im Posteingang | MITTEL | – | – | ✓ MITTEL, behoben: Rebuild übernimmt erst ab 2025-01-01. |
| 7 | Fokus fällt auf `body`, wenn der geklickte Link im Lesebereich verschwindet | MITTEL | – | – | ✓ MITTEL, behoben, E2E erweitert. |
| 8 | Jeder Wechsel im Lesebereich lädt den ganzen Bestand neu (`staleTime` 0) | MITTEL | NIEDRIG | – | ✓ MITTEL, behoben. Sonnet stufte es ohne Messung als potenziell ein, GPT hat vier Abrufe gemessen. |
| 9 | Kein Test für Drosselung, 429-Backoff und Inhalt der Rohdaten | – | MITTEL | MITTEL | ✓ MITTEL, ein Job-Test ergänzt. |
| 10 | Feld-Test prüft nur 6 der 15 Felder | – | – | NIEDRIG | ✓ NIEDRIG, Assertion auf das ganze Objekt (kürzer). |
| 11 | `tradePageSchema` ungenutzt | – | NIEDRIG | NIEDRIG | ✓ NIEDRIG, entfernt. |
| 12 | Decision.md nennt `src/db` und vergisst `@noble/hashes` im Image | – | NIEDRIG | NIEDRIG | ✓ NIEDRIG, korrigiert. |
| 13 | README: `pnpm start` ohne Build, Docker-Job ohne Umgebung | – | – | NIEDRIG | ✓ NIEDRIG, korrigiert. |
| 14 | H1 in 24 und 28 px, Schriftgrößen an den Tokens vorbei | – | – | NIEDRIG | ✓ NIEDRIG, drei Werte durch Tokens ersetzt (Regel „nur Design-Tokens“). |
| 15 | Biome-Unterdrückungen nur im Code begründet, nicht im Commit | – | NIEDRIG | – | ✓ NIEDRIG, Begründung im Fix-Commit nachgetragen. |
| 16 | Protokoll, Rohdaten und Job-Status nicht absturzsicher geschrieben | MITTEL (2×) | MITTEL | MITTEL | ✗ Ein `write()` auf eine reguläre Datei wird durch SIGTERM oder SIGKILL nicht halb ausgeführt; übrig bleiben Stromausfall und volle Platte. Dann scheitert der Lauf sichtbar (Exit-Code, Wrapper aus #36). |
| 17 | Fehlende Tests für gescheiterten Rebuild, verschobene Seite 0, Seitengrenze und Monatsende | – | MITTEL | – | ✗ Rebuild-Fehler und Verschiebung gehören laut Ticket zu #25. Die übrigen Fälle wären Tests ohne Fehlerszenario. |
| 18 | `FetchProtocol` liegt in der falschen Schicht | – | NIEDRIG | – | ✗ Strukturfrage ohne Folge, kein Zyklus. |
| 19 | Server bindet auf `0.0.0.0` | – | NIEDRIG | – | ✗ Im Container nötig, der Port ist nur lokal gemappt; der lokale Start läuft mit Testdaten. |
| 20 | Image-Tag im Betriebsstatus ist der SHA | – | NIEDRIG | – | ✗ Der SHA ist einer der beiden Tags und bestimmt das laufende Image eindeutig. |
| 21 | Weitere Lastpunkte (keine Virtualisierung, Rebuild wächst linear) | – | NIEDRIG | – | ✗ Ohne Messung und bei einigen tausend Trades unkritisch. |
| 22 | E2E-Direktlink auf einen Trade ohne Konsolen-Fixture | – | – | NIEDRIG | ✗ Dieselbe Ansicht prüfen andere Tests über `page` mit Fixture; kein neues Verhalten. |

**GPT:** Wenige, aber die folgenreichsten Befunde. Zwei davon (leeres Meldedatum, Trades vor 2025) betreffen still falsche Daten, und GPT hat sie mit erfundenen Lieferungen und im Browser nachgestellt. Der einzige Fehlgriff ist die Absturzsicherheit, die ein Szenario voraussetzt, das praktisch nicht eintritt.

**Sonnet:** Die gründlichste Plan- und Regelprüfung: Nur Sonnet sah die leere Seite 0 und die fehlende Commit-Begründung, und der Bericht nennt auch, was geprüft und in Ordnung war. Ein Teil der Testlücken lag außerhalb des Ticketumfangs, mehrere NIEDRIG-Punkte waren Geschmack. Den Neuabruf hat Sonnet gesehen, aber ohne Messung unterschätzt.

**DeepSeek:** Viele treffende Befunde, vor allem Widersprüche zwischen Code, Decision.md, README und Regeln. Dazu der eigenständige Fund beim `transactionDate` und die Prüfung mit zwei Node-Versionen. Schwere Logikfehler im Abruf hat DeepSeek nicht gefunden, und die Absturzsicherheit hat es zu einem Sammelbefund aufgebläht.

**Fazit Etappe 1:** Die Reviewer ergänzen sich: Neun der fünfzehn bestätigten Befunde fand nur einer, alle drei nur Nr. 1. Ohne GPT wären die zwei Fälle still falscher Daten durchgegangen.

## Etappe 2 (nach #26, `fcc9fa5..e4a1ebf`)

| # | Befund | GPT | Sonnet | DeepSeek | Einordnung |
|---|---|---|---|---|---|
| 1 | Von FMP korrigierter Trade kommt in alter Fassung zurück, sobald sein Meldedatum aus dem 365-Tage-Fenster rückt | KRITISCH | – | – | ✓ KRITISCH, behoben: Jeder vollständige Wochenabruf nach der letzten Lieferung zählt, nicht nur der jüngste. Glossar angepasst. |
| 2 | Meldungsschlüssel mit Sonderzeichen (Feldname von FMP) ergibt 400 und blockiert „Alle als gelesen markieren“ | MITTEL | MITTEL | MITTEL | ✓ MITTEL, behoben: Server nimmt jeden Schlüssel bis 1000 Zeichen. |
| 3 | Array aus Nicht-Objekten gilt als Seite mit leeren Zeilen, Abruf kann vollständig enden | MITTEL | – | MITTEL | ✓ MITTEL, behoben: Das ist jetzt „unerwartetes Format“ (kürzer als vorher). |
| 4 | Schreibende API nimmt `text/plain` von fremden Seiten an | MITTEL | NIEDRIG | – | ✓ MITTEL, behoben: Nur `application/json`, sonst 415. |
| 5 | Schnelles Umschalten „gelesen“ kann beim Server in falscher Reihenfolge ankommen | MITTEL | – | – | ✓ MITTEL, behoben: Die Änderungen laufen nacheinander (`scope`). |
| 6 | Fokus fällt nach „Zur Liste“ (schmale Ansicht) auf `body` | MITTEL | – | – | ✓ MITTEL, behoben, E2E prüft den Fokus. |
| 7 | Lange Wörter (Feldnamen, Links) sprengen die schmale Ansicht von „Meldungen“ | MITTEL | – | – | ✓ MITTEL, behoben: Umbruch einmal am Rahmen statt an zwei Stellen. |
| 8 | Unmögliches Handelsdatum (`2026-02-30`) erscheint als anderes Datum | MITTEL | – | – | ✓ MITTEL, behoben, Test ergänzt. |
| 9 | Zeitfenster-Schutz von „nicht mehr geliefert“ ungetestet (Mutation bleibt grün) | – | MITTEL | – | ✓ MITTEL, im Test zu Nr. 1 enthalten. |
| 10 | Zeitpunkt der Meldung „nicht mehr geliefert“ wandert mit jedem Wochenlauf | – | NIEDRIG | – | ✓ NIEDRIG, mit Nr. 1 behoben (erster Abruf, der ihn vermisste). |
| 11 | Formatfehler im Prüfabruf gilt als Verschiebung, Lauf endet vollständig | HOCH | – | – | ✗ Der Fehler löst einen neuen Versuch aus, angenommen werden nur Daten eines stabilen Versuchs; nichts ist falsch. |
| 12 | Prüfabruf nach 6 Stunden und 1 Minute wird noch angenommen | MITTEL | – | – | ✗ So vereinbart: Die Frist begrenzt den Start neuer Versuche, die Daten sind stabil. |
| 13 | Teilweise vollständiger Wochenabruf entfernt in der anderen Kammer | MITTEL | – | – | ✗ In Decision.md je Kammer entschieden; ein vollständiger Abruf einer Kammer belegt ihre Lücken allein. |
| 14 | Fehler beim Aufräumen nach dem Veröffentlichen ergibt falsche Neubau-Meldung | MITTEL | – | – | ✗ Setzt ein von Hand angelegtes Verzeichnis voraus, das der Job nie erzeugt. |
| 15 | Schlüssel `abruf-unvollstaendig` je Lauf statt über Läufe stabil | – | NIEDRIG | – | ✗ Bewusst entschieden: Jeder gescheiterte Lauf ist ein eigenes Ereignis. |
| 16 | Ohne je einen vollständigen Abruf wird die Anzeige nie rot | – | NIEDRIG | – | ✗ Dokumentiert; die Kopfzeile zeigt „noch keiner“, jeder Lauf meldet sein Problem. |
| 17 | `meldungen` als Pflichtfeld typisiert, Server-Test nur für Bereich `ptr` | – | NIEDRIG | – | ✗ Den Wrapper gibt es erst mit #36; der Bereich `meldung` ist per E2E abgedeckt. |
| 18 | Grund „zeitgrenze erreicht“ in den Meldungstexten unerreichbar | – | – | NIEDRIG | ✗ Der Typ verlangt einen Text je Grund; Entfernen bräuchte einen Cast. |
| 19 | Biome-Warnung `useMathMinMax` | – | – | NIEDRIG | ✗ Fehlalarm auf Datumstexten, `Math.max` wäre falsch; `pnpm check` ist grün. |

**GPT:** Der einzige kritische Fund (Nr. 1) und fünf weitere, die sonst keiner sah, alle im Browser oder mit erfundenen Lieferungen nachgestellt. Dafür vier verworfene Befunde, darunter ein HOCH für ein gewolltes Wiederholen; GPT prüft vereinbarte Entscheidungen in Decision.md zu wenig gegen.

**Sonnet:** Plantreu und sauber belegt: Die Testlücke hat Sonnet per Mutation bewiesen, und der Bericht nennt auch, was geprüft und in Ordnung war. Drei Punkte waren dokumentierte Entscheidungen, und die offene Schreib-API stufte Sonnet zu niedrig ein.

**DeepSeek:** Vier knappe Befunde, die zwei mittleren davon richtig und mit Nachstellung. Eigenes hat DeepSeek diesmal nicht gefunden, die beiden niedrigen Punkte waren Kosmetik ohne Fehler.

**Fazit Etappe 2:** Wieder ergänzen sich die drei: Sieben der zehn bestätigten Befunde fand nur einer, der kritische nur GPT. Nur Nr. 2 fanden alle drei. Ohne GPT wäre ein Fall stiller Falschdaten durchgegangen, ohne Sonnet die Testlücke, die ihn hätte zeigen können.

## Etappe 3 (nach #29, `eff0e3d..8a7afd2`: #27, #35, #28, #36, #32, #30, #29)

| # | Befund | GPT | Sonnet | DeepSeek | Einordnung |
|---|---|---|---|---|---|
| 1 | congress-legislators wird nie geklont, weil `installieren.sh` das Verzeichnis leer anlegt; keine Profile, alle Trades „nicht zugeordnet“ | HOCH | HOCH | HOCH | ✓ HOCH, behoben: Klon an `.git` erkannt, Test legt das Verzeichnis leer an. |
| 2 | Fehler im Wochenjob nach dem Tagesjob bleibt ohne Eintrag und ohne Meldung (Profil-Update nur bei `fetch` abgesichert, `containerProblems` unterdrückt den Abbruch) | MITTEL | MITTEL | MITTEL | ✓ MITTEL, behoben: Profil-Update fängt jeden Fehler ab, „Joblauf abgebrochen“ bei jedem nicht erklärten Exit-Code, SQLite wartet auf Sperren. |
| 3 | Daten-API liefert 503, wenn der Tagesjob das neue Schema veröffentlicht und der Wochenjob danach scheitert | HOCH | – | – | ✓ MITTEL, Ursache mit Nr. 2 behoben; ein echter Absturz meldet weiter „Job mit neuem Image gescheitert“. |
| 4 | Rendite vergleicht verschiedene Zeiträume, wenn der Aktie ein Kurs fehlt | HOCH | – | – | ✓ MITTEL (nur bei Kurslücke), behoben: `^GSPC` von Start- bis Endtag der Aktie, Test ergänzt. |
| 5 | Korrektur „kein Mitglied“ (Vakanz) ist im Zeitstrahl nicht markiert | HOCH | – | – | ✓ HOCH, behoben: Zeitraum mit `seat = null` und Korrektur; Zählung, Mitgliederlisten und Trades lassen ihn aus. |
| 6 | `tailscale serve` scheitert ohne Operator-Recht des Nutzers | HOCH | – | – | ✓ MITTEL (sichtbarer Abbruch, ein Befehl behebt ihn), Voraussetzung in der README. |
| 7 | Kursreihe mischt bereinigte und unbereinigte Kurse nach gescheitertem Vollabruf | MITTEL | – | – | ✗ Setzt voraus, dass FMP genau den abweichenden Tag weglässt; nach einem Split weichen alle Tage im Überlappungsfenster ab. |
| 8 | Abgebrochenes Profil-Update erzeugt beim Wiederholen falsche Austritte und doppelte Versionen | MITTEL | – | MITTEL | ✓ MITTEL, behoben: Änderungen nicht verzeichneter Quellstände werden verworfen und neu abgespielt; der schrittweise Replay-Test simuliert den Abbruch. |
| 9 | Profile aus #27 ohne `mitgliedschaften` brechen den Wochenjob | MITTEL | – | – | ✗ #27 lief nie in Betrieb; Release 1 geht als Ganzes live. |
| 10 | Ersatzhost überschreibt die Sicherung der Nutzerdaten mit einer leeren Datenbank | MITTEL | – | – | ✓ MITTEL (Git-Historie behält die alte), Schritt in der README. |
| 11 | Zwei gleiche fehlerhafte Korrekturen lassen den Neubau der Lesekopie scheitern | MITTEL | – | – | ✓ MITTEL, behoben: Meldungen mit gleichem Schlüssel einmal (`INSERT OR IGNORE`). |
| 12 | Korrekturfenster ab vor Kongressbeginn fällt aus der Lesekopie | MITTEL | – | – | ✓ MITTEL, behoben: Zeiträume prüfen auch den Kongressbeginn. |
| 13 | Antwort ohne Liste von Zeilen bei Kursen (und Klassifikation) wird still verworfen | MITTEL | – | NIEDRIG | ✓ MITTEL (Eintrittsprüfung laut AGENTS.md), behoben: Meldung `unerwartetes-format`. |
| 14 | Personeneintrag mit unlesbarem `end` umgeht die Eintrittsprüfung | MITTEL | – | – | ✗ Spekulativ, congress-legislators liefert Daten nur in diesem Format. |
| 15 | Unmögliches Handelsdatum (`2026-02-30`) liegt im Zeitraum und in der Mitgliedschaft | MITTEL | – | MITTEL | ✓ MITTEL (Decision.md #32 schließt Nicht-Daten aus), behoben in Filter und Lesekopie. |
| 16 | Langes FMP-Feld sprengt die schmale Trade-Seite | MITTEL | – | – | ✓ MITTEL, behoben (Umbruch). |
| 17 | Fokus fällt beim Zurück auf die erste Seite auf `body` | MITTEL | – | – | ✓ MITTEL, behoben. |
| 18 | Textalternative des Kurscharts nennt nicht gezeichnete Marker | MITTEL | – | – | ✓ NIEDRIG, behoben. |
| 19 | Tailnet-Prüfung warnt nicht vor später hinzukommenden Geräten | MITTEL | – | – | ✗ Spekulativ; das Skript prüft den Stand bei der Einrichtung, wie im Ticket verlangt. |
| 20 | Anhaltender FMP-Ausfall verzögert den Lauf um Tage | MITTEL | – | – | ✗ Die Wartezeiten fallen nur an, solange FMP ausfällt; danach läuft der Abruf normal weiter. |
| 21 | Klickreihenfolge der Facetten ändert die URL | NIEDRIG | – | – | ✓ NIEDRIG, behoben: Listen sortiert. |
| 22 | Zweite Biome-Unterdrückung aus #30 nicht im Commit | NIEDRIG | NIEDRIG | – | ✓ NIEDRIG, im Fix-Commit nachgetragen. |
| 23 | Tickerwechsel gelten ohne Datum, ein neu vergebenes Symbol bekäme fremde Kurse | – | MITTEL | – | ✓ MITTEL, offen bis #37: mit echten `symbol-change`-Daten prüfen (Decision.md). |
| 24 | Zeitpunkt der Korrektur-Meldungen wandert mit jedem Neubau | – | NIEDRIG | – | ✓ NIEDRIG, für „aufgehoben“ behoben (Aufhebungsdatum); ein fehlerhafter Eintrag hat keinen stabilen Zeitpunkt. |
| 25 | Zellen der zwei Trade-Tabellen doppelt | – | NIEDRIG | – | ✗ Begründet in Decision.md (#30): Die Trades-Seite gruppiert mit TanStack Table. |
| 26 | Komponenten importieren aus Seiten | – | NIEDRIG | – | ✗ Struktur ohne Folge. |
| 27 | Variable `repo` im Wochenjob verdeckt das Daten-Repo | – | NIEDRIG | – | ✓ NIEDRIG, beim Umbau von Nr. 2 umbenannt. |
| 28 | Test-Bundle (2,8 MB) im Image | – | NIEDRIG | NIEDRIG | ✓ NIEDRIG, `.dockerignore` ergänzt. |
| 29 | Nachgeholter Lauf beim Boot ohne Reihenfolge und Wiederholung | – | NIEDRIG | – | ✗ Scheitern ist sichtbar; die Probe gehört laut Spec zu #37. |
| 30 | `CT_USER_DATA_BACKUP` und `CT_LEGISLATORS_REMOTE` erreichen den Container nicht | – | – | MITTEL | ✗ Der Wrapper legt die Pfade über die Mounts fest; ein Ziel außerhalb wäre im Container nicht erreichbar. Die Variablen gelten für direkte Aufrufe des Images. |
| 31 | `DELETE /api/filter/:id` prüft die ID nicht | – | – | NIEDRIG | ✗ Löscht nur Filter des Nutzers, kein Schaden. |

**GPT:** 22 Befunde, 17 davon bestätigt und elf nur von GPT gefunden, fast alle nachgestellt, im Browser oder mit erfundenen Lieferungen. Drei HOCH waren zu hoch, weil sie nur in Randfällen eintreten. Die fünf verworfenen Befunde setzen Auslöser voraus, die im Betrieb kaum vorkommen.

**Sonnet:** Zehn knappe Befunde mit genauem Ablauf, darunter beide Betriebsfehler (Klon, unsichtbarer Abbruch) samt der Testlücke dahinter. Als einziger sah Sonnet die Tickerwechsel ohne Datum. Drei Strukturpunkte ohne Folge.

**DeepSeek:** Fand Klon, Abbruch und Wiederholung unabhängig und belegte das Handelsdatum treffend mit Decision.md. Nichts allein Gefundenes. Beim Container übersah DeepSeek die Grenze der Mounts, und das stille Kursformat stufte es zu niedrig ein.

**Fazit Etappe 3:** Den Fehler, der den Betrieb ganz verhindert hätte, fanden alle drei, den unsichtbaren Abbruch ebenso. Ohne GPT wären die Vakanz-Markierung, die blockierte Lesekopie und mehrere Fehler in der Oberfläche durchgegangen. Ohne Sonnet hätte niemand die Tickerwechsel ohne Datum gesehen.

