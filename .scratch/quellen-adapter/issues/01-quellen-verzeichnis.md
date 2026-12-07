# 01: Quellen-Verzeichnis und Auswahl je Teil

Status: erledigt

**Was gebaut wird:** Der Joblauf kennt ein Quellen-Verzeichnis, in dem sich FMP (Trades, Kurse, Sektor) und congress-legislators (Kongress) als Adapter mit Name, Anzeigename, bedienten Teilen und benötigten Zugängen eintragen. Je Teil wählt eine Einstellung die aktive Quelle; ohne Einstellung gelten FMP bzw. congress-legislators, und der Betrieb läuft unverändert weiter. Eine unbekannte Quelle oder eine, die den Teil nicht bedient, bricht den Job vor dem ersten Abruf mit einer Meldung ab (Teil und Wert). Der FMP-Key wird nur gelesen, wenn ein Teil FMP nutzt. Die Rohdaten liegen je Quelle unter einem eigenen Verzeichnis (FMP wie heute). Prefactoring für 02 bis 06: Abruf, Rohdaten und Eintrittsprüfung von FMP und die Git-Kopie von congress-legislators wandern hinter die Adapter, die Eintrittsprüfung wird eine Hilfe des Kerns; fachlich ändert sich nichts. Die Schnittstellen der Teile entstehen hier zunächst als Hülle um den bisherigen Code und erhalten ihre endgültige Form in 02 bis 04; deshalb kommt die Grenze in dependency-cruiser erst mit 05.

- [x] Der Job-Kontext trägt Quellen-Verzeichnis und Auswahl je Teil; Tests nutzen diesen Seam, kein weiterer.
- [x] Einstellungen `CT_QUELLE_TRADES`, `CT_QUELLE_KURSE`, `CT_QUELLE_SEKTOR`, `CT_QUELLE_KONGRESS`; ohne Wert die heutige Quelle. Der Wrapper reicht sie an den Container durch, Installationsskript und README nennen sie.
- [x] Ungültige Auswahl: kein Abruf, keine Lesekopie, Eintrag im Job-Status mit Meldung je ungültigem Teil (Teil und Wert); der Container endet mit Fehler, das Dashboard bleibt beim bisherigen Stand.
- [x] Nur die Zugänge der gewählten Adapter werden initialisiert (FMP-Key nur bei FMP).
- [x] Job-Status-Einträge tragen die Quelle je Teil; ältere Einträge gelten als FMP bzw. congress-legislators.
- [x] Alle bestehenden Job-, Profil- und Server-Tests bleiben fachlich unverändert grün (Trade-IDs, PTR-IDs, Meldungsschlüssel identisch).
