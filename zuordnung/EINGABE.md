# Eingabedateien für die Zuordnung

Die Zuordnung braucht je Kongress drei JSON-Dateien. Recherche und Jurisdiction-Texte müssen vorher fertig sein. Muster zum Kopieren liegen in [vorlagen](vorlagen), geprüft wird gegen [eingabe.ts](eingabe.ts).

Jede Datei beginnt mit `art` (`jurisdiction`, `recherche` oder `industries`), `kongress` (Zahl) und `stand` (`JJJJ-MM-TT`).

## Jurisdiction-Texte: [jurisdiction.json](vorlagen/jurisdiction.json)

Diese Datei legt fest, welche Ausschüsse es gibt. Zugeordnet werden alle Unterausschüsse und die Ausschüsse ohne Unterausschüsse.

| Feld je Ausschuss | Pflicht | Inhalt |
|---|---|---|
| `code` | ja | `HSBA`, bei Unterausschüssen `HSBA20` |
| `name` | ja | amtlicher Name |
| `text` | ja | amtlicher Wortlaut der Zuständigkeit im Original, sonst `null` |
| `url` | ja | Quelle des Wortlauts, sonst `null` |
| `hinweis` | nein | Einschränkung, etwa „nur Name bekannt“ |
| `unterausschuesse` | nein | Liste mit denselben Feldern |

## Recherche: [recherche.json](vorlagen/recherche.json)

Woran die Ausschüsse gearbeitet haben. Vorgänge eines Hauptausschusses dienen seinen Unterausschüssen als Kontext.

| Feld je Ausschuss | Pflicht | Inhalt |
|---|---|---|
| `code` | ja | wie in den Jurisdiction-Texten |
| `kurzfassung` | nein | Überblick in wenigen Sätzen |
| `vorgaenge` | ja | Gesetze, Anhörungen, Untersuchungen; darf leer sein |
| `luecken` | nein | was die Recherche nicht klären konnte |

| Feld je Vorgang | Pflicht | Inhalt |
|---|---|---|
| `titel` | ja | Name des Gesetzes, der Anhörung oder der Untersuchung |
| `stand` | nein | wie weit der Vorgang ist |
| `wirkung` | ja | wie er auf wen wirkt, in Worten und ohne Industry-Namen |
| `belege` | ja | mindestens einer, je `datum`, `inhalt`, `url`, wahlweise wörtliches `zitat` |

Kurse, Trades, Renditen und Vorschläge für Industries gehören nicht hinein. Unbekannte Felder werden ignoriert.

## Industries: [industries.json](vorlagen/industries.json)

Die Liste der Industries der Sektor-Quelle mit ihren Originalnamen. Bei FMP liefert sie der Endpunkt `available-industries`.
