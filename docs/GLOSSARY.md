# Glossar

## Kongress und Profile

**Abgeordnete** sind alle Mitglieder von House und Senat ab dem 119. Kongress, je mit BioGuide-ID und Profil.

**Mitgliedschaft** ist der Verlauf der Sitze einer Person in genau einem Ausschuss-Code als Zeiträume `[von, bis)`; ein **Sitz** besteht aus Seite, Rang und Originaltitel, `null` heißt kein Mitglied. Ein Zeitraum endet spätestens am Beginn des nächsten Kongresses.

**Rolle** ist die Funktion eines Mitglieds in genau einem Ausschuss oder Unterausschuss: `chair`, `vice_chair`, `ranking_member`, `ex_officio` oder `member`. Gespeichert wird der Originaltitel der Quelle (`Chair`, `Chairman`, `Chairwoman` und `Cochairman` werden zu `chair`); ob es eine Rolle im Haupt- oder Unterausschuss ist, ergibt sich aus dem Ausschuss-Code.

**Ausschuss-Code** ist der Schlüssel `<Kongress>:<thomas_id>`, z. B. `119:HSED` oder für einen Unterausschuss `119:HSED14`, weil Unterausschuss-Nummern zwischen Kongressen neu vergeben werden. Den Kongress ordnet der Kern zu; ins Ausschussverzeichnis kommt ein Code erst, wenn er oder ein Unterausschuss Sitze hat.

**Quellstand** ist eine Momentaufnahme der Kongress-Quelle mit ID und Zeitpunkt, bei congress-legislators ein Commit auf `main`, der eine der gelesenen YAML-Dateien ändert. Sein Zeitpunkt ist das Datum eines daraus erkannten Wechsels.

**Aufbauphase** ist die Zeit von Kongressbeginn (3. Januar) bis zum Übernahme-Stand, in der der Kern weder Ausschüsse noch Sitze übernimmt, weil die Quelle den neuen Kongress erst nach Wochen bis Monaten vollständig führt; eine Meldung sagt es. Sie gilt nur für Kongresse, deren Beginn der Bestand miterlebt (erster Quellstand vor Tag 240).

**Übernahme-Stand** ist der erste Quellstand der Aufbauphase mit einem neuen Abgeordneten (ohne Amtszeit im Vorkongress) und mindestens 90 % der Sitze des letzten nicht leeren Stands vor Kongressbeginn; ab Tag 240 genügt der neue Abgeordnete. Seine Sitze gelten ab Kongressbeginn bzw. späterem Amtsantritt, jede spätere Änderung ab ihrem Commit-Datum.

**Korrektur** ist ein Handeintrag in `profile/korrekturen.json`, der für ein Zeitfenster `[von, bis)` den Sitz einer Mitgliedschaft festlegt und Vorrang hat, bis ein Quellstand mit Commit-Datum nach dem Anlagedatum genau diese Mitgliedschaft auf einen anderen Wert ändert. Gespeicherte Quellstände ändert er nicht.

## Quellen und Jobs

**Teil** ist eine der vier austauschbaren Datenarten: Trades, Kurse (mit Tickerwechseln), Sektor (liefert die Klassifikation) und Kongress. Je Teil ist genau eine **Quelle** aktiv, etwa `fmp` oder `congress-legislators`; Daten mehrerer Quellen werden nie zusammengeführt.

**Adapter** ist der Code unter `src/jobs/adapters/<quelle>/`, der eine Quelle abruft, ihre Rohdaten ablegt und ins neutrale Modell übersetzt. Der **Kern** ist der übrige Job-Code, der für alle Quellen gleich arbeitet.

**Lauf** ist eine Ausführung des Tages- oder Wochenjobs mit eigener Lauf-ID; der **Joblauf** ist der tägliche Start durch den Timer, der in einem Container den Tagesjob und, wenn fällig, danach den Wochenjob ausführt. Der Wrapper trägt den Joblauf als Containerlauf in den Job-Status ein.

**Tagesjob** holt Trades (ein Monat zurück), Tickerwechsel und Kurse; **Wochenjob** holt Trades (365 Tage zurück), Profile und Klassifikation und entfernt als einziger Trades als „nicht mehr geliefert“. Beide bauen am Ende die Lesekopie neu.

**Bestand** sind die Trades mit Meldedatum ab 2025-01-01 und die Abgeordneten ab dem 119. Kongress.

**Meldedatum** ist der Tag der Einreichung einer PTR-Meldung (FMP `disclosureDate`), **Handelsdatum** der Tag des Trades (`transactionDate`, kann Text sein). Abruf und Bestand richten sich nach dem Meldedatum, Ausschüsse, Klassifikation, Tickerwechsel und Rendite nach dem Handelsdatum.

