# 06: Erfundener Adapter für alle vier Teile

Status: offen
Blockiert durch: 05

**Was gebaut wird:** Ein erfundener Adapter mit anderem Rohformat bedient in den Tests alle vier Teile und belegt, dass die Schnittstellen nicht nur zu FMP und congress-legislators passen. Er baut die kanonische Meldungs-URL aus einer amtlichen Dokument-ID, übersetzt seine eigenen Schreibweisen und Ticker und legt seine Eingaben unter eigenem Rohdatenverzeichnis ab.

- [ ] Wechsel je Teil per Einstellung; die Lesekopie zeigt nur die Trades der neuen Quelle.
- [ ] Rückwechsel stellt Trades, Kurse und Sektor aus dem alten Bestand wieder her und holt nur Fehlendes nach; Erstabruf je Quelle nach deren eigenen Protokollen.
- [ ] Trades, Kurse und Sektor von verschiedenen Quellen gleichzeitig.
- [ ] Kongress A → B → A mit Anschluss an gespeicherte Profile, ohne Nachspielen der Commits aus der Zeit von B, Wechselmeldung mit Zahl der Personen und Sitze, abgebrochener Lauf nach Wechsel.
- [ ] Ungültige Auswahl bricht vor dem Abruf ab (aus 01) und Wochenjob nach Wechsel fällig (aus 05) auch mit dem erfundenen Adapter.
- [ ] Danach **Final Review** über den Gesamtdiff (siehe Übersicht).
