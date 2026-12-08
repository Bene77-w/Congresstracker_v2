# 05: Quellen sichtbar machen und Wochenjob bei Wechsel

Status: erledigt
Blockiert durch: 02, 03, 04

**Was gebaut wird:** Die Lesekopie speichert die Quelle je Teil, die Statusleiste zeigt sie. „Letzter vollständiger Abruf“ und die Überfälligkeit beziehen sich auf die Trade-Quelle der angezeigten Lesekopie. Texte und Meldungen nennen die tatsächliche Quelle statt „FMP“ (Hinweise zu fehlenden Kursen und fehlender Klassifikation, Meldungstexte der Adapter). Der Wochenjob ist zusätzlich fällig, wenn Kongress- oder Sektor-Quelle von der des letzten erfolgreichen Wochenlaufs abweicht.

- [x] Servertest: letzter vollständiger Abruf nur aus Läufen der Trade-Quelle der Lesekopie; alte Job-Status-Einträge zählen als FMP.
- [x] Job-Test: Wochenjob nach Wechsel der Kongress- oder Sektor-Quelle fällig.
- [x] dependency-cruiser verhindert, dass der Kern einen Adapter importiert; Adapter nutzen nur `shared` und Hilfen des Kerns, keine anderen Adapter (aus 01 hierher verschoben, weil erst nach 02 bis 04 alle Teile sauber getrennt sind).
- [x] E2E: Statusleiste mit den Quellen je Teil; Hinweise nennen die Quelle.

Aus Review 1 übernommen:

- [x] `sourcesOf` (alte Job-Status-Einträge ohne `quellen`) mit Test nutzen, wenn „letzter vollständiger Abruf“ nach Trade-Quelle filtert; den doppelten Standard in `SOURCES_BEFORE_SELECTION` begründen oder auflösen.
- [x] Meldungstexte der Eintrittsprüfung (`entry-check.ts`) nennen die Quelle statt fest „FMP“.
