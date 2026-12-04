# Architekturentscheidungen

## Politikerprofile speichern Änderungen, Zeiträume werden berechnet

Fortgeschriebene Zeiträume erzeugten im Prototyp Fehler, wenn Abgleich und Handkorrektur nacheinander denselben Zeitraum änderten. Die Profil-JSONs speichern deshalb nur Änderungen je Quellstand, Korrekturen liegen getrennt als Zeitfenster, und Zeiträume entstehen erst beim Lesen. Folge: Ein Rebuild spielt alle Quellstände neu ab und muss dasselbe Ergebnis liefern ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/12)).

## Quelle ist das YAML in congress-legislators `main`, nicht das JSON in `gh-pages`

Das JSON in `gh-pages` wird per CI gebaut und hat Lücken (seit 2025 fehlen 4 von 33 Ständen der Mitgliedschaften und 28 von 80 der Mitglieder). Das Skript liest daher das YAML aus `main` über eine lokale Git-Kopie und verarbeitet jeden Commit; eigene Dateien bleiben JSON.

## FMP-Antworten werden unverändert gespeichert, alles andere daraus berechnet

FMP liefert keine Historie zurückliegender Stände, und ein erneuter Abruf ergibt nicht zwingend dasselbe Ergebnis. Jede Antwort wird deshalb mit Abrufdatum unverändert abgelegt, und ein Rebuild arbeitet nur damit ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/5)).

## Trade-ID ist ein Hash über Meldung, feste Feldliste und laufende Nummer

FMP vergibt keine Trade-ID, und gleiche Käufe am selben Tag stehen als identische Zeilen in derselben Meldung. Die ID sind die ersten 16 Hex-Zeichen eines SHA-256 über `link`, eine feste Liste der FMP-Felder je Kammer (Werte unverändert, fehlende Felder `null`) und eine laufende Nummer für identische Zeilen ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/5)). Die feste Liste statt „aller gelieferten Felder“ verhindert, dass ein neues FMP-Feld alle IDs auf einmal ändert ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/7)).

## TypeScript für Backend, Jobs und Frontend

Das Dashboard nach Variante D braucht ohnehin ein echtes Frontend in TypeScript. Wir schreiben deshalb auch Abruf, Profil-Update und Server in TypeScript statt Python wie in v1: eine Toolchain, ein Prüfskript und Typen, die Backend und Frontend teilen. Pythons Stärke in der Datenanalyse fällt bei der kleinen Datenmenge und einfachen Renditerechnungen nicht ins Gewicht ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/7)).

## Lesekopie wird neu gebaut statt migriert, Nutzerdaten liegen getrennt

Abfragen brauchen eine Datenbank, die Rohdaten sollen aber unverändert und per Git gesichert bleiben. Die Lesekopie ist deshalb eine SQLite-Datei, die nach jedem Lauf vollständig aus Rohdaten und Profilen neu gebaut und unter eigenem Dateinamen veröffentlicht wird; Schemaänderungen brauchen keine Migration. Was sich nicht neu bauen lässt, die Nutzerdaten, liegt in einer eigenen SQLite-Datei mit einer festen Tabelle `(user_id, art, schlüssel, wert)` ([Ticket](https://github.com/Bene77-w/Congresstracker_v2/issues/7)).
