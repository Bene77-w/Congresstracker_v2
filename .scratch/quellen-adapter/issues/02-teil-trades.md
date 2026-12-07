# 02: Teil Trades: neutraler Trade mit einheitlichen Werten

Status: erledigt (Review 1 siehe plan.md)
Blockiert durch: 01

**Was gebaut wird:** Die Trade-Quelle liefert über die Schnittstelle Trades je Abruf einer Kammer (Lauf-Art, Zeitgrenze, Zeitpunkt, angenommen, vollständig mit Grund, gültige Trades in Lieferreihenfolge, PTR-Meldungen mit fehlerhaften Zeilen). Der FMP-Adapter übersetzt in einen neutralen Trade mit einheitlichen Werten für Art, Betrag (von/bis), Wertpapierart und Besitzer und behält die Originaltexte; die Trade-ID bildet er wie bisher. Erstabruf, Zuordnung, „nicht zugeordnet“, „nicht mehr geliefert“ und „Abruf unvollständig“ erledigt der Kern für jede Trade-Quelle. Lesekopie und JSON-API führen die neutralen Felder statt der FMP-Feldnamen; das Dashboard zeigt die einheitlichen Werte, die Trade-Seite zusätzlich die Originaltexte. Die Facette „Typ“ hat genau Kauf, Verkauf, Teilverkauf, Tausch und Sonstiges, „Betrag“ die vorkommenden Spannen, „exakter Betrag“ und „ohne Angabe“. Alte Filterwerte in URL, API und gespeicherten Filtern werden übersetzt, die Nutzerdaten nicht umgeschrieben. Anleihen und Optionen bleiben ohne Rendite, auch „Government Securities“.

- [x] Tabellentest der Übersetzung mit allen beobachteten FMP-Werten (Spec, Weitere Hinweise) und Einzelfällen (exakter Betrag, „Over $50,000,000“, „receive“, leere Felder).
- [x] Bestehende Job-Tests: fachliche Assertions unverändert, Trade-IDs und PTR-IDs identisch; technische Erwartungen folgen den neuen Feldern.
- [x] Meldungsschlüssel (`abruf-unvollstaendig`, `nicht-mehr-geliefert`, `nicht-zugeordnet`, `fehlerhafte-zeile`, `neues-feld`, `abruf-frueh-beendet`) bleiben gleich.
- [x] Lesekopie mit neuer Schemaversion, neutrale Spalten und Originaltexte.
- [x] Alte Filterwerte (Typ „Purchase“, Betrag „$1,001 - $15,000“, exakter Betrag, „receive“) in Router, Trade-API und gespeicherten Filtern mit erwarteten Treffermengen getestet.
- [x] Rendite-Regel nutzt nur die einheitliche Wertpapierart.
- [x] E2E: Facetten mit einheitlichen Werten, Trade-Seite mit Originaltexten, gespeicherter Filter mit altem Wert.
- [ ] Danach **Review 1** (siehe Übersicht).
