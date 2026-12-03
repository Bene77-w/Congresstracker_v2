# Speicherform für Politikerprofile und Ausschüsse

**Empfehlung.** Eine maßgebliche JSON-Datei je BioGuide-ID behält die Mitgliedschaftsänderungen und den kleinen benötigten Ausschnitt der Personendaten. Ein zentrales JSON-Verzeichnis hält die Ausschussmerkmale je Kongress und Code. Beide speichern aufeinanderfolgende Quellbeobachtungen als Deltas. Eine eigene JSON-Datei hält datierte Handkorrekturen. Das Profil und die Abfrage zum Handelsdatum berechnen ihre Sicht aus diesen Eingaben. Damit bleibt der Nutzerentwurf bei Dateipfad und Anker erhalten, und Quellupdate und Korrektur können unabhängig voneinander laufen.

**Datumsentscheidung für Release 1.** #3 und der ältere Kommentar in #12 verlangen rechtliche Daten. Die spätere Entscheidung in #13 erlaubt den regelmäßigen Vergleich ohne Wechseldatum aus der Quelle. Ich würde dem neueren Beschluss folgen und abgeleitete Stände als **beobachtet** oder **unsicher** ausgeben. Ein Handbeleg kann einen rechtlich belegten Zeitraum setzen. Falls der Match später ein rechtlich exaktes Datum voraussetzt, müssen unbelegte Fälle offenbleiben. Ein automatisches Skript kann zwischen zwei unvollständigen Beobachtungen keine Tagesgenauigkeit garantieren. [#3](https://github.com/Bene77-w/Congresstracker_v2/issues/3#issuecomment-7243651482) · [#12](https://github.com/Bene77-w/Congresstracker_v2/issues/12#issuecomment-7243652026) · [#13](https://github.com/Bene77-w/Congresstracker_v2/issues/13#issuecomment-7264047708)

## Schlüssel

