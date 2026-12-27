# Eingabedateien für die Zuordnung

Recherche und Zuständigkeitstexte müssen fertig sein, bevor die Zuordnung startet. Sie kommen als **eine JSON-Datei je Hauptausschuss**, benannt nach seinem Code, etwa `HSBA.json`. Ein Muster zum Kopieren ist [eingabe.beispiel.json](eingabe.beispiel.json), geprüft wird gegen [eingabe.ts](eingabe.ts).

## Aufbau der Datei

| Feld | Pflicht | Inhalt |
|---|---|---|
| `stand` | ja | Datum der Recherche, `JJJJ-MM-TT` |
| `hauptausschuss` | ja | Hat er Unterausschüsse: ein Ausschuss wie unten, er dient nur als Kontext. Sonst nur `code` und `name`. |
| `zuzuordnen` | ja | Liste der Unterausschüsse. Ohne Unterausschüsse steht hier der Hauptausschuss selbst. |
| `ausgelassen` | nein | Unterausschüsse, die nicht zugeordnet werden: `code`, `name`, `befund` (Grund) |

## Ein Ausschuss

| Feld | Pflicht | Inhalt |
|---|---|---|
| `code` | ja | `<Kongress>:<thomas_id>`, etwa `120:HSBA20` |
| `name` | ja | amtlicher Name |
| `zustaendigkeit` | ja | `text` (Wortlaut oder `null`), `herkunft`, `url` (oder `null`), wahlweise `abgleich` |
| `vorgaenge` | ja | Liste, darf leer sein |
| `kurzfassung`, `behoerden`, `offen` | nein | Überblick, beaufsichtigte Behörden, Lücken der Recherche |
| `weitere_belege` | nein | Belege ohne eigenen Vorgang: `titel`, `inhalt`, `zitat`, `url`, wahlweise `unternehmen` |

## Ein Vorgang

| Feld | Pflicht | Inhalt |
|---|---|---|
| `titel` | ja | Name des Gesetzes, der Anhörung oder der Untersuchung |
| `schritte` | ja | mindestens einer, je `datum`, `schritt` (Art), `inhalt`, `url` |
| `stand` | ja | wie weit der Vorgang ist |
| `wirkungsweg` | ja | wodurch er auf Unternehmen wirkt |
| `betroffene` | ja | wen er trifft, in Worten und ohne Industry-Namen |
| `unternehmen` | nein | in der Quelle genannte Unternehmen |
| `ergaenzungen` | nein | `inhalt`, wörtliches `zitat`, `url`, wahlweise `unternehmen` |

Kurse, Trades, Renditen und Vorschläge für Industries gehören nicht hinein. Unbekannte Felder werden ignoriert.
