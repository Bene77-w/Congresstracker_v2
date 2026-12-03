# Auftrag: Speicherform der Politikerprofile (Congresstracker v2)

Du entwirfst unabhängig eine Lösung. Nur lesen und analysieren, nichts im Repo ändern, nichts committen. Antwort auf Deutsch.

## Kontext
- Repo: /home/bene/Nextcloud/Projekte/bmb_trdprg/Congresstracker_v2 (README.md, AGENTS.md lesen). Planungsticket: `gh issue view 12` und Karte `gh issue view 1` (Repo Bene77-w/Congresstracker_v2). Quellenwahl: `gh issue view 13`. Vorgaben aus `gh issue view 3`.
- Release 1 ist ein privates Werkzeug: Trades von Kongressmitgliedern (via FMP, mit BioGuide-ID) sollen später mit den Ausschussmitgliedschaften des Politikers **zum Handelsdatum** abgeglichen werden.
- Einzige Quelle der Profile: unitedstates/congress-legislators (CC0): `legislators-current`, `legislators-historical`, `committees-current`, `committee-membership-current` (JSON/YAML/CSV unter https://unitedstates.github.io/congress-legislators/). Die Membership-Datei enthält nur den aktuellen Stand, ohne Datumsangaben. Die Legislators-Dateien enthalten `terms` mit start/end, `party_affiliations` mit Daten, `leadership_roles` mit Daten.
- Material in /tmp/ct-proto/: `snap/` = 33 historische Stände von committee-membership-current.yaml seit 2025-01-01 (aus der Git-Historie; Dateiname `<datum>-<sha>.yaml`), `committees.yaml`, `legislators.yaml` (aktuell), `derive.py` (grobe Ableitung von Ein-/Austritten), `profil.html`/`ausschuss.html` (Wegwerf-Prototyp). Beobachtungen: Stand 2025-01-04 leer (Kongressbeginn), House-Unterausschüsse erst ab 2025-04-04, Kevin Kiley (K000401) fehlt vom 2026-03-25 bis 2026-07-15 in allen Ausschüssen (unklar ob echt), Rollentitel uneinheitlich (`Chair`/`Chairman`). Quelle aktualisiert Ausschüsse im Median alle ~36 Tage.
- Feste Vorgaben: Dateiformat JSON. Eigene Daten sollen **möglichst klein** sein. Nichts wird gelöscht (Verlauf bleibt). Regelmäßiges Update (wöchentlich bis 14-tägig) per Skript, keine Handarbeit im Normalbetrieb; der Nutzer kann Handkorrekturen eintragen, das Skript leitet aus Handeinträgen nichts ab. Jeder Fehler (Abruf, Format) muss den Nutzer erreichen. Ein leerer Ausschussteil zu Kongressbeginn darf keine Mitgliedschaften beenden. Spätere Umstellung auf amtliche Quellen (Issue 17) darf nicht verbaut werden.
- Frühere Prototyp-Reviews fanden Fehler, wenn Abgleich und Handkorrektur nacheinander dieselben gespeicherten Zeiträume verändern.

## Vorschlag des Nutzers (bewerten, verbessern oder begründet ersetzen)
Anker ist die BioGuide-ID. Je Politiker eine Datei; darin Attribute mit Gültigkeitszeitraum (Name, Partei, Parteiamt), danach Ausschussmitgliedschaften mit Ämtern und Gültigkeitszeitraum. Update regelmäßig aus congress-legislators.

## Auch die Ausschussdateien
Dieselbe Frage gilt für das Ausschussverzeichnis: Anker ist der Ausschuss-Code (`thomas_id`, z. B. `HSED`, Unterausschuss `HSED14`). Attribute mit Gültigkeitszeitraum (Name, Kammer, Typ, übergeordneter Ausschuss), Umbenennungen, Auflösung und Neugründung, Unterausschüsse. Sollen die Mitgliedschaften beim Politiker, beim Ausschuss oder an genau einer Stelle stehen (keine Doppelung)? Ist der Code stabil (Umbenennung, Neunummerierung von Unterausschüssen zwischen Kongressen)? Belege mit Quellen, Beispiel `HSED` mit realen Werten.

## Fragen
1. Ist die BioGuide-ID wirklich unveränderlich und eindeutig für jeden Abgeordneten (auch bei Kammerwechsel House→Senate, Wiederwahl nach Pause)? Belege mit Primärquellen (bioguide.congress.gov, congress-legislators README/Issues, Library of Congress). Gab es je Änderungen/Zusammenlegungen?
2. Welche Speicherform hält die eigenen Daten minimal und den Abgleich einfach und robust? Vergleiche mindestens: (a) Nutzer-Vorschlag: Zeiträume je Politikerdatei, vom Update fortgeschrieben; (b) nur Fakten speichern (Quellstände bei Änderung + Handeinträge), Zeiträume berechnet; (c) Hybride, z. B. Attribute, die die Quelle schon mit Daten liefert (Terms, Parteien, Leadership), gar nicht selbst speichern, sondern nur das, was die Quelle vergisst (Ausschussverlauf). Bewerte Größe, Einfachheit, Fehlerklasse „Abgleich vs. Handkorrektur“, Nachvollziehbarkeit, Abfrage „Mitgliedschaften von X am Datum D“.
3. Konkreter Algorithmus des regelmäßigen Updates (Diff gegen letzten Stand, welches Datum bekommt ein Wechsel, Umgang mit leerem/teilweisem Abruf, Plausibilitätsschwellen, Handkorrekturen mit Vorrang ohne Konflikt).
4. JSON-Beispiel der empfohlenen Datei(en) für Kevin Kiley (K000401) mit realen Werten aus /tmp/ct-proto, inkl. einer beispielhaften Handkorrektur.
5. Dieselben Punkte 1–4 für die Ausschussdateien (siehe oben).
6. Größenabschätzung (Dateien, KB) für ~540 Mitglieder und ~230 Ausschüsse/Unterausschüsse über einen Kongress, gemessen oder hochgerechnet aus /tmp/ct-proto.

Belege Aussagen über externe Fakten mit Quelle (URL). Kennzeichne Annahmen. Schreibe das Ergebnis in die Datei, die dein Auftrag nennt, maximal ca. 250 Zeilen, Empfehlung zuerst.
