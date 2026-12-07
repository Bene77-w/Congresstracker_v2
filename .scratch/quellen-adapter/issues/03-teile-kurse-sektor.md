# 03: Teile Kurse und Sektor hinter Adaptern

Status: erledigt
Blockiert durch: 01

**Was gebaut wird:** Die Kurs-Quelle liefert je Symbol eine splitbereinigte Reihe (Vollabruf oder ab einem Datum) und die Tickerwechsel; Vergleich im Überlappungsfenster, Ersetzen einer Reihe, Inhaberwechsel und Auswahl der Symbole liegen im Kern und gelten je Kursquelle. Die Sektor-Quelle liefert je Symbol die Felder der Klassifikation und unterscheidet je Feldgruppe „nicht abgerufen/ausgefallen“ (letzter Stand bleibt) von „abgerufen, leer“ (Wert wird geleert); der Verlauf nur bei Änderung bleibt im Kern. FMP wird zum Adapter für beide Teile. Kurse werden für die Ticker der aktiven Trade-Quelle abgerufen, die Tickerwechsel der Kurs-Quelle gelten für alle Teile.

- [x] Bestehende Kurs- und Klassifikationstests bleiben fachlich unverändert grün.
- [x] Der Kern enthält keine FMP-Endpunkte oder -Feldnamen mehr für Kurse und Sektor.
- [x] `^GSPC` und das heutige Tickerformat gelten als neutral.
