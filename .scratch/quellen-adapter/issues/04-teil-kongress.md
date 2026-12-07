# 04: Teil Kongress hinter Adapter

Status: erledigt (Review 2 offen)
Blockiert durch: 01

**Was gebaut wird:** Die Kongress-Quelle liefert Momentaufnahmen (Quellstände) mit ID und Zeitpunkt: Personen, Ausschüsse und Sitze mit Originaltitel, Schlüssel fehlerhafter Einträge (deren letzter Stand geschützt bleibt) und ob ein Bereich fehlt oder unlesbar ist. congress-legislators liefert je Commit eine Momentaufnahme wie heute, samt Hash über die Git-Blobs; das YAML-Eingangsschema liegt im Adapter, das gespeicherte Profil-, Ausschuss- und Sitzformat ist ein neutraler Typ. Die Liste der verarbeiteten Quellstände führt die Quelle mit (bestehende Einträge gehören zu congress-legislators), neue Änderungen verweisen auf `<quelle>:<stand-id>`, alte Commit-Verweise bleiben lesbar. Wechsel, Korrekturen, Rollen aus Titeln mit Meldung bei unbekanntem Titel, leer gewordene Liste, 90 Tage ohne neuen Stand und die Aufbauphase (wenn der Adapter sie erklärt) bleiben Kernregeln. Ein Sitz gilt als geändert, wenn sich Seite, Rang oder Rolle ändern; Titelvarianten derselben Rolle ändern nichts und beenden keine Korrektur. Wird die Kongress-Quelle gewechselt, liefert die neue nur ihren aktuellen Stand; der Kern vergleicht ihn mit dem gespeicherten Stand, erfasst Unterschiede ab dem Zeitpunkt der Momentaufnahme und meldet einmal die Zahl der geänderten Personen und Sitze.

- [x] Profil-Replay mit der CC0-Fixture (ein Lauf gegen schrittweise, Wiederanlauf nach Abbruch) bleibt grün.
- [x] Bestehende Profil- und Mitgliedschaftstests bleiben fachlich grün; gespeicherte Profile, Korrekturen und Rohdaten werden nicht umgeschrieben.
- [x] „Chairman“ statt „Chair“ ergibt keine Änderung und beendet keine Korrektur (Test).
- [ ] Danach **Review 2** (siehe Übersicht).
