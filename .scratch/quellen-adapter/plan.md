# Austauschbare Datenquellen: Tickets

Zerlegung der [Spec: Austauschbare Datenquellen](https://github.com/Bene77-w/Congresstracker_v2/issues/49) mit Skill `to-tickets`, freigegeben vom implementierenden Agenten (Vergleichsversuch, keine Rückfrage). Integrationsbranch `exp/quellen-adapter-tickets`, Ausgangscommit `cf95324`.

| Nr. | Ticket | Blockiert durch |
|---|---|---|
| 01 | Quellen-Verzeichnis und Auswahl je Teil | – |
| 02 | Teil Trades: neutraler Trade mit einheitlichen Werten | 01 |
| 03 | Teile Kurse und Sektor hinter Adaptern | 01 |
| 04 | Teil Kongress hinter Adapter | 01 |
| 05 | Quellen sichtbar machen und Wochenjob bei Wechsel | 02, 03, 04 |
| 06 | Erfundener Adapter für alle vier Teile | 05 |

Frontier: 01, danach 02, 03, 04 (unabhängig, nacheinander umgesetzt), dann 05 und 06.

## Reviews

Reviewer sind native Subagents (Opus, Effort high) mit Skill `agent-review`, Rolle Generalist. Vor jedem Review laufen Lint, Typprüfung und die Tests der berührten Bereiche grün.

- **Review 1 nach 02:** Ausgangscommit bis Stand nach 02. Schwerpunkt: Schnitt zwischen Kern und Adapter, Kompatibilität mit Bestandsdaten (Trade-IDs, PTR-IDs, Meldungsschlüssel, gespeicherte Filter), einheitliche Werte.
- **Review 2 nach 04:** Stand nach 02 bis Stand nach 04. Schwerpunkt: Kurse, Sektor und Kongress, Cursor je Quelle, Anschluss an gespeicherte Profile.
- **Final Review nach 06:** Gesamtdiff vom Ausgangscommit bis zum Endstand, gegen Spec, Tickets und `Decision.md`; vorher `pnpm check` und `pnpm e2e` grün.

## Ergebnisse

- **Review 1** (2026-12-08, über `cf95324..d4b2112`): 6 Befunde, keiner blockierend. Übernommen: Neubau hält nicht mehr alle Trades aller Abrufe im Speicher (Abrufe als Generator), Kern-Hilfe `acceptedRows` ohne FMP-Typ, „Spouse/DC Over $1,000,000“ als offene Klasse, überflüssiges `String.raw`. Nach 05 verschoben: Test und Nutzung von `sourcesOf`, FMP-Texte der Eintrittsprüfung. Nicht übernommen: „–“ statt „ohne Angabe“ beim Besitzer in kompakten Tabellen (dort steht „–“ für jede leere Zelle).
- **Review 2** (2026-12-08, über `3def2e1..d4f08df`): 3 Befunde, keiner blockierend; Kurse und Sektor verhaltensgleich, Kongress im Normalbetrieb und mit Bestandsdaten ohne Befund. Übernommen: Nach einem Wechsel gelten Unterschiede frühestens ab der letzten gespeicherten Änderung (sonst verdeckte ein älterer Stand beim Rückwechsel den Verlauf der anderen Quelle); ein Wechsel trägt den Stand mit Lauf-ID ein (Verweis `<quelle>:<stand>@<lauf>`, Meldung je Lauf), damit derselbe Stand nach einem Rückwechsel eigene Änderungen hat und ein Abbruch sauber neu abgespielt wird. Die Tests dazu stehen mit dem erfundenen Adapter in 06 (dort ergänzt).
- **Final Review** (2026-12-08, über `cf95324..1e5faad`): 4 Befunde, keiner blockierend; Spec vollständig, Bestandsdaten kompatibel. Übernommen: Nach einer Lücke von mehr als einem Monat seit dem letzten vollständigen Abruf einer Kammer bei der Trade-Quelle (Rückwechsel, auch Stillstand des Hosts) reicht der Abruf bis einen Monat vor diesen zurück; Profile und Verzeichnis mit verworfenen Änderungen eines abgebrochenen Laufs werden neu geschrieben; die Wechselmeldung nennt die vorige Quelle beim Anzeigenamen; der Test für Bestandsdaten vor #49 deckt auch das Ausschussverzeichnis ab.
