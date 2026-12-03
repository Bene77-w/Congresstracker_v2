# Speicherform der Politikerprofile und Ausschussdateien – Lösung (Opus)

## Empfehlung (Kurzfassung)

**Variante (c) als Hybrid auf Faktenbasis (b):** Gespeichert wird nur, was die Quelle vergisst. Zeiträume werden nie gespeichert, sondern bei jedem Lesen berechnet.

1. **Nicht speichern:** Name, Partei (inkl. `party_affiliations`), Amtszeiten, Kammer, Staat/Distrikt, `leadership_roles`. congress-legislators führt sie selbst mit Daten. Das Build liest `legislators-current` und `legislators-historical` direkt.
2. **Speichern, als Quell-Ereignisse nur anhängen:** die beobachteten Änderungen in `committee-membership-current` (Eintritt, Austritt, Titel-, Seiten- oder Rangwechsel), je Politiker in `data/politicians/<BioGuide>.json` unter `quelle`. Das Skript schreibt nur dorthin und verändert nie einen bestehenden Eintrag.
3. **Handeinträge in einer getrennten Liste `hand`** in derselben Datei. Das Skript liest sie, schreibt sie nie. Sie **verweisen** auf Quell-Ereignisse (umdatieren oder verwerfen) oder fügen eigene Ereignisse hinzu. Damit gibt es keinen gespeicherten Zeitraum, den Abgleich und Korrektur nacheinander verändern. Die Fehlerklasse aus den Reviews zu #3 entfällt dadurch grundsätzlich.
4. **Mitgliedschaften stehen genau an einer Stelle**, in den Politikerdateien. Die Ausschussansicht ist ein berechneter Umkehrindex.
5. **Ausschussverzeichnis als eine Datei** `data/committees.json`, gleiches Schema: Quell-Ereignisse für Name, Kammer und Oberausschuss, Auftauchen und Verschwinden je Code, dazu Handeinträge.
6. **Ein Kongress ist eine harte Grenze.** Die Berechnung beendet alle Mitgliedschaften und Unterausschüsse am Kongressende (3. Januar). Ein leerer Ausschussteil zu Kongressbeginn kann deshalb nichts beenden. Codes gelten nur innerhalb eines Kongresses als dieselbe Einheit.
7. **Quellstände statt Abrufdaten:** Das Skript geht die Commits der JSON-Datei im Branch `gh-pages` durch (`committee-membership-current.json` und `committees-current.json`). Datum eines Wechsels ist das Commit-Datum des Quellstands, nicht der Abruftag. Ein ausgefallener Lauf holt so alles nach. Verzeichnis der Stände: `data/sources.json`.

Größe für den 119. Kongress, gemessen an den 33 Ständen: **547 Dateien, 5.573 Ereignisse, rund 450 KB** im lesbaren Format, dazu rund 26 KB für das Ausschussverzeichnis. Die rohen Stände wären 7,6 MB groß (Abschnitt 6).

Der Nutzer-Vorschlag (a) bleibt in Anker und Dateischnitt erhalten (BioGuide, eine Datei je Politiker). Geändert sind zwei Punkte: Attribute mit Datum werden nicht kopiert, und statt Zeiträumen werden Ereignisse gespeichert.

---

## 1. Ist die BioGuide-ID unveränderlich und eindeutig?

**Antwort: praktisch ja, mit einer belegten Ausnahme: Zusammenlegung doppelt vergebener IDs.** Seit den 1990ern ist keine bekannt.

