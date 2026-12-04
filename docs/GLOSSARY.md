# Glossar

## Politikerprofile

**Rolle** ist die Funktion eines Mitglieds in genau einem Ausschuss oder Unterausschuss: `chair`, `vice_chair`, `ranking_member`, `ex_officio` oder `member`. Gespeichert wird der Originaltitel der Quelle (`Chair`, `Chairman`, `Chairwoman` und `Cochairman` werden zu `chair`); ob es eine Rolle im Haupt- oder Unterausschuss ist, ergibt sich aus dem Ausschuss-Code, nicht aus dem Rollennamen.

**Ausschuss-Code** ist der Schlüssel `<Kongress>:<thomas_id>` eines Ausschusses, z. B. `119:HSED` oder für einen Unterausschuss `119:HSED14`. Der Kongress gehört dazu, weil Unterausschuss-Nummern zwischen Kongressen neu vergeben werden.

**Quellstand** ist ein Commit von congress-legislators (`main`), der eine der gelesenen YAML-Dateien ändert. Sein Commit-Datum ist das Datum eines daraus erkannten Wechsels.

**Aufbauphase** sind die ersten 100 Tage eines Kongresses. Eintritte in dieser Phase gelten ab dem 3. Januar oder dem späteren Amtsantritt der Person, weil congress-legislators die Erstbesetzung erst Tage bis Wochen nach dem Beschluss nachträgt.

**Korrektur** ist ein Handeintrag, der für ein Zeitfenster `[von, bis)` den vollständigen Wert einer Mitgliedschaft festlegt und dort Vorrang vor der Quelle hat, bis ein neuer Quellstand genau diese Mitgliedschaft auf einen anderen Wert ändert. Er ändert keine gespeicherten Quellstände; sein wirksames Ende wird beim Lesen berechnet.
