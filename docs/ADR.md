# Architekturentscheidungen

## Politikerprofile speichern Änderungen, Zeiträume werden berechnet

Fortgeschriebene Zeiträume erzeugten im Prototyp Fehler, wenn Abgleich und Handkorrektur nacheinander denselben Zeitraum änderten. Die Profil-JSONs speichern deshalb nur Änderungen je Quellstand, Korrekturen liegen getrennt als Zeitfenster, und Zeiträume entstehen erst beim Lesen. Folge: Ein Rebuild spielt alle Quellstände neu ab und muss dasselbe Ergebnis liefern ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/12)).

## Quelle ist das YAML in congress-legislators `main`, nicht das JSON in `gh-pages`

Das JSON in `gh-pages` wird per CI gebaut und hat Lücken (seit 2025 fehlen 4 von 33 Ständen der Mitgliedschaften und 28 von 80 der Mitglieder). Das Skript liest daher das YAML aus `main` über eine lokale Git-Kopie und verarbeitet jeden Commit; eigene Dateien bleiben JSON.

## Antworten der Quellen werden unverändert gespeichert, alles andere daraus berechnet

FMP liefert keine Historie zurückliegender Stände, und ein erneuter Abruf ergibt nicht zwingend dasselbe Ergebnis. Jede Antwort wird deshalb mit Abrufdatum unverändert abgelegt, und ein Rebuild arbeitet nur damit; das gilt für jede Quelle, deren Rohdaten getrennt liegen und deren Format der Adapter bestimmt ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/5)).

## Trade-ID ist ein Hash über Meldung, feste Feldliste und laufende Nummer

Die Trade-ID bildet der Adapter je Quelle aus deren Rohfeldern; das Folgende gilt für FMP. FMP vergibt keine Trade-ID, und gleiche Käufe am selben Tag stehen als identische Zeilen in derselben Meldung. Die ID sind die ersten 16 Hex-Zeichen eines SHA-256 über `link`, eine feste Liste der FMP-Felder je Kammer (Werte unverändert, fehlende Felder `null`) und eine laufende Nummer für identische Zeilen ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/5)). Die feste Liste statt „aller gelieferten Felder“ verhindert, dass ein neues FMP-Feld alle IDs auf einmal ändert ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/7)).

## TypeScript für Backend, Jobs und Frontend

Das Dashboard nach Variante D braucht ohnehin ein echtes Frontend in TypeScript. Wir schreiben deshalb auch Abruf, Profil-Update und Server in TypeScript statt Python wie in v1: eine Toolchain, ein Prüfskript und Typen, die Backend und Frontend teilen. Pythons Stärke in der Datenanalyse fällt bei der kleinen Datenmenge und einfachen Renditerechnungen nicht ins Gewicht ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/7)).

## Lesekopie wird neu gebaut statt migriert, Nutzerdaten liegen getrennt

Abfragen brauchen eine Datenbank, die Rohdaten sollen aber unverändert und per Git gesichert bleiben. Die Lesekopie ist deshalb eine SQLite-Datei, die nach jedem Lauf vollständig aus Rohdaten und Profilen neu gebaut und unter eigenem Dateinamen veröffentlicht wird; Schemaänderungen brauchen keine Migration. Was sich nicht neu bauen lässt, die Nutzerdaten, liegt in einer eigenen SQLite-Datei mit einer festen Tabelle `(user_id, art, schlüssel, wert)` ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/7)).

## Kurse kommen aus der splitbereinigten Reihe und werden bei Abweichung neu geladen

Rohpreise würden die Rendite bei jedem Split brechen, und FMP rechnet die bereinigte Reihe nach einem Split rückwirkend neu. Wir nutzen deshalb `historical-price-eod/full` für Wertpapiere und `^GSPC` gleichermaßen, rufen täglich mit sieben Tagen Überlappung ab und laden die ganze Reihe eines Symbols neu, sobald ein Wert im Überlappungsfenster abweicht. Ein abweichender Tagesabruf zählt erst, wenn danach ein Vollabruf gelingt, damit ein gescheiterter Vollabruf nie bereinigte und unbereinigte Kurse mischt ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/18), [Spec](https://github.com/Bene77-w/Congresstracker_v2/issues/20)).

## Release 1 läuft auf einem privaten Host im Tailnet und aktualisiert sich aus GHCR selbst

FMP-Daten und alles daraus Berechnete dürfen niemand außer dem Nutzer erreichen, deshalb läuft Release 1 nicht auf dem öffentlichen VPS, sondern auf `agentbox` und ist nur über `tailscale serve` im Tailnet erreichbar. Das Image entsteht bei jedem Merge auf `main` in GHCR und wird vor dem täglichen Job automatisch gezogen, weil Merges nur mit grüner CI möglich sind und der Normalbetrieb keine Handarbeit braucht; erst baut der Job die Lesekopie im neuen Schema, dann startet das Dashboard neu, und ein Fehlschlag erzeugt eine Meldung statt eines automatischen Rückfalls. Ein Installationsskript richtet jeden Host gleich ein, damit nichts an `agentbox` gebunden ist ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/8)).

## Datenquellen stehen hinter Adaptern, je Teil ist eine Quelle aktiv

Der Nutzer will FMP gegen kostenlose Anbieter und congress-legislators gegen amtliche Quellen tauschen können, ohne Code quer durch Jobs, Lesekopie und Dashboard zu ändern. Deshalb übersetzt je Anbieter ein Adapter in ein neutrales Modell, und Zuordnung, Vollständigkeit, „nicht mehr geliefert“, Kursabgleich, Wechsel und Korrekturen bleiben einmal im Kern; die gespeicherten Formate von Profilen, PTR-ID und FMP-Trade-ID gelten als neutral, damit nichts migriert werden muss. Mehrere Quellen je Teil zusammenzuführen wurde verworfen, weil es Regeln für Konflikte und Duplikate bräuchte ([Spec](https://github.com/Bene77-w/Congresstracker_v2/issues/49)).
