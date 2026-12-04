# Glossar

## Politikerprofile

**Rolle** ist die Funktion eines Mitglieds in genau einem Ausschuss oder Unterausschuss: `chair`, `vice_chair`, `ranking_member`, `ex_officio` oder `member`. Gespeichert wird der Originaltitel der Quelle (`Chair`, `Chairman`, `Chairwoman` und `Cochairman` werden zu `chair`); ob es eine Rolle im Haupt- oder Unterausschuss ist, ergibt sich aus dem Ausschuss-Code, nicht aus dem Rollennamen.

**Ausschuss-Code** ist der Schlüssel `<Kongress>:<thomas_id>` eines Ausschusses, z. B. `119:HSED` oder für einen Unterausschuss `119:HSED14`. Der Kongress gehört dazu, weil Unterausschuss-Nummern zwischen Kongressen neu vergeben werden.

**Quellstand** ist ein Commit von congress-legislators (`main`), der eine der gelesenen YAML-Dateien ändert. Sein Commit-Datum ist das Datum eines daraus erkannten Wechsels.

**Aufbauphase** sind die ersten 100 Tage eines Kongresses. Eintritte in dieser Phase gelten ab dem 3. Januar oder dem späteren Amtsantritt der Person, weil congress-legislators die Erstbesetzung erst Tage bis Wochen nach dem Beschluss nachträgt.

**Korrektur** ist ein Handeintrag, der für ein Zeitfenster `[von, bis)` den vollständigen Wert einer Mitgliedschaft festlegt und dort Vorrang vor der Quelle hat, bis ein neuer Quellstand genau diese Mitgliedschaft auf einen anderen Wert ändert. Er ändert keine gespeicherten Quellstände; sein wirksames Ende wird beim Lesen berechnet.

## Daten und Abruf

**PTR-Meldung** ist ein Periodic Transaction Report, mit dem ein Mitglied mehrere Trades auf einmal meldet. Ihre ID ist ein Hash ihres Links (`link` bei FMP).

**Meldungen** ist die Seite im Dashboard, die alle Probleme sammelt, etwa fehlerhafte Zeilen, unvollständige Abrufe oder nicht mehr gelieferte Trades. Es gibt keine Mail; ein Problem gilt als erledigt, wenn der Nutzer es als gelesen markiert.

**Rohdaten** sind die unveränderten Antworten von FMP mit Abrufzeit und HTTP-Status, auch von fehlgeschlagenen Abrufen, als eine `jsonl.gz` je Abruflauf und Endpunkt im privaten Daten-Repo. Sie werden nie geändert und müssen bei Ende des FMP-Abos samt Kopien gelöscht werden.

**Lesekopie** ist die SQLite-Datei mit Trades, Wertpapieren, Kursen und Meldungen, die nach jedem Lauf vollständig aus Rohdaten und Profil-JSON neu gebaut wird. Sie ist wegwerfbar und liegt nicht in Git.

**Nutzerdaten** sind, was ein Nutzer selbst setzt: „gelesen“ für PTR-Meldungen und Probleme sowie gespeicherte Filter, je `user_id`. Sie lassen sich nicht neu bauen und liegen deshalb in einer eigenen SQLite-Datei.

**Job** ist eine zeitgesteuerte Aufgabe, die startet, arbeitet und sich beendet: der FMP-Abruf mit Neubau der Lesekopie (täglich, wöchentlich mit 365 Tagen Tiefe) und das Profil-Update (wöchentlich). Das Dashboard ist kein Job, es läuft dauerhaft.

**Vollständiger Abruf** ist ein Abruflauf, bei dem jede Seite ankam, jede Antwort das erwartete Format hat und die Zeitgrenze erreicht wurde (täglich ein Monat, wöchentlich 365 Tage zurück). Einzelne fehlerhafte Zeilen machen ihn nicht unvollständig.

**Nicht mehr geliefert** ist ein Trade, der in einem vollständigen Wochenabruf fehlt, obwohl sein Meldedatum in den abgedeckten 365 Tagen liegt. Er wird aus der Lesekopie entfernt und auf „Meldungen“ angezeigt; in den Rohdaten bleibt er erhalten.
