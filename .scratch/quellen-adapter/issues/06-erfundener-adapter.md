# 06: Erfundener Adapter für alle vier Teile

Status: erledigt (Final Review offen)
Blockiert durch: 05

**Was gebaut wird:** Ein erfundener Adapter mit anderem Rohformat bedient in den Tests alle vier Teile und belegt, dass die Schnittstellen nicht nur zu FMP und congress-legislators passen. Er baut die kanonische Meldungs-URL aus einer amtlichen Dokument-ID, übersetzt seine eigenen Schreibweisen und Ticker und legt seine Eingaben unter eigenem Rohdatenverzeichnis ab.

- [x] Wechsel je Teil per Einstellung; die Lesekopie zeigt nur die Trades der neuen Quelle.
- [x] Rückwechsel stellt Trades, Kurse und Sektor aus dem alten Bestand wieder her und holt nur Fehlendes nach; Erstabruf je Quelle nach deren eigenen Protokollen.
- [x] Trades, Kurse und Sektor von verschiedenen Quellen gleichzeitig.
- [x] Kongress A → B → A mit Anschluss an gespeicherte Profile, ohne Nachspielen der Commits aus der Zeit von B, Wechselmeldung mit Zahl der Personen und Sitze, abgebrochener Lauf nach Wechsel.
- [x] Ungültige Auswahl bricht vor dem Abruf ab (aus 01) und Wochenjob nach Wechsel fällig (aus 05) auch mit dem erfundenen Adapter.
Aus Review 2 übernommen:

- [x] Rückwechsel zu einem Stand, der älter ist als die letzte gespeicherte Änderung der anderen Quelle: Unterschiede gelten ab dieser Änderung, die Liste bleibt nach Datum geordnet.
- [x] Rückwechsel zu einem schon verarbeiteten Stand (A(X) → B → A(X), zweimal): je Wechsel eigener Verweis und eigene Meldung; ein Abbruch nach dem Schreiben der Profile wird beim nächsten Lauf verworfen und neu abgespielt.

- [ ] Danach **Final Review** über den Gesamtdiff (siehe Übersicht).