**Person.** Die Library of Congress nutzt `bioguideId` als eindeutigen Personenbezeichner und führt die Kammer in den Amtszeiten. Adam Schiff hat als House-Mitglied und Senator denselben Schlüssel `S001150`. Marlin Stutzman hat unter `S001188` sowohl die Amtszeit bis 2017 als auch die Rückkehr 2025. Das belegt die Stabilität über Kammerwechsel und Wiederwahl in diesen Fällen. Die offiziellen BioGuide-Detailseiten waren im Direktabruf gesperrt. Die Belege für beide Verläufe stammen aus dem damit verlinkten amtlichen House-Verzeichnis. [Library of Congress API](https://github.com/LibraryOfCongress/api.congress.gov/blob/main/Documentation/MemberEndpoint.md#item-level) · [House Schiff](https://history.house.gov/People/Listing/S/SCHIFF,-Adam-%28S001150%29/) · [BioGuide Schiff](https://bioguide.congress.gov/search/bio/S001150) · [House Stutzman](https://history.house.gov/People/Listing/S/STUTZMAN,-Marlin-A--%28S001188%29/) · [BioGuide Stutzman](https://bioguide.congress.gov/search/bio/S001188)

Eine Garantie der Unveränderlichkeit ist daraus nicht ableitbar. congress-legislators dokumentiert frühere doppelte BioGuide-Einträge und nennt die überzähligen IDs in `id.bioguide_previous`. Im historischen Bestand steht etwa Enid Greene Waldholtz unter `G000408` mit früherer ID `W000790`. Das belegt eine Zusammenführung im Datensatz. Wann die alternative Seite bei BioGuide entfernt wurde, ist offen. Die BioGuide-ID eignet sich als Dateianker. Quelle und FMP-Eingang lösen Aliasse vor dem Join auf, bei mehrdeutiger Zuordnung wird gemeldet. Taucht eine explizit belegte neue Primär-ID auf, bleiben alte Datei und Daten erhalten. Eine Weiterleitung ordnet sie der kanonischen Person zu, und die Lesesicht fasst die Fakten zusammen. Gleiche Namen sind kein Identitätsbeleg. [README zum Schlüssel](https://github.com/unitedstates/congress-legislators#data-dictionary) · [Historische Datensätze](https://raw.githubusercontent.com/unitedstates/congress-legislators/main/legislators-historical.yaml) · [House Waldholtz](https://history.house.gov/People/Detail/14082?ret=True)

**Ausschuss.** `thomas_id` ist bei einem Hauptausschuss vierstellig, bei einem Unterausschuss wird der zweistellige String an den Elterncode angehängt. Der House Clerk dokumentiert stabile Codes über kleine Umbenennungen für die aufgelisteten ständigen Hauptausschüsse. Für Select Committees und Unterausschüsse gilt dieser Schutz über Kongresse hinweg nicht. So bleibt `HSED` (`ED00` beim Clerk, `hsed00` bei Congress.gov) bei der Umbenennung von „House Committee on Education and the Workforce“ zu „House Committee on Education and Workforce“ erhalten. `HSED14` (`ED14`) behält hier ebenfalls seinen Namen. Dagegen erscheint der gleichnamige Unterausschuss „National Security, Illicit Finance, and International Financial Institutions“ im alten Verzeichnis unter `HSBA01`, im 119. unter `HSBA10`. Namens- und Codegleichheit allein reichen für eine Zuordnung über Kongresse hinweg nicht aus. [House Clerk, § 3.2](https://clerk.house.gov/member_info/MemberData_UserGuide.pdf#page=7) · [LoC-API](https://github.com/LibraryOfCongress/api.congress.gov/blob/main/Documentation/CommitteeEndpoint.md) · [Quellstand vor Umbenennung](https://raw.githubusercontent.com/unitedstates/congress-legislators/ce2c4664703a734bf5f25e3861a9c90f62bd4bb5/committees-current.yaml) · [Quellstand 119](https://raw.githubusercontent.com/unitedstates/congress-legislators/46b3d1480d8987b31761df9968d67400191e99d7/committees-current.yaml) · [H.Res. 5, § 2(e)](https://www.govinfo.gov/content/pkg/BILLS-119hres5eh/html/BILLS-119hres5eh.htm) · [Clerk ED14](https://clerk.house.gov/committees/ED14) · [Clerk BA10](https://clerk.house.gov/committees/BA10)

Verwende durchgängig `119:HSED` bzw. `119:HSED14`. Innerhalb eines Kongresses bleibt der Schlüssel bei belegter Umbenennung gleich. Bei belegter Neugründung unter wiederverwendetem Code erhält die neue Einheit zusätzlich eine laufende Nummer, z. B. `119:CODE02#2`. Das Verzeichnis führt die Codezuordnung mit Datum. Eine belegte Kontinuität oder Umnummerierung kann eine Verknüpfung bekommen. Der Trade-Join braucht diese Verknüpfung nicht. Elternbeziehungen stehen am Kind und werden für die Gegenrichtung berechnet.

## Speicherentscheidung

| Variante | Platz und Abfrage | Korrektur und Nachvollziehbarkeit |
|---|---|---|
| A · Fortschreiben von Zeiträumen je Person und Ausschuss | Klein. Stichtag ist eine Intervallsuche. Ein Wechsel berührt oft altes Ende und neuen Beginn. | Beim Ändern derselben Intervalle durch Skript und Hand entstehen Überschneidungen und falsche Grenzen. Herkunft und früherer Wert brauchen eigene Felder oder Git-Historie. |
| B · Vollständige Quellstände bei Änderung plus Handfakten | Einfacher Import und genaue Wiedergabe der publizierten Listen. Im Versuch ca. 5,7 MB schon für reduzierte Mitgliedschaftslisten. Zeiträume entstehen durch Vergleichen benachbarter Stände. | Vollständig überprüfbar und mit unabhängigem Handvorrang robust. Wiederholt viele identische Sitze und Metadaten. |
| C · Quellfelder mit eigenen Daten plus Deltas für aktuelle Zustände | Kompakte lokale Kopie der benötigten Amtszeiten, Parteiverläufe und Führungsrollen. Pro Sitz nur Veränderungen. Stichtag ist eine Suche in vorberechneten Verläufen. | Alte Quellwerte, Reichweite und Änderungen bleiben nachvollziehbar. Handkorrekturen bilden eine unabhängige Eingabe. Ein zusätzlicher Leser rekonstruiert die Sicht. |

**C im Detail**

- `data/politicians/<BioGuide-ID>.json` enthält `profile` und `memberships`. `profile` übernimmt nur benötigte Quellfelder, beim Initialimport für jedes Mitglied des 119. auch ohne Trades. Neue Version nur bei fachlich relevanter Änderung. Deren datierte Felder werden direkt abgefragt, einschließlich `party_affiliations` vor `term.party`. `other_names` nutzt man mit den vorhandenen Daten. Fehlt bei einem beobachteten Namenswechsel ein Gültigkeitsdatum, zeigt die Abfrage dessen Genauigkeit an. Die lokale Kopie erlaubt einen Neuaufbau bei Ausfall oder Korrektur der Quelle. Die alten Versionen bleiben als Belege erhalten. Der Wechsel zwischen `current` und `historical` ändert die Identität nicht. [Upstream-Felddefinitionen](https://github.com/unitedstates/congress-legislators#data-dictionary)
- `memberships[committeeKey]` enthält pro Änderung den vollständigen Sitzwert `side`, `rank`, `title`, bei Joint bei Bedarf auch `chamber`. `value: null` ist eine beobachtete Abwesenheit in einer gelieferten Liste. Die Abdeckung entscheidet, ob sie für die Lesesicht belastbar genug ist. Der Originaltitel bleibt erhalten. Der Leser bildet etwa `Chair`, `Chairman` und `Chairwoman` auf `chair` ab, erhält unbekannte Titel und kombiniert die Rolle für die Anzeige mit der Ausschussebene. Rang und Seite werden getrennt von Partei und Caucus geführt. Eine fehlende Rollenbezeichnung wird nicht aus Rang 1 ergänzt. [Upstream-Mitgliedschaftsfelder](https://github.com/unitedstates/congress-legislators#committee-membership-data-dictionary) · [Offene Joint-/Select-Fachregeln](https://github.com/Bene77-w/Congresstracker_v2/issues/14)
- `data/committees.json` enthält je Schlüssel die beobachteten Zustände von Name, Kammer, Ebene und Elterneinheit. Die Upstream-Eigenschaft `type` bezeichnet hier die Kammer. Standing/Select ist eine eigene Klassifikation, die bei fehlender Angabe offenbleibt. Ein verschwundener Code ist eine Beobachtung im Verzeichnis. Eine rechtliche Auflösung oder Neugründung ist eine eigene Aussage mit Beleg. Die Quelle hat bereits inaktive Einheiten über längere Zeit als aktuell geführt. [Upstream-Ausschussfelder](https://github.com/unitedstates/congress-legislators#committees-data-dictionary) · [Upstream #1024](https://github.com/unitedstates/congress-legislators/issues/1024)
- `data/profile-sources.json` referenziert je Datenstrom Quellrevision, Datenstand in US-Ostzeit, Hash und Abdeckung. Jede Änderung trägt nur die interne Referenz `rev`. Abdeckung beginnt pro Roster mit unbekannt. Das Register hält den Start der Abdeckung und spätere Ausnahmen und Wiederfreigaben je betroffener Liste oder Person. Ein isolierter fehlender Roster liefert im betroffenen Fenster weder ein positives noch ein negatives Match, kann aber den letzten bekannten Wert zur Anzeige mitgeben. `data/profile-corrections.json` enthält ausschließlich Handfakten. Sitzzuordnungen liegen einmalig unter der Person. Die Ausschussansicht liest denselben Bestand über einen beim Start erzeugten Rückwärtsindex. Ein lokaler Cache ist optional.

## Aktualisierung und Stichtagsabfrage

1. **Wöchentlich auf dem VPS.** Vorgeschlagen ist ein persistenter Timer mit Wiederholung bei temporärem Fehler. Die vier JSON-Dateien aus #13 am selben aufgelösten Commit des veröffentlichten `gh-pages`-Zweigs lesen. Soweit verfügbar, seit dem letzten erfolgreichen Stand alle neuen relevanten Revisionen in Quellreihenfolge einspielen, damit zwischen zwei Läufen publizierte Zwischenstände erhalten bleiben. Beim Bootstrap dasselbe ab 119 tun. Lücken im veröffentlichten Archiv werden als solche ausgewiesen. Die lokalen YAML-Stände belegen, was rückwirkend sichtbar war, und sind kein zweites Produktionsformat. [Veröffentlichte Daten](https://unitedstates.github.io/congress-legislators/) · [JSON-Dateien im Veröffentlichungszweig](https://github.com/unitedstates/congress-legislators/tree/gh-pages)
2. **Validieren.** HTTP, JSON, Datumsfelder, doppelte Schlüssel, Code und Elternbezug, eindeutige BioGuide-Aliasse, doppelte Sitze und Referenzen prüfen. Unbekannte IDs oder widersprüchliche Einträge melden und den betroffenen Datenabschnitt bis zur Klärung nicht als vollständig auswerten. Bei HTTP-, JSON- oder Schemafehlern den letzten gültigen veröffentlichten Stand behalten. Reihenfolge von Listen, Anschriften und ähnliche ungenutzte Felder erzeugen keine Sitzdeltas. Raw-Hash und Stand halten die Herkunft prüfbar.
3. **Abdeckung ermitteln.** Nach Kongress, Kammer, Ebene und Ausschuss prüfen. Leere oder fehlende Listen sind keine Austritte. Der 4. Januar 2025 hatte null Sitze. Am 4. März waren 16 House-Unterausschüsse befüllt, am 4. April 109. Daher neue Listen einzeln eröffnen und in noch unbesetzten Abschnitten Unbekannt anzeigen. Jede Revision einem Kongress nach belegbarem Quellstand zuordnen. Am 3. Januar beginnt nach der Tageskonvention der neue Kongress, sein Bestand startet unbekannt. Alte Daten werden archiviert und nicht ins neue Mandat fortgeschrieben. Ein unklarer Überhang der Quelle bleibt beim alten Bestand bzw. als unverifiziert gekennzeichnet. Die Verfassung legt den Wechsel auf mittags fest. Ein Trade mit bloßem Tagesdatum am Stichtag hat diese Auflösungsgrenze. [20. Verfassungszusatz](https://www.govinfo.gov/content/pkg/CDOC-117hdoc161/pdf/CDOC-117hdoc161.pdf#page=127) · [House Clerk zur Startlücke](https://clerk.house.gov/member_info/MemberData_UserGuide.pdf#page=6)
4. **Sicherheitsschwellen als Startwerte.** In einem etablierten Abschnitt Rückgang um mindestens 20 % und mindestens 25 Sitze oder Wegfall von mindestens fünf zuvor befüllten Listen als Teilausfall markieren. Auch einen einzelnen neuen leeren Roster als fehlende Abdeckung behandeln. Falls eine weiter amtierende Person auf einmal alle Sitze verliert und vorher mindestens drei hatte, Beobachtungen speichern und negative Aussage für diese Person als verdächtig kennzeichnen. Ein bekannter Parteiwechsel kann den Verlust erklären, legt dessen Datum aber nicht fest. Für fehlende Bereiche die Basis unverändert lassen. Für validierte, aber verdächtige Beobachtungen wie bei Kiley die Nullen speichern, samt Warnstatus bis zur Wiederkehr oder belastbaren Aufklärung. Eine Wiederholung derselben Quelle belegt keine Aufklärung. Die Schwellen sind Annahmen und eignen sich für einen Replay vor der Abnahme. Keine Bewertung als erwiesener Austritt allein aufgrund dieser Heuristik.
5. **Diff schreiben.** Verglichen werden die normalisierten Quellwerte eines befüllten Rosters mit der letzten auswertbaren Liste desselben Ausschusses im selben Kongress. Neue Paare, andere Sitzwerte und explizite Abwesenheit eines zuvor enthaltenen Mitglieds werden als eine Änderung je Paar geschrieben. Metadaten separat gegen die letzte strukturell gültige Verzeichnisbeobachtung vergleichen. Eine Namensänderung ändert Sitzwerte nicht. Ein abwesender Code im befüllten Verzeichnis wird mit `value: null` als fehlend beobachtet und gemeldet. Die Lesesicht hält den letzten bekannten Namen zur Anzeige vor und markiert die Aktivität als ungeklärt. Auflösung ist erst mit datierter Angabe oder Korrektur ableitbar. Bei bestätigter Neugründung erhält die neue Einheit ihre eigene Identität. Eine frühere Zugehörigkeit erzeugt keinen Sitz für sie.
6. **Zeit anwenden.** Bei undatiertem Wechsel gilt der Tag der zugeordneten Quelländerung als vorläufige Grenze, bei bloßem Abruf ohne verlässliche Quellrevision der erste erfolgreiche Abruftag. Metadatenänderung und Mitgliedschaft bekommen ihre jeweiligen Beobachtungsdaten. Mehrere Revisionen desselben Tags bleiben dokumentiert. Die Tagesabfrage verwendet als Konvention die letzte in Quellreihenfolge. Der tatsächliche Wechsel kann früher liegen. Ein explizites Quellgültigkeitsdatum wird als solches gespeichert, mit Referenz auf die Beobachtung. Die Abfrage gibt die Qualität, die letzte belastbare Sichtung und bei verändertem Feld das offene Fenster seit der vorigen Beobachtung zurück. Vor der ersten Abdeckung und in einem erkannten Teilausfall bleibt der betroffene Teil unbekannt. Außerhalb der bestätigten Amtszeit liefert die API keine aktive Zuordnung. Amtszeit-Enden nach Upstream-Semantik lesen, insbesondere letzte Diensttage und überlappende Mittagsgrenzen, statt pauschal einen Tag abzuziehen. [Upstream-Datumssemantik](https://github.com/unitedstates/congress-legislators#data-dictionary)
7. **Handvorrang beim Lesen.** Korrektur für genau einen Sachverhalt und ein halboffenes Intervall `[from, until)`, mit vollständigem Ersatzwert, Beleg und Notiz. Ein manuelles `null` für den ganzen Sitzwert setzt in diesem Fenster explizit Sitz und Rolle auf abwesend. `null` innerhalb eines Ersatzwerts bedeutet, dass Seite, numerischer Rang oder Originaltitel für diesen Beleg unbekannt bzw. nicht angegeben sind. Es braucht keinen zweiten Rolleneintrag und berührt keine anderen Ausschüsse. Offene Intervalle müssen bewusst gesetzt werden. Widersprechen sich zwei aktive Korrekturen desselben Schlüssels, ist eine explizite Ersetzung per `supersedes` erforderlich. Frühere Einträge bleiben lesbar. Die gültige Korrektur überdeckt die Quelle nur im angegebenen Fenster, danach gilt wieder die Quellsicht. Der Import liest Korrekturen höchstens für die Diagnose, nie als Basis für einen Diff, eine Elternzuordnung oder andere Schreiboperationen. Widersprüche je Korrektur und abweichender Quellrevision gebündelt melden. Ein ungültiges Handdokument sperrt die Veröffentlichung dieses Dokuments, die vorige Lesesicht bleibt aktiv.
8. **Veröffentlichen und melden.** Eine Quellrevision idempotent über Strom und Revision/Hash verbuchen. Alle Dateien eines gültigen Laufs in einem Git-Datencommit veröffentlichen, Leser arbeiten mit einem festen Commit. Parallele Änderungen von Hand über dieselbe veröffentlichte Referenz per Vergleich des Vorgänger-Commits absichern und bei Konflikt den Lauf auf neuer Basis wiederholen. Keine Änderungen bei unverändertem Inhalt. Lauf- und Fehlerprotokoll mit betroffenen Abschnitten, geprüftem Stand und Folge für historische Abfragen dauerhaft führen. Fehler und plausibilitätsbedingte Ausfälle per E-Mail an den Nutzer, Wiederholungen in einer Zusammenfassung. Zustellung wiederholen und ausbleibende Läufe separat überwachen. Warnung bei über 90 Tagen ohne neue Membership-Quellrevision als Startschwelle, erfolgreicher HTTP-Abruf setzt deren Alter nicht zurück. Der jährliche Handabgleich entfällt. Zu Kongressbeginn kann derselbe Lauf einen Abdeckungsbericht liefern. [Ausgangswerte zu Aktualität in #13](https://github.com/Bene77-w/Congresstracker_v2/issues/13#issuecomment-7264047708)

Die Lesefunktion `membershipsAt(bioGuideId, tradeDate)` liefert Sitze mit Rolle, Ausschussname am Datum und Herkunft, sowie fehlende oder verdächtige Abdeckung. Eine leere, vollständig abgedeckte Liste ist damit von einem unbekannten Ergebnis unterscheidbar. Sie löst BioGuide-Alias und Kongress intern auf. Der Upstream-Import liefert normalisierte Person-, Metadaten- und Rosterbeobachtungen mit Herkunft und Qualität an denselben Speicherweg. Für #17 kann später ein amtlicher Eingang dieselben Beobachtungen oder belegte Gültigkeitsdaten liefern. Ein Quellenwechsel wird als neue Herkunft vermerkt, die alten Daten bleiben reproduzierbar. [Umstellung in #17](https://github.com/Bene77-w/Congresstracker_v2/issues/17)

## Kevin Kiley und HSED

Dateien und Quellreferenzen sind Auszüge. Die Revisionsnummern sind lokale Beispielwerte. `3` ist Membership am 21. Januar 2025, `10` am 4. April 2025, `23` die zweite Änderung am 25. März 2026, `29` der 15. Juli 2026. `34` bezeichnet den Personenstand vom 2. Dezember 2026, `35` die Ausschussmetadaten vom 21. Januar 2025. Die beiden Revisionen am 25. März müssen in ihrer ursprünglichen Reihenfolge lesbar bleiben. [Personenstand](https://raw.githubusercontent.com/unitedstates/congress-legislators/feb08e19f01fbdb257645874b700e6f5ed24ccec/legislators-current.yaml) · [Ausschussverzeichnis vom 21. Januar](https://raw.githubusercontent.com/unitedstates/congress-legislators/c9550e52aef59e30730188ed6ea53fda9fcb6375/committees-current.yaml)

`data/politicians/K000401.json`

```json
{
  "profile": [
    {
      "rev": 34,
      "value": {
        "name": {"first": "Kevin", "middle": "Patrick", "last": "Kiley", "official_full": "Kevin Kiley"},
        "terms": [
          {
            "type": "rep", "start": "2025-01-03", "end": "2027-01-03", "state": "CA", "district": 3,
            "party": "Independent", "caucus": "Republican",
            "party_affiliations": [
              {"start": "2025-01-03", "end": "2026-03-08", "party": "Republican"},
              {"start": "2026-03-09", "end": "2027-01-03", "party": "Independent", "caucus": "Republican"}
            ]
          }
        ],
        "leadershipRoles": []
      }
    }
  ],
  "memberships": {
    "119:HSED": [
      {"rev": 3, "value": {"side": "majority", "rank": 13, "title": null}},
      {"rev": 23, "value": null},
      {"rev": 29, "value": {"side": "majority", "rank": 13, "title": null}}
    ],
    "119:HSED14": [
      {"rev": 10, "value": {"side": "majority", "rank": 1, "title": "Chairman"}},
      {"rev": 23, "value": null},
      {"rev": 29, "value": {"side": "majority", "rank": 1, "title": "Chairman"}}
    ]
  }
}
```

`data/committees.json`

```json
{
  "119:HSED": [
    {"rev": 35, "value": {"name": "House Committee on Education and Workforce", "chamber": "house", "kind": "committee"}}
  ],
  "119:HSED14": [
    {"rev": 35, "value": {"name": "Early Childhood, Elementary, and Secondary Education", "chamber": "house", "kind": "subcommittee", "parent": "119:HSED"}}
  ]
}
```

`data/profile-sources.json`, ausgewählte Membership-Revisionen. Die auswertbaren Listen werden seither weiter eingelesen. Die beiden Zustandswechsel betreffen nur die negative Aussage über Kiley.

```json
[
  {
    "rev": 23, "stream": "committee-membership-current", "congress": 119,
    "source": "congress-legislators", "commit": "f1166e1120ec37987b27cf77923e7e113838571c",
    "observedOn": "2026-03-25", "suspectPeople": ["K000401"]
  },
  {
    "rev": 29, "stream": "committee-membership-current", "congress": 119,
    "source": "congress-legislators", "commit": "f9e4eda519ccf1a57e3e502555f9b7bd473601d4",
    "observedOn": "2026-07-15", "recoveredPeople": ["K000401"]
  }
]
```

[Lokaler Stand vom 25. März](</tmp/ct-proto/snap/2026-03-25-f1166e1120ec37987b27cf77923e7e113838571c.yaml>) · [Lokaler Stand vom 15. Juli](</tmp/ct-proto/snap/2026-07-15-f9e4eda519ccf1a57e3e502555f9b7bd473601d4.yaml>)

Kileys drei Hauptausschusssitze wurden tatsächlich am **18. März 2026** frei und per H.Res. 1176 am **15. April 2026** neu besetzt. Die Snapshots zeigen das Verschwinden erst am 25. März und die Rückkehr erst am 15. Juli. H.Res. 1176 setzt für `HSED` eine relative Rangfolge nach Julia Letlow fest. Den absoluten Rang und die Seite aus Juli würde ich für den April nicht übernehmen. Für das Unterausschussamt gibt es eigene Belege, darunter das Organisationsdokument im Januar 2025 und die Erklärung zur Rückkehr am 16. April 2026. Die Korrektur für `HSED` bleibt auf diesen Hauptausschuss beschränkt. [Congressional Record zum Austritt](https://www.govinfo.gov/content/pkg/CREC-2026-03-18/pdf/CREC-2026-03-18-house.pdf#page=29) · [H.Res. 1176 zur Wiederbesetzung](https://www.govinfo.gov/content/pkg/BILLS-119hres1176eh/html/BILLS-119hres1176eh.htm) · [Organisationsdokument ED00](https://docs.house.gov/meetings/ED/ED00/20250115/117778/HMTG-119-ED00-20250115-SD003.pdf) · [Kileys Mitteilung](https://kiley.house.gov/posts/congressman-kevin-kiley-restored-to-key-committee-assignments)

`data/profile-corrections.json`, Beispiele für zwei Sitzintervalle und für den früheren Beginn der Ausschussbezeichnung. Eine manuelle Ergänzung anhand öffentlicher Belege ändert die Datenquelle des Skripts nicht.

```json
[
  {
    "id": "kiley-hsed-vacancy",
    "target": {"type": "membership", "person": "K000401", "committee": "119:HSED"},
    "from": "2026-03-18", "until": "2026-04-15", "value": null,
    "evidence": "https://www.govinfo.gov/content/pkg/CREC-2026-03-18/pdf/CREC-2026-03-18-house.pdf#page=29",
    "note": "HSED-Sitz einschließlich etwaiger Rolle vakant."
  },
  {
    "id": "kiley-hsed-reelected",
    "target": {"type": "membership", "person": "K000401", "committee": "119:HSED"},
    "from": "2026-04-15", "until": "2026-07-15",
    "value": {"side": null, "rank": null, "title": null},
    "evidence": "https://www.govinfo.gov/content/pkg/BILLS-119hres1176eh/html/BILLS-119hres1176eh.htm",
    "note": "Sitz wiederbesetzt. H.Res. 1176 nennt nur den relativen Rang."
  },
  {
    "id": "hsed-name-119",
    "target": {"type": "committee", "committee": "119:HSED"},
    "from": "2025-01-03", "until": "2025-01-21",
    "value": {"name": "House Committee on Education and Workforce", "chamber": "house", "kind": "committee"},
    "evidence": "https://www.govinfo.gov/content/pkg/BILLS-119hres5eh/html/BILLS-119hres5eh.htm",
    "note": "§ 2(e) benennt den Hauptausschuss mit Wirksamkeit der House Rules um."
  }
]
```

Am 20. März 2026 liefert der korrigierte Stand für Kiley keinen Sitz in `HSED`, am 20. April den belegten Sitz mit unbekanntem numerischen Rang. Am 15. Juli greift der neue Quellstand mit Rang 13. Die beobachteten Zustände und das Zeitfenster der Abweichung bleiben erhalten. Für `HSED14` bleibt die rekonstruierte Lücke ohne eigenen Handeintrag als unsicher erkennbar.

## Größe über den 119. Kongress

Gemessen als kompaktes UTF-8-JSON, 1 KB = 1.000 Byte. Die 33 lokalen Membership-Stände reichen vom 4. Januar 2025 bis zum 1. Dezember 2026. Die Rechnung vergleicht pro befülltem Ausschuss den jeweils vorigen Roster, einschließlich Änderungen an Rang, Seite und Titel. Leere Listen zählen nicht als Austritt. Für das Verzeichnis wurden zusätzlich die zwölf Änderungen von `committees-current.yaml` im Upstream ausgewertet. Für die Personendaten wurde nur der jüngste Stand mit Amtszeiten im 119. gemessen.

| Ablage | Dateien | Daten |
|---|---:|---:|
| Personen einschließlich früher Ausgeschiedener | 556 bei 539 Datensätzen in `current` | 551 KB, davon 153 KB für die Personendaten und 398 KB für 5.585 Sitzdeltas |
| Ausschussverzeichnis | 1 | 38 KB bei 230 Einheiten im letzten Stand, 236 historischen Schlüsseln und 285 Versionen |
| Quellregister und Handkorrekturen | 2 | geschätzt 10–30 KB bei diesem Umfang, abhängig von Abdeckungslücken und Handeinträgen |
| Zum Vergleich vollständige reduzierte Membership-Stände | bis zu 32 | gemessen 5.717 KB ohne Profile und Ausschussmerkmale |

Richtwert **rund 0,6–0,7 MB** eigener JSON-Daten und ca. 560 Dateien pro diesem Stichprobenumfang. Die Spanne enthält Reserve für weitere Profildeltas, die in der Messung fehlen. Git-Objekte, Dateisystemblöcke und Betriebsprotokolle sind außen vor. Mehrere Kongresse erhöhen die Zahl der Beobachtungen und Ausschussschlüssel, eine wiedergewählte Person behält ihre Datei.

**Abnahmefälle für #12.** Leerer Kongressbeginn und teilweiser Roster lassen frühere Fakten bestehen. Rückkehr nach Dauerlücke und zwei Revisionen am selben Tag sind reproduzierbar. Ein identischer Lauf produziert keine doppelten Deltas. Dieselbe Abfrage funktioniert nach Handkorrektur vor und nach Import. Ein abgebrochener oder konkurrierender Lauf lässt nur vollständige Stände lesbar. Umbenennung hält die Sitze zusammen. Derselbe Unterausschusscode in verschiedenen Kongressen ergibt zwei getrennte Roster.