- **congress-legislators README** ([Link](https://github.com/unitedstates/congress-legislators#legislators-file-structure-and-overview)): `bioguide` sei „**the best field to use as a primary key**“. Dazu der Hinweis: „at one time some legislators (women who had changed their name when they got married) had two entries on the bioguide website. Only one bioguide ID is included here.“
- Das Feld `bioguide_previous` beschreibt das README so: „When bioguide.congress.gov mistakenly listed a legislator under multiple IDs … The IDs in this list probably were removed from bioguide.congress.gov but might still be in use in the wild.“
- **Gemessen** in [`legislators-historical.yaml`](https://unitedstates.github.io/congress-legislators/legislators-historical.yaml) und `legislators-current.yaml` (Abruf 2026-12-03): 12.771 Personen, alle IDs 7 Zeichen lang. **Genau 4 Zusammenlegungen**:
  - F000247 ← F000246 (Samuel Foot, 1830er)
  - R000184 ← S000605 (Robert Rhett, 1850er)
  - Y000061 ← L000266 (David Yulee, Namenswechsel von Levy, 1850er)
  - G000408 ← W000790 (Enid Greene Waldholtz, 1995, Namenswechsel)
- **Maintainer-Aussage**, [Issue #938](https://github.com/unitedstates/congress-legislators/issues/938) (2024, dwillis): „there should be no legislators with multiple Bioguide IDs. A handful of folks did previously – usually involving lawmakers who changed their surnames – but those have been resolved“.
- **Kammerwechsel ändert die ID nicht**, belegt an den aktuellen Daten:
  - 44 aktuelle Mitglieder haben Amtszeiten in House und Senate unter einer ID, z. B. S000033 (Sanders, House ab 1991, Senate ab 2007).
  - **Im 119. Kongress selbst:** H001082 (Kevin Hern) ist bis 2026-11-30 `rep` und ab 2026-11-30 `sen`, unter derselben ID (Commit a2f9bfa vom 2026-11-30, „Rep. Hern succeeds Sen. Armstrong“).
- **Wiederwahl nach Pause** behält die ID, z. B. C000127 (Cantwell, House 1993–1995, Senate ab 2001). Bei 19 aktuellen Mitgliedern liegt eine Pause von mehr als 400 Tagen zwischen zwei Amtszeiten.
- Die Library of Congress nutzt die ID als Schlüssel des Mitglieds, sowohl in den congress.gov-URLs (`/member/<name>/C000127`) als auch in der API (`/member/{bioguideId}`, [api.congress.gov-Doku](https://github.com/LibraryOfCongress/api.congress.gov/blob/main/Documentation/MemberEndpoint.md)).
- **Nicht belegt:** Eine amtliche Zusage, dass die ID unveränderlich ist, habe ich nicht gefunden. bioguide.congress.gov sperrt automatische Abrufe (403). Unveränderlichkeit ist deshalb eine **Annahme auf Basis der Praxis**.

**Folgerung für das Skript:**
- Jede vorhandene Profil-ID muss in current ∪ historical vorkommen. Fehlt eine, sucht das Skript sie in `bioguide_previous` und meldet einen **Fehler** mit Vorschlag. Es benennt nichts selbst um.
- Für FMP-Trades wird eine ID aus `bioguide_previous` beim Join auf die neue ID abgebildet.

## 2. Vergleich der Speicherformen

| Kriterium | (a) Zeiträume je Datei, fortgeschrieben | (b) nur Fakten (Rohstände + Hand) | **(c) Hybrid: nur Vergessenes als Ereignisse + Hand** |
|---|---|---|---|
| Größe 119. Kongress | ca. 400–500 KB (Größenordnung wie c) plus Kopien von Name, Partei und Ämtern | 7,6 MB (33 Rohstände, gemessen) | **ca. 450 KB lesbar, 293 KB kompakt, gemessen** |
| Einfachheit des Updates | mittel: Zeiträume finden, schließen, teilen, Handzeiträume respektieren | sehr einfach: Stand ablegen | einfach: Diff → Ereignisse anhängen |
| Abgleich vs. Handkorrektur | **anfällig**: beide ändern dieselben Zeiträume, genau der Befund der Reviews zu #3 | ausgeschlossen | **ausgeschlossen**: getrennte Listen, nur anhängen, Verweise statt Änderungen |
| Nachvollziehbarkeit | Herkunft je Feld nötig, Verlauf nur über Git | vollständig | vollständig: jedes Ereignis hat einen Quellstand, jeder Handeintrag einen Beleg; Git-Diff eines Laufs = neue Zeilen |
| Abfrage „X am Tag D“ | direktes Lesen | ganzen Verlauf falten (langsam) | Falten von rund 10 Ereignissen je Person (Mikrosekunden), im Build als Index |
| Doppelte Datenhaltung | ja (Partei und Ämter kopiert, können abweichen) | nein | nein |
| Umstieg auf amtliche Quellen (#17) | Fortschreibungslogik je Quelle neu | gleiches Schema | gleiches Schema: neues Feld `art` |

(a) scheidet aus, weil es die belegte Fehlerklasse strukturell zulässt und Daten der Quelle doppelt hält. (b) ist korrekt, verletzt aber „möglichst klein“ um den Faktor 20. (c) ist (b) verlustfrei komprimiert, beschränkt auf die genutzten Felder: Aus der Ereignisliste lässt sich jeder Quellstand wiederherstellen.

**Für #17 offen halten:** Jedes Ereignis bekommt implizit `art: "ausschuss"`. Liefern die amtlichen Quellen später Partei oder Ämter ohne Verlauf (z. B. `MemberData.xml`), wandern diese als weitere `art` in dieselbe Liste. Eine Migration ist nicht nötig. Die Codes sind kompatibel: `house_committee_id` entspricht laut README den letzten zwei Buchstaben des `thomas_id`. Für senate.gov-XML gilt: „Currently the same as the thomas_id“ ([README](https://github.com/unitedstates/congress-legislators#committees-current-and-historical)).

## 3. Algorithmus des regelmäßigen Updates (wöchentlich)

**Eingang**
1. Lies die Commits von `gh-pages` für `committee-membership-current.json` und `committees-current.json` seit dem letzten Eintrag in `data/sources.json` (GitHub-API `commits?sha=gh-pages&path=…`). Jeder Commit nennt in der Nachricht den Main-SHA. Belegt: am 2026-12-01 `141c98a` → main `4241e6f`.
2. Fasse mehrere Commits eines Tages zusammen; es zählt der letzte (2026-01-06 hatte 3, 2026-03-25 hatte 2).
3. Verarbeite die Stände chronologisch. Für jeden Stand gilt:
   - Format strikt prüfen: Schema, BioGuide-Format `^[A-Z]\d{6}$`, `party ∈ {majority, minority}`, `rank` ganzzahlig.
   - Jeder Code muss in `committees-current` vorkommen.
   - Jede BioGuide muss in `legislators-current` oder `-historical` vorkommen.
   - Verstößt der Stand dagegen: **Abbruch ohne Schreiben, Fehler an den Nutzer**.

**Diff gegen den letzten verarbeiteten Stand** (im Speicher aus den Ereignissen gefaltet, nicht aus einer Datei):

4. Ein Code mit **fehlender oder leerer Mitgliederliste gilt als „unbekannt“**. Seine bisherigen Mitglieder werden fortgeschrieben, es entsteht kein Austritt, und das Skript gibt einen Hinweis aus. Im Material deckt das ab:
   - 2025-01-04 (Datei `{}`)
   - 2025-01-17 (nur Senate, Senate-Unterausschüsse mit 0 Mitgliedern)
   - die House-Unterausschüsse bis 2025-04-04
5. **Kongresswechsel:** Die Berechnung beendet alle Mitgliedschaften am 3. Januar des ungeraden Jahres (Regel, kein Ereignis). Im neuen Kongress wird die Liste eines Codes **ignoriert**, solange sie als BioGuide-Menge gleich ihrer letzten Liste im alten Kongress ist. Sonst würde ein noch nicht aktualisierter Stand die alten Besetzungen neu eröffnen.
6. Je (BioGuide, Code) entsteht ein Ereignis bei Eintritt, Austritt oder Änderung von **normalisierter Rolle, Seite oder Rang**:
   - Normalisierung: `Chair`, `Chairman`, `Chairwoman` → chair; `Vice Chair…` → vice; `Ranking Member`; `Ex Officio`; `Cochairman`.
   - Gespeichert wird der **Originaltitel**. Ein reiner Wechsel der Schreibweise (`Chair`↔`Chairman`) erzeugt kein Ereignis.
7. **Datum des Ereignisses** (`stand`) ist das Commit-Datum des Quellstands. Das Unsicherheitsfenster reicht vom vorigen Stand (aus `data/sources.json`) bis `stand`. Die Abfrage gibt es mit aus, damit ein Trade im Fenster als „unsicher“ markiert werden kann. Ein rechtliches Datum ist nach #13 nicht nötig; der Nutzer kann es von Hand nachtragen.

**Plausibilität**, kalibriert an den 33 Ständen. Im laufenden Kongress gab es höchstens 23 Austritte und 50 Eintritte je Stand; Rangwechsel bis 287.

8. **Sperre** (nichts schreiben, Fehler melden, Freigabe per `--accept <sha>`), wenn eine dieser Bedingungen zutrifft:
   - mehr als 100 Austritte (rund 2,5 % der etwa 3.900 Sitze)
   - ein Code verliert mehr als die Hälfte seiner Mitglieder
   - ein Code verschwindet aus `committees-current`, ohne dass der Kongress wechselt
9. **Hinweis** ohne Sperre:
   - Ein Mitglied im Amt verliert alle Sitze. Das war bei Kiley echt (siehe 4).
   - Ein Code gilt länger als 120 Tage als unbekannt.
   - Der Quellstand ist älter als 60 Tage; **Fehler** ab 90 Tagen. Gemessen: Median 36,5, Maximum 86.

**Schreiben**
10. Neue Ereignisse an `quelle` der betroffenen Dateien anhängen, eine Zeile je Ereignis, damit ein Lauf als reiner Git-Diff lesbar ist. Danach `data/sources.json` ergänzen (Datum, gh-pages-SHA, main-SHA, Anzahl der Sitze und Codes) und committen.
11. **Handeinträge prüfen** (bei jedem Lauf und im Prüfskript). Folgende Fälle sind ein **Fehler** an den Nutzer:
    - Ein Verweis findet kein Quell-Ereignis.
    - Nach dem Umdatieren entsteht pro Code eine unmögliche Folge, etwa ein Ende vor dem Beginn.
    - Ein Pflichtfeld fehlt.
    - Ein Handeintrag liegt vor Beginn des 119. Kongresses.

    Das Skript ändert `hand` nie.
12. **Fehlerweg:** Exit-Code ≠ 0 und ein Issue im Repo, über `gh issue create` oder ein Update desselben Issues; GitHub schickt dazu eine Mail. *Annahme:* Ausführungsort und Kanal entscheidet #12, der Mechanismus ist austauschbar.

**Berechnung der Zeiträume** (reine Funktion, Kern der Tests):
- Nimm `quelle`, entferne alle Ereignisse mit `verwerfen`, setze für `datum`-Verweise das neue `am`, füge `ereignis`-Einträge hinzu.
- Sortiere nach effektivem Datum; am selben Tag kommt Hand nach Quelle.
- Falte je Code. Die Faltung ist **idempotent**: Ein Eintritt in eine laufende Mitgliedschaft ohne neue Attribute oder ein Austritt aus einer beendeten ist kein Ereignis. Holt die Quelle einen Eintritt nach, den der Nutzer schon eingetragen hat, entsteht kein Konflikt; der frühere Handbeginn bleibt.
- Kappe jeden Zeitraum am Kongressende.

**Vorrang:** Der Handeintrag gewinnt, weil er das Quell-Ereignis per Verweis ersetzt. Gleichzeitig liegt das Quell-Ereignis unverändert daneben, nachvollziehbar und ohne Konflikt.

## 4. Beispiel K000401 (Kevin Kiley), reale Werte

**Fakten zum Beispiel:**
- Partei: Republican bis 2026-03-08, Independent (Caucus Republican) ab 2026-03-09. Kommt **aus der Quelle** (`party_affiliations`) und wird nicht gespeichert.
- Austritt aus allen Ausschüssen: in der Quelle ab dem Stand 2026-03-25. **Er ist echt.** Laut [E&E News, 19.03.2026](https://www.eenews.net/articles/kiley-loses-committee-assignments-after-switching-parties) wurde Kiley „formally removed from his panels Wednesday“, also vermutlich am 2026-03-18 (*Annahme zum Wochentag*).
- Wiederwahl in HSED, HSJU und HSPW durch [H.Res. 1176, 15.04.2026](https://www.govinfo.gov/content/pkg/BILLS-119hres1176eh/xml/BILLS-119hres1176eh.xml). In der Quelle erscheint sie erst am 2026-07-15, also **91 Tage später**.
- HSED14-Vorsitz laut [Pressemitteilung vom 16.04.2026](https://kiley.house.gov/posts/congressman-kevin-kiley-restored-to-key-committee-assignments).
- Die HSPW-Unterausschüsse kehren bis 2026-12-01 nicht zurück.

`data/politicians/K000401.json` (`quelle` vollständig aus den 33 Ständen erzeugt; Titel und Rang real):

```json
{
  "bioguide": "K000401",
  "quelle": [
    {"stand": "2025-01-21", "code": "HSED", "seite": "majority", "rang": 13},
    {"stand": "2025-01-21", "code": "HSJU", "seite": "majority", "rang": 14},
    {"stand": "2025-01-21", "code": "HSPW", "seite": "majority", "rang": 22},
    {"stand": "2025-04-04", "code": "HSED13", "seite": "majority", "rang": 8},
    {"stand": "2025-04-04", "code": "HSED14", "titel": "Chairman", "seite": "majority", "rang": 1},
    {"stand": "2025-04-04", "code": "HSJU03", "seite": "majority", "rang": 6},
    {"stand": "2025-04-04", "code": "HSJU08", "seite": "majority", "rang": 5},
    {"stand": "2025-04-04", "code": "HSPW02", "seite": "majority", "rang": 11},
    {"stand": "2025-04-04", "code": "HSPW12", "seite": "majority", "rang": 17},
    {"stand": "2025-04-04", "code": "HSPW13", "seite": "majority", "rang": 3},
    {"stand": "2026-02-03", "code": "HSPW", "rang": 21},
    {"stand": "2026-02-03", "code": "HSPW02", "rang": 10},
    {"stand": "2026-02-03", "code": "HSPW12", "rang": 16},
    {"stand": "2026-03-25", "code": "HSED", "ende": true},
    {"stand": "2026-03-25", "code": "HSED13", "ende": true},
    {"stand": "2026-03-25", "code": "HSED14", "ende": true},
    {"stand": "2026-03-25", "code": "HSJU", "ende": true},
    {"stand": "2026-03-25", "code": "HSJU03", "ende": true},
    {"stand": "2026-03-25", "code": "HSJU08", "ende": true},
    {"stand": "2026-03-25", "code": "HSPW", "ende": true},
    {"stand": "2026-03-25", "code": "HSPW02", "ende": true},
    {"stand": "2026-03-25", "code": "HSPW12", "ende": true},
    {"stand": "2026-03-25", "code": "HSPW13", "ende": true},
    {"stand": "2026-07-15", "code": "HSED", "seite": "majority", "rang": 13},
    {"stand": "2026-07-15", "code": "HSED13", "seite": "majority", "rang": 8},
    {"stand": "2026-07-15", "code": "HSED14", "titel": "Chairman", "seite": "majority", "rang": 1},
    {"stand": "2026-07-15", "code": "HSJU", "seite": "majority", "rang": 18},
    {"stand": "2026-07-15", "code": "HSPW", "seite": "majority", "rang": 21},
    {"stand": "2026-09-02", "code": "HSJU03", "seite": "majority", "rang": 8},
    {"stand": "2026-09-02", "code": "HSJU08", "seite": "majority", "rang": 6}
  ],
  "hand": [
    {"art": "datum", "stand": "2026-03-25", "codes": ["HSED", "HSED13", "HSED14", "HSJU", "HSJU03", "HSJU08", "HSPW", "HSPW02", "HSPW12", "HSPW13"],
     "am": "2026-03-18", "beleg": "https://www.eenews.net/articles/kiley-loses-committee-assignments-after-switching-parties",
     "notiz": "Austritt nach Parteiwechsel; Tag aus 'Wednesday' im Artikel vom 19.03."},
    {"art": "datum", "stand": "2026-07-15", "codes": ["HSED", "HSJU", "HSPW"], "am": "2026-04-15",
     "beleg": "https://www.govinfo.gov/content/pkg/BILLS-119hres1176eh/xml/BILLS-119hres1176eh.xml", "notiz": "H.Res. 1176"},
    {"art": "datum", "stand": "2026-07-15", "codes": ["HSED14"], "am": "2026-04-16",
     "beleg": "https://kiley.house.gov/posts/congressman-kevin-kiley-restored-to-key-committee-assignments"}
  ]
}
```

**Wirkung der Handeinträge:**
- „Kiley am 2026-05-01“ ergibt jetzt HSED, HSJU, HSPW und HSED14 (Chairman). Ohne Handeintrag wären es keine Mitgliedschaften.
- HSED13 bleibt bis 2026-07-15 offen, weil der Nutzer dafür keinen Beleg eingetragen hat. Das Skript leitet nichts ab.
- HSPW02, HSPW12 und HSPW13 enden am 2026-03-18.
- Pflichtfelder eines Handeintrags: `art`; `stand` und `codes` bei `datum` und `verwerfen`; `am` bei `datum` und `ereignis`; `beleg` oder `notiz`.
- `ereignis` hat dieselben Felder wie ein Quell-Ereignis, plus `am` statt `stand`.

## 5. Ausschussverzeichnis

**Stabilität der Codes (Frage 1 für Ausschüsse):** Der Code eines **Hauptausschusses ist über Umbenennungen und Zuständigkeitswechsel hinweg stabil**. Er bezeichnet einen Platz, nicht ein Thema. Belege aus [`committees-historical.yaml`](https://unitedstates.github.io/congress-legislators/committees-historical.yaml), abgeglichen mit `committees-current`:

- **HSED** heißt laut `names` im 93.–103. Kongress „Education and Labor“, im 104. „Economic and Educational Opportunities“, im 105.–109. „Education and the Workforce“, im 110.–111. „Education and Labor“ und im 112.–115. „Education and the Workforce“. Heute heißt er laut `committees-current` „House Committee on Education and Workforce“, mit `house_committee_id` „ED“. Der Code bleibt überall HSED.
- Ebenso bleiben alle 29 Codes, die in beiden Dateien vorkommen, trotz anderer Namen gleich, z. B.:
  - HSBA: Banking and Currency → Financial Services
  - HSIF: Interstate and Foreign Commerce → Energy and Commerce
  - HSPW: Public Works → Transportation and Infrastructure
  - HSSO: Standards of Official Conduct → Ethics
  - SSHR: Labor and Public Welfare → HELP

**Unterausschuss-Nummern sind nur innerhalb eines Kongresses stabil:**
- Gleiche Nummer, neues Thema: HSED14 hieß im 107.–109. Kongress „Education Reform“, ab dem 110. „Early Childhood, Elementary, and Secondary Education“. HSED13 hieß „21st Century Competitiveness“, dann „Higher Education, Lifelong Learning, and Competitiveness“, heute „Higher Education and Workforce Development“.
- Nummer wiederverwendet: HSED04 „Select Education“ (97.–103.), Pause im 104.–106., wieder ab dem 107., ab dem 110. „Healthy Families and Communities“.
- Thema wandert auf eine neue Nummer: „Labor Standards“ (HSED03, bis 102.) und „Health and Safety“ (HSED05) enden; ab dem 103. gibt es HSED10 „Labor Standards, Occupational Health and Safety“, ab dem 104. „Workforce Protections“.
- **Im 119. Kongress** verschwand in 33 Ständen kein einziger Code. Hinzu kamen nur: Senate am 2025-01-17, House-Hauptausschüsse am 2025-01-21, HSHA am 2025-02-02, die ersten House-Unterausschüsse am 2025-03-04, die übrigen am 2025-04-04, HSQJ am 2025-11-14.
- Das README beschreibt die Nummer als „two-digit code … as it appeared on THOMAS“ und macht keine Zusage zur Stabilität.
- Folgerung: Die **Identität eines Ausschusses ist (Kongress, Code)**. Das Mapping auf Industries in Release 2 wird ohnehin je Kongress erstellt (#1).

**Speicherform:** Eine Datei `data/committees.json` (rund 230 Codes, ca. 26 KB je Kongress gemessen), gleiches Muster wie bei den Politikern:
- Quell-Ereignisse je Code aus dem Diff von `committees-current`: Erscheinen mit Name und Kammer (bei Hauptausschüssen) oder Name und `ober` (bei Unterausschüssen, die Kammer kommt vom Oberausschuss), Namensänderung, Verschwinden (`ende`). Die Existenz wird wie die Mitgliedschaften am Kongressende gekappt.
- Mitgliedschaften stehen nicht hier.
- Typ (standing, select, joint) liefert die Quelle nur als `house`, `senate` oder `joint`. Ein eigener Typ wäre ein Handfeld, Joint- und Select-Ausschüsse klärt #14.
- Das Update läuft im selben Lauf vor den Mitgliedschaften, mit denselben Regeln für Format, Sperre (Verschwinden eines Codes im laufenden Kongress) und Hand.
- Beispiel HSED: Die `stand`-Daten der Hauptausschüsse sind **Annahme**, nämlich der erste Stand des 119. Kongresses, weil die Historie von `committees-current` im Material fehlt. Die Unterausschüsse tauchen real am 2025-04-04 in den Mitgliedschaften auf.

```json
{
  "quelle": [
    {"stand": "2025-01-21", "code": "HSED", "name": "House Committee on Education and Workforce", "kammer": "house"},
    {"stand": "2025-04-04", "code": "HSED02", "name": "Health, Employment, Labor, and Pensions", "ober": "HSED"},
    {"stand": "2025-04-04", "code": "HSED10", "name": "Workforce Protections", "ober": "HSED"},
    {"stand": "2025-04-04", "code": "HSED13", "name": "Higher Education and Workforce Development", "ober": "HSED"},
    {"stand": "2025-04-04", "code": "HSED14", "name": "Early Childhood, Elementary, and Secondary Education", "ober": "HSED"}
  ],
  "hand": [
    {"art": "datum", "stand": "2025-04-04", "codes": ["HSED14"], "am": "2025-02-05",
     "notiz": "BEISPIEL, erfunden: Konstituierung laut Ausschuss-Website; Beleg-URL hier eintragen"}
  ]
}
```

## 6. Größenabschätzung (gemessen)

Simulation über alle 33 Stände (2025-01-04 bis 2026-12-01, fast der ganze 119. Kongress), Regeln wie in Abschnitt 3:

| Inhalt | Dateien | Größe |
|---|---|---|
| Politiker, lesbar (eine Zeile je Ereignis) | 547 | **454 KB** (Ø 830 B, Median kompakt 479 B, Maximum 1,6 KB) |
| dasselbe kompakt | 547 | 293 KB |
| ohne Rang-Ereignisse (1.186 von 5.573 betreffen nur den Rang) | 547 | ca. 214 KB kompakt |
| Ausschussverzeichnis | 1 | ca. 26 KB (230 Codes, 49 Haupt- und 181 Unterausschüsse) |
| `data/sources.json` | 1 | ca. 4 KB (rund 35 Stände) |
| zum Vergleich: Rohstände (b) | 33 | 7,6 MB |

**Hochrechnung:** rund 0,5 MB und 550 Dateien je Kongress. Handeinträge fallen nicht ins Gewicht. Wird der Rang nicht gebraucht (er ist laut README „essentially approximate“), spart das 21 % der Ereignisse. #3 verlangt ihn aber, deshalb bleibt er.

## Annahmen und offene Punkte
- Die `gh-pages`-Commits entsprechen 1:1 den Main-Ständen. Stichprobe: 8 Commits mit Verweis auf Main-SHA. Vor dem Bau ist noch zu prüfen, dass kein Stand fehlt.
- Die Ablösung eines Mitglieds im laufenden Kongress (z. B. Hern → Senate am 2026-11-30) bildet die Quelle als Austritt und Eintritt ab. Das Profil folgt den Terms aus `legislators-*` und wird nicht gespeichert.
- Schwellenwerte (100 Austritte, 50 %, 60/90/120 Tage) sind an 23 Monaten Daten kalibriert. Zu Beginn des 120. Kongresses (2027-01-03) einmal beobachten.
- Mess-Skript: `/tmp/ct-opus/measure.py`, erzeugte Dateien in `/tmp/ct-opus/pol/`.