**Zeitgrenze** ist das älteste Meldedatum, bis zu dem ein Trade-Abruf reicht: täglich ein Kalendermonat, wöchentlich 365 Tage, nie vor 2025-01-01, nach einer Lücke (Quellwechsel, Stillstand) ein Monat vor dem letzten vollständigen Abruf. Der **Erstabruf** reicht je Kammer bis 2025-01-01, solange bei der Trade-Quelle kein vollständiger Abruf bis dorthin vorliegt.

**Vollständiger Abruf** ist ein Trade-Abruf einer Kammer, bei dem jede Seite vor der Seitengrenze ankam, jede Antwort das erwartete Format hat, die gültigen Meldedaten nie steigen (sonst „unsortiert“, nichts wird übernommen) und die Zeitgrenze erreicht wurde oder nach Seite 0 eine leere Seite kam („ende der daten“). Einzelne fehlerhafte Zeilen stören nicht; bei „ende der daten“ deckt er nur Meldedaten nach dem ältesten gelieferten ab.

**Letzter vollständiger Abruf** ist das Ende des jüngsten Laufs der Trade-Quelle der Lesekopie, in dem beide Kammern vollständig waren; nach 168 Stunden entsteht eine Meldung.

**Nicht mehr geliefert** ist ein Trade, der in einem vollständigen Wochenabruf nach seiner letzten Lieferung fehlt, obwohl sein Meldedatum im abgedeckten Zeitraum liegt und seine PTR-Meldung in diesem Abruf keine fehlerhaften Zeilen hat. Er verschwindet aus der Lesekopie und steht auf „Meldungen“, bis ein späterer Abruf ihn wieder liefert.

## Wertpapiere

**Tickerwechsel** gilt nur für Trades mit Handelsdatum vor seinem Datum. Ein Trade mit altem Symbol am oder nach dem Wechsel behält sein Symbol, weil es inzwischen einer anderen Firma gehören kann.

**Klassifikation** sind Sektor, Industry, SIC und Kennzeichen (ETF, Fonds, ADR, aktiv gehandelt) eines Wertpapiers, gezeigt im Stand am Handelsdatum.

**Rendite** ist die Kursveränderung vom Schlusskurs am Handelstag (sonst dem letzten davor) bis 30, 90, 180 Tage danach oder bis zum letzten Kurs, neben `^GSPC` im selben Zeitraum und ohne Bewertung. Sie fehlt ohne Symbol, bei Anleihen und Optionen.

## Daten

**Rohdaten** sind die unveränderten Eingaben einer Quelle unter `rohdaten/<quelle>/` im privaten Daten-Repo, bei FMP jede Antwort mit Abrufzeit und HTTP-Status als `jsonl.gz` je Lauf und Endpunkt. Sie werden nie geändert; die von FMP müssen bei Ende des Abos samt Kopien gelöscht werden.

**Neubau** (im Code `rebuild`) erzeugt am Ende jedes Laufs eine neue Lesekopie aus Rohdaten, Profilen und Korrekturen. Scheitert er, bleibt die bisherige aktiv.

**Lesekopie** ist die wegwerfbare SQLite-Datei, aus der das Dashboard liest, mit der Quelle je Teil; sie liegt nicht in Git.

**Nutzerdaten** sind, was ein Nutzer selbst setzt: „gelesen“ und gespeicherte Filter, je `user_id`, in einer eigenen SQLite-Datei.

**Job-Status** ist `job-status/laeufe.jsonl` außerhalb der Lesekopie, mit einem Eintrag je Lauf und je Containerlauf. Das Dashboard liest ihn direkt, damit Fehler auch bei alter Lesekopie sichtbar werden.

## Dashboard

**PTR-Meldung** ist ein Periodic Transaction Report, mit dem ein Mitglied mehrere Trades meldet. Ihre ID ist ein Hash der kanonischen Meldungs-URL (bei FMP `link`), damit „gelesen“ einen Quellwechsel übersteht.

**Neu** heißt im Posteingang und in der Trade-Tabelle: Die PTR-Meldung ist ungelesen.

**Meldung** ist ein Eintrag auf der Seite „Meldungen“: ein Problem (etwa fehlerhafte Zeile, unvollständiger Abruf) oder ein Hinweis (etwa Aufbauphase), mit stabilem Schlüssel. Sie gilt als erledigt, wenn der Nutzer sie als gelesen markiert; Mail gibt es nicht.
