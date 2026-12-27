# Architekturentscheidungen

## TypeScript für Backend, Jobs und Frontend

Das Dashboard braucht ohnehin ein Frontend in TypeScript, deshalb schreiben wir auch Jobs und Server in TypeScript statt Python wie in v1: eine Toolchain, ein Prüfskript und Typen, die Backend und Frontend teilen. Pythons Stärke in der Datenanalyse fällt bei der kleinen Datenmenge und einfachen Renditerechnungen nicht ins Gewicht ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/7)).

## Datenquellen stehen hinter Adaptern, je Teil ist eine Quelle aktiv

FMP und congress-legislators sollen gegen andere Anbieter tauschbar sein, ohne Code quer durch Jobs, Lesekopie und Dashboard zu ändern. Deshalb übersetzt je Anbieter ein Adapter in ein neutrales Modell, und alle fachlichen Regeln bleiben einmal im Kern; gespeicherte Profile, PTR-ID und FMP-Trade-ID gelten als neutral, damit nichts migriert werden muss. Mehrere Quellen je Teil zusammenzuführen wurde verworfen, weil es Regeln für Konflikte und Duplikate bräuchte ([Spec](https://github.com/Bene77-w/Congresstracker_v2/issues/49)).

## Antworten der Quellen werden unverändert gespeichert, alles andere daraus berechnet

FMP liefert keine Historie zurückliegender Stände, und ein erneuter Abruf ergibt nicht zwingend dasselbe Ergebnis. Jede Antwort wird deshalb unverändert und je Quelle getrennt im privaten Daten-Repo abgelegt, und der Neubau arbeitet nur damit, den Profilen und den Korrekturen ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/5)).

## Trade-ID ist ein Hash über Meldung, feste Feldliste und laufende Nummer

FMP vergibt keine Trade-ID, und gleiche Käufe am selben Tag stehen als identische Zeilen in derselben Meldung. Die ID sind deshalb die ersten 16 Hex-Zeichen eines SHA-256 über `link`, eine feste Liste der FMP-Felder je Kammer und eine laufende Nummer für identische Zeilen ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/5)). Die feste Liste statt „aller gelieferten Felder“ verhindert, dass ein neues FMP-Feld alle IDs auf einmal ändert ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/7)).

## Kongressdaten kommen aus dem YAML in congress-legislators `main`, nicht aus dem JSON in `gh-pages`

Das JSON in `gh-pages` wird per CI gebaut und hat Lücken (seit 2025 fehlen 4 von 33 Ständen der Mitgliedschaften und 28 von 80 der Mitglieder). Der Adapter liest deshalb das YAML aus `main` über eine lokale Git-Kopie und verarbeitet jeden ändernden Commit als Quellstand.

## Profile speichern Änderungen, Zeiträume berechnet der Neubau

Fortgeschriebene Zeiträume erzeugten im Prototyp Fehler, wenn Abgleich und Handkorrektur nacheinander denselben Zeitraum änderten. Die Profile speichern deshalb nur Änderungen je Quellstand, Korrekturen liegen getrennt, und erst der Neubau berechnet daraus die Zeiträume, die Server und Dashboard aus der Lesekopie lesen ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/12), #34). Folge: Ein Lauf über alle Quellstände muss dasselbe ergeben wie schrittweise Läufe.

## Lesekopie wird neu gebaut statt migriert, Nutzerdaten liegen getrennt

Abfragen brauchen eine Datenbank, die Rohdaten sollen aber unverändert und per Git gesichert bleiben. Die Lesekopie ist deshalb eine SQLite-Datei, die nach jedem Lauf vollständig neu gebaut und unter eigenem Dateinamen veröffentlicht wird; Schemaänderungen brauchen keine Migration. Die Nutzerdaten lassen sich nicht neu bauen und liegen in einer eigenen SQLite-Datei mit einer festen Tabelle `(user_id, art, schlüssel, wert)` ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/7)).

## Jede Schemaversion der Lesekopie hat einen eigenen Verweis

