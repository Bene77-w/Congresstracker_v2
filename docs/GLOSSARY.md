# Glossar

## Kongress und Profile

**Mitgliedschaftsverlauf** ist der Verlauf der Sitze einer Person in genau einem Ausschuss-Code als Zeiträume `[von, bis)`; ein **Sitz** besteht aus Seite, Rang und Originaltitel, `null` heißt kein Mitglied. Ein Zeitraum endet spätestens am Beginn des nächsten Kongresses.

**Rolle** ist die Funktion eines Mitglieds in genau einem Ausschuss oder Unterausschuss: `chair`, `vice_chair`, `ranking_member`, `ex_officio` oder `member`. Gespeichert wird der Originaltitel der Quelle (`Chair`, `Chairman`, `Chairwoman` und `Cochairman` werden zu `chair`); ob es eine Rolle im Haupt- oder Unterausschuss ist, ergibt sich aus dem Ausschuss-Code.

**Ausschuss-Code** ist der Schlüssel `<Kongress>:<thomas_id>`, z. B. `119:HSED` oder für einen Unterausschuss `119:HSED14`, weil Unterausschuss-Nummern zwischen Kongressen neu vergeben werden. Den Kongress ordnet der Kern zu; ins Ausschussverzeichnis kommt ein Code erst, wenn er oder ein Unterausschuss Sitze hat.

**Korrektur** ist ein von Hand gepflegter Sitz oder `null` für eine Person, einen Ausschuss-Code und einen Zeitraum in `profile/korrekturen.json` im Daten-Repo, der dort die Quelle ersetzt. Sie endet vorzeitig, sobald die Quelle genau diese Mitgliedschaft auf einen anderen Wert ändert, und erscheint dann auf „Meldungen“.

**Quellstand** ist eine Momentaufnahme der Kongress-Quelle mit ID und Zeitpunkt, bei congress-legislators ein Commit auf `main`, der eine der gelesenen YAML-Dateien ändert. Sein Zeitpunkt ist das Datum eines daraus erkannten Wechsels.

**Aufbauphase** ist die Zeit von Kongressbeginn (3. Januar) bis zum Übernahme-Stand, in der der Kern weder Ausschüsse noch Sitze übernimmt, weil die Quelle den neuen Kongress erst nach Wochen bis Monaten vollständig führt; eine Meldung sagt es. Sie gilt nur für Kongresse, deren Beginn der Bestand miterlebt (erster Quellstand vor Tag 240).

**Mapping** ordnet einem Ausschuss die Industries zu (in der Regel ein bis zwei, höchstens fünf, oft keine), deren Firmen seine Entscheidungen direkt und spürbar treffen können, mit den Originalnamen der Sektor-Quelle. Nur Unterausschüsse und Ausschüsse ohne Unterausschüsse haben eine Zuordnung; Chair und Ranking Member eines Hauptausschusses erhalten die aller seiner Unterausschüsse. Es gilt für einen Kongress.

**Zuständigkeit** (Jurisdiction) ist der amtliche Text, der die Themen eines Ausschusses festlegt. Sie ist Grundlage des Mappings und nennt keine Industries.

**Fachbezug** hat ein Trade, wenn die Industry des Wertpapiers am Handelsdatum einem Ausschuss zugeordnet ist, dessen Zuordnung an diesem Tag für die Person gilt, über einen eigenen Sitz oder über die Leitung des Hauptausschusses. Er zeigt fachliche Nähe und belegt kein Insiderwissen.

## Quellen und Jobs

**Tagesjob** holt Trades (ein Monat zurück), Tickerwechsel und Kurse; **Wochenjob** holt Trades (365 Tage zurück), Profile und Klassifikation und entfernt als einziger Trades als „nicht mehr geliefert“. Beide bauen am Ende die Lesekopie neu.

**Meldedatum** ist der Tag der Einreichung einer PTR-Meldung (FMP `disclosureDate`), **Handelsdatum** der Tag des Trades (`transactionDate`, kann Text sein). Abruf und Bestand richten sich nach dem Meldedatum, Ausschüsse, Klassifikation, Tickerwechsel und Rendite nach dem Handelsdatum.

**Nicht mehr geliefert** ist ein Trade, der in einem vollständigen Wochenabruf nach seiner letzten Lieferung fehlt, obwohl sein Meldedatum im abgedeckten Zeitraum liegt und seine PTR-Meldung in diesem Abruf keine fehlerhaften Zeilen hat. Er verschwindet aus der Lesekopie, bis ein späterer Abruf ihn wieder liefert; auf „Meldungen“ steht je PTR-Meldung und Wochenabruf ein Eintrag mit allen so entfernten Trades.

## Daten

**Rohdaten** sind die unveränderten Eingaben einer Quelle unter `rohdaten/<quelle>/` im privaten Daten-Repo, bei FMP jede Antwort mit Abrufzeit und HTTP-Status als `jsonl.gz` je Lauf und Endpunkt. Sie werden nie geändert; die von FMP müssen bei Ende des Abos samt Kopien gelöscht werden.

**Nutzerdaten** sind, was ein Nutzer selbst setzt: „gelesen“ und gespeicherte Filter, je `user_id`, in einer eigenen SQLite-Datei.

**Job-Status** ist `job-status/laeufe.jsonl` außerhalb der Lesekopie, mit einem Eintrag je Lauf und je Containerlauf. Das Dashboard liest ihn direkt, damit Fehler auch bei alter Lesekopie sichtbar werden.

## Dashboard

**PTR-Meldung** ist ein Periodic Transaction Report, mit dem ein Mitglied mehrere Trades meldet. Ihre ID ist ein Hash der kanonischen Meldungs-URL (bei FMP `link`), damit „gelesen“ einen Quellwechsel übersteht.

**Meldung** ist ein Eintrag auf der Seite „Meldungen“: ein Problem (etwa fehlerhafte Zeile, unvollständiger Abruf) oder ein Hinweis (etwa Aufbauphase), mit stabilem Schlüssel. Sie gilt als erledigt, wenn der Nutzer sie als gelesen markiert; Mail gibt es nicht.