Nach einem Image-Wechsel baut erst der Job die Lesekopie im neuen Schema, das Dashboard wechselt danach; scheitert der Lauf, muss das alte Dashboard seine Lesekopie behalten. Deshalb zeigt `aktuell-v<n>.json` je Schemaversion auf deren Lesekopie, und fremde Verweise entfallen erst nach 14 Tagen ohne Umschalten (#48).

## Der Server filtert und blättert Trade-Tabelle und Posteingang

Mit dem echten Bestand brauchte die SPA, die alle Trades lud und im Browser filterte, 18 s für `/trades`, am Handy rund 60 s. Deshalb liefert `GET /api/trades` Seiten zu 100 Einträgen mit Zählern über den ganzen Bestand; Filter, Zähler und Gruppen bleiben reine Funktionen in `shared`. Das ersetzt die Vorgabe der Spec, im Browser zu filtern (#44). Der Posteingang blättert ebenso; „Alle als gelesen markieren“ gilt dort für alle Seiten und nur für den angezeigten Stand der Lesekopie, damit keine ungesehene PTR-Meldung als gelesen gilt (#71).

## Trades ohne ID ordnet nur der House-Wahlkreis zu, nie Staat oder Name

FMP liefert manche Trades ohne BioGuide-ID. Wir ordnen sie nur im House über den Wahlkreis zu, wenn ihn am Handels- und am Meldedatum genau dasselbe Profil hält; sonst bleiben sie „nicht zugeordnet“ (#41). Den Senat über den Staat oder Personen über den Namen zuzuordnen wurde verworfen, weil sich zwei Senatoren einen Staat teilen und die Namensfelder schwanken, sodass Trades still der falschen Person zufielen.

## Ein Trade-Abruf deckt nur ab, was er sortiert geliefert hat

FMP bietet keinen Datumsfilter, liefert nach Meldedatum absteigend, und eine leere Seite kann Datenende oder Störung sein. Ein früh endender Abruf deckt für „nicht mehr geliefert“ deshalb nur Meldedaten nach dem ältesten gelieferten ab, und ein Abruf mit Bruch der Sortierung wird ganz verworfen (#54, #57). Jedes Mal alle Seiten bis zur Grenze von FMP zu lesen wurde verworfen: ein Vielfaches an Rohdaten, und auch die 100 Seiten reichen nicht dauerhaft.

## Tickerwechsel gelten nur für Trades vor ihrem Datum

FMP vergibt frei gewordene Symbole neu. Ein Symbol folgt deshalb nur Wechseln nach dem Handelsdatum des Trades, und nach einem Inhaberwechsel lädt der Tagesjob die Kursreihe des Symbols einmal ganz neu (#53). Wechsel ohne Datum anzuwenden gab Trades eines neu vergebenen Symbols fremde Kurse, Sektoren und Renditen.

## Kurse kommen aus der splitbereinigten Reihe und werden bei Abweichung neu geladen

Rohpreise würden die Rendite bei jedem Split brechen, und die bereinigte Reihe wird nach einem Split rückwirkend neu gerechnet. Wir nutzen deshalb die splitbereinigte Reihe (bei FMP `historical-price-eod/full`), rufen täglich mit sieben Tagen Überlappung ab und laden die ganze Reihe neu, sobald ein Schlusskurs im Überlappungsfenster abweicht. Ein abweichender Tagesabruf zählt erst, wenn danach ein Vollabruf gelingt, damit nie bereinigte und unbereinigte Kurse gemischt werden ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/18)).

## Release 1 läuft auf einem privaten Host im Tailnet und aktualisiert sich aus GHCR selbst

FMP-Daten und alles daraus Berechnete darf niemand außer dem Nutzer erreichen, deshalb läuft Release 1 nicht auf dem öffentlichen VPS, sondern auf einem privaten Host, nur im Tailnet erreichbar. Jeder Merge auf `main` baut ein Image in GHCR, das der tägliche Joblauf zieht, weil Merges nur mit grüner CI möglich sind; scheitert der Lauf, bleibt das Dashboard beim alten Image, und es entsteht eine Meldung statt eines automatischen Rückfalls. Ein Installationsskript richtet jeden Host gleich ein ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/8)).

## Das Mapping hängt am Unterausschuss, der Hauptausschuss vererbt es nur an seine Leitung

Alle Mitglieder eines Unterausschusses sitzen auch im Hauptausschuss; eine Zuordnung von Industries oder Sektoren zum Hauptausschuss würde fast jedem Mitglied einen Fachbezug geben und die genauere Zuordnung entwerten. Deshalb werden nur Unterausschüsse und Ausschüsse ohne Unterausschüsse zugeordnet, und nur Chair und Ranking Member des Hauptausschusses erhalten alle Zuordnungen seiner Unterausschüsse. Der Preis: Wer nur im Hauptausschuss sitzt, bekommt nie einen Fachbezug.

## Im Modellvergleich lesen alle Modelle dasselbe, ein Beleg darf aus der Recherche stammen

Codex und OpenCode mischen persönliche Regeldateien des Nutzers in jeden Auftrag und haben keinen Schalter dagegen. Der Vergleich würde sie mitmessen, deshalb blendet `bwrap` sie für den Aufruf aus. Ein eigener Konfigurationsordner mit kopierter Anmeldung wurde verworfen, weil erneuerte Tokens dort verloren gingen. Jede Zuordnung braucht einen wörtlichen Beleg aus den Eingabedateien, auch ein Satz der Recherche genügt: Nur wenige Vorgänge enthalten ein Zitat der Quelle selbst.
