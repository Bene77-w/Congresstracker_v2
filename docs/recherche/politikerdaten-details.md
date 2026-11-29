# Datenquellen für Politikerprofile: Detailberichte

Rohberichte der fünf Recherche-Agents vom 2026-11-28 mit allen Belegen (URLs). Die verständliche Zusammenfassung steht in [politikerdaten.md](politikerdaten.md).

## Teilberichte


### Bereich 1: BioGuide-ID und Stammdaten (Ticket #11)

Stand 2026-11-28. Abrufe mit Standard-curl-UA, keine Browser-Kennungen. Belege sind URLs; „heute geprüft“ = HTTP-Antwort vom 2026-11-28.

#### Quellen

| Quelle | Felder | Lizenz | Abruf heute | Aktualität | Parse-Aufwand | House/Senate | Belege |
|---|---|---|---|---|---|---|---|
| `unitedstates/congress-legislators` (`legislators-current/-historical`.yaml/.json/.csv) | `id.bioguide` („best field to use as a primary key“), `bioguide_previous`, weitere IDs (thomas, lis, govtrack, opensecrets, fec, icpsr, wikidata …), `name` (first/last/official_full), `bio`, `terms[]` (type rep/sen, start, end, state, district/class, party, `how`) | CC0 1.0 | `main`-YAML 200 (raw.githubusercontent.com); JSON auf GitHub Pages 200. Mit curl 539 Einträge (439 House inkl. Delegierte, 100 Senat) | Letzter Commit 2026-11-22 (z. B. Senatswechsel „Moody/Husted“ am 2026-11-14 eingepflegt). Pages-JSON zuletzt gebaut 2026-09-24 (`Last-Modified`) und damit veraltet gegenüber `main`. README: current/historical-Trennung „somewhat arbitrary“, nicht sofort aktualisiert, beide Dateien laden | gering (YAML/JSON, 1 Datei, bekanntes Schema). Frei von Auth | einheitlich; Kammer über `terms[].type`, Senat `class`, House `district` | [README](https://raw.githubusercontent.com/unitedstates/congress-legislators/main/README.md), [LICENSE](https://raw.githubusercontent.com/unitedstates/congress-legislators/main/LICENSE), [YAML](https://raw.githubusercontent.com/unitedstates/congress-legislators/main/legislators-current.yaml), [Commits](https://api.github.com/repos/unitedstates/congress-legislators/commits?per_page=3) |
| House Clerk `MemberData.xml` | `bioguideID`, `statedistrict` (z. B. AK00), `namelist`, first/middle/last/suffix, `official-name`, `party`, `caucus`, `state`, `district`, `elected-date`, `sworn-date`, `prior-congress`, Ausschüsse mit `comcode`/rank/`leadership` | Keine Nutzungsbedingungen gefunden (unbelegt); Clerk-Disclaimer-URL 404 | 200, 557 KB, `text/xml`, ohne Auth. Lesbar per curl | `publish-date` 2026-11-03 (`Last-Modified` gleich). Nur aktuelle Mitglieder je Sitz plus Vakanzen: 441 Sitze, 439 mit BioGuide, 2 leer (FL20, TX23, leere Tags). Ausgeschiedene Mitglieder der 119. fehlen. Aktualisierungsrhythmus nicht dokumentiert (unbelegt) | gering (flaches XML, Leerfelder bei Vakanz beachten). Kein XSD (`MemberData.xsd` 404) | nur House (inkl. 6 Delegierte/Resident Commissioner) | [Datei](https://clerk.house.gov/xml/lists/MemberData.xml) |
| senate.gov `senators_cfm.xml` | `bioguide_id`, `last_name`, `first_name`, `party`, `state`, `class`, `member_full` (z. B. „Alsobrooks (D-MD)“), Adresse, Website | Keine Bedingungen gefunden (unbelegt); Regierungswerk vermutet, nicht belegt | 200 ohne Auth, 52 KB (Altbestand meldete 403: heute nicht reproduziert). 100 Einträge, alle 100 mit BioGuide | `Last-Modified` 2026-11-18, enthält neuen Senator Armstrong (OK). Nur aktuelle Senatoren. Wechselrhythmus unbelegt | sehr gering (flaches XML, 100 Einträge) | nur Senat; kein Vorname/Nachname-Normalisierung (`first_name` mit Initial, z. B. „Angela D.“) | [Datei](https://www.senate.gov/general/contact_information/senators_cfm.xml) |
| Congress.gov API v3 `/member` | List: `bioguideId`, `name` (invertiert), `state`, `district`, `partyName`, `terms` (nur Jahre), `depiction`; Item: `currentMember`, `terms[]` je Kongress (chamber, memberType, stateCode, partyCode, startYear, endYear, district), Namensteile, `officialUrl`. Hinweis: `party` „does not currently reflect party changes“ | API-Key (api.data.gov, kostenlos), Rate-Limit 5.000/h, Limit max. 250; Nutzungsbedingungen von congress.gov per 403 (Cloudflare) nicht abrufbar: unbelegt | Ohne Key 403 `API_KEY_MISSING` (Endpunkt existiert). Mit Key nicht getestet, kein Key vorhanden | Daten kommen von den Kammern („what has been delivered by chambers“); Update-Frequenz unbelegt. Doku verweist für House-Vakanzen/Wechsel auf Clerk | mittel (Paging, 2 Aufrufe: Liste + Detail je Mitglied für Terms/Details; Filter `currentMember`, `/member/congress/{n}`) | einheitlich über `chamber`; Delegierte als `memberType` | [Doku](https://raw.githubusercontent.com/LibraryOfCongress/api.congress.gov/main/Documentation/MemberEndpoint.md), [README](https://raw.githubusercontent.com/LibraryOfCongress/api.congress.gov/main/README.md) |
| Bioguide (bioguide.congress.gov) | Quelle der BioGuide-ID, Biografie; Such-/Bulk-API laut Site vorhanden, Details unbelegt | unbelegt | 403 mit Cloudflare-Challenge (`cf-mitigated: challenge`), auch `robots.txt`. Nicht umgangen. Automatisierter Abruf damit **nicht** möglich | n/a | n/a | n/a | `curl -sI https://bioguide.congress.gov/` (403); Rolle als ID-Quelle: [congress-legislators README](https://raw.githubusercontent.com/unitedstates/congress-legislators/main/README.md) und [Congress.gov-Doku](https://raw.githubusercontent.com/LibraryOfCongress/api.congress.gov/main/Documentation/MemberEndpoint.md) |
| FMP (Starter) | Siehe Befund unten: **unbelegt** | unbelegt (ToS nicht abrufbar) | Alle Pfade (auch ein Unsinnspfad `/stable/xyz-nonsense`) 401 „Invalid API KEY“: kein Existenzbeleg | unbelegt | unbelegt | unbelegt | siehe unten |

#### Befund FMP-ID ↔ BioGuide

- **Nicht belegbar.** FMP-Doku (site.financialmodelingprep.com) lehnt Automaten mit 403 ab (nicht umgangen). FMP-Endpunkte ohne Key liefern für jeden Pfad 401; ein Unsinnspfad liefert dasselbe, die Fehlermeldung zeigt also **keine** Existenz. `github.com/FinancialModelingPrepAPI` antwortet 200, ein OpenAPI-/Schema-Repo wurde über die GitHub-API nicht auffindbar gefunden (Org-Repo-Liste 404).
- Das Feld einer FMP-Politiker-ID oder eines BioGuide-Feldes in Senate-/House-Trades ist daher **unbelegt**. Kein Treffer in `legislators-current.yaml` für „fmp“ (`grep`: 0), die Gemeinschaftsdatenbank führt keinen FMP-Schlüssel.
- Konsequenz: Annahme „Namensabgleich nötig“, bis ein Aufruf mit Starter-Key ein Feld belegt. Dafür **einen Probeaufruf mit Key** (`senate-latest`, `house-latest`, ein Name) nötig; Empfehlung an Bene, den Test selbst zu fahren.

#### Querprüfung heute (Primärdaten)

- BioGuide-Mengen: House-XML 439 IDs, Senate-XML 100 IDs; **alle 539** liegen in `legislators-current.yaml`, und umgekehrt hat die YAML keine zusätzlichen. Die drei Quellen sind zum Stichtag konsistent.
- 2026 neu vereidigt im House laut Clerk: 6 Sitze (`sworn-date` 2026); in der YAML tragen 8 Personen eine Term-Start ≥ 2026-01-01 (Senat und House zusammen).
- Altbestand `datenherkunft.md` Nr. 6/7 (Commit-Pin YAML): Pin verhindert Aktualisierung; die YAML ändert sich laufend (Commit 2026-11-22), „nur letzte Amtszeit je Person“ stimmt nicht für die YAML selbst (alle `terms[]` stehen drin), wohl aber für v1-members.csv. Nr. 8 (former_members.csv): Namensquelle unbekannt, `legislators-historical.yaml` (9 MB, 200) enthält BioGuide-IDs aller früheren Mitglieder, ersetzt die Handliste.

#### Offene Lücken

1. FMP: Feld/ID und Lizenz (Starter) unbelegt; braucht Key-Test.
2. Bioguide-Direktabruf: 403-Challenge; Bulk-/API-Nutzungsbedingungen unbelegt.
3. Congress.gov: Key-Test (Antwortgröße, `partyName`-Aktualität bei Parteiwechseln) und Nutzungsbedingungen fehlen.
4. House Clerk und Senate.gov: Lizenz und Aktualisierungsrhythmus nicht dokumentiert (nur `Last-Modified` beobachtet).
5. Unterjährige Wechsel: Zeitverzug der Quellen nach Rücktritt/Tod/Nachwahl nur punktuell beobachtet (Senatswechsel 2026-11-14 → YAML-Commit 2026-11-14/15; Senate-XML 2026-11-18; House-XML 2026-11-03), kein belastbarer Verzug je Quelle.
6. Ausgeschiedene Mitglieder der 119.: weder House- noch Senate-XML führt sie; nur YAML (current oder historical) und Congress.gov (`currentMember=false`).

#### Empfehlung (kein Beschluss)

- **Senate:** Stammdaten (BioGuide-ID, Name, Partei, Staat, Klasse) aus `senators_cfm.xml` (First-Party, 100 Einträge, sehr einfach) als Aktualitätsquelle; `legislators-current/-historical.yaml` für Amtszeitverlauf und ausgeschiedene Mitglieder (CC0). Gegenprobe der ID-Mengen je Lauf.
- **House:** `MemberData.xml` (First-Party, Vakanzen mit leerem Tag erkennen, `sworn-date` nützlich) als Aktualitätsquelle; `legislators-*.yaml` für Amtszeiten, Delegierte und ausgeschiedene Mitglieder (CC0).
- **Beide Kammern:** BioGuide-ID als Primärschlüssel (laut README bester Schlüssel); YAML als Basis, Kammer-XML als tagesaktueller Abgleich. Congress.gov nur ergänzend (Key nötig, Parteiangabe „reflektiert Wechsel nicht“); Bioguide-Site nicht automatisierbar, nicht planen. FMP-Zuordnung: erst nach Key-Test festlegen, bis dahin Namensabgleich über normalisierten Namen plus Staat/Kammer mit Prüfliste für Nichttreffer.

### Bereich 2: Amtszeiten (Stand 2026-11-28, geprüft mit curl, UA „Congresstracker-research/1.0 (research script)“)

Frage: Liefern die Quellen tatsächliche Start-/Enddaten bei unterjährigen Wechseln, oder nur reguläre Termgrenzen?
Kurzantwort: Nur `congress-legislators` liefert je Amtszeit tatsächliche Datumswerte (Beginn, Ende, Partei mit Zeitraum) für beide Kammern. Alle anderen Quellen liefern nur den Ist-Zustand, nur Jahre oder sind nicht automatisch abrufbar.

#### Tabelle je Quelle

| Quelle | Felder | Lizenz | Abruf heute | Aktualität | Parse-Aufwand | House/Senate | Belege |
|---|---|---|---|---|---|---|---|
| `unitedstates/congress-legislators` (`legislators-current.yaml` 1,1 MB, `legislators-historical.yaml` 9 MB) | je `terms[]`: `type` (rep/sen), `start`, `end`, `state`, `district`, `class`, `party`, `party_affiliations[]` (Zeitraum + Partei/Caucus), `how` (`appointment`/`special-election`, „nur haphazardly“ gepflegt), `end-type` | CC0 1.0 (GitHub-API: `CC0-1.0`) | 200 per `raw.githubusercontent.com`, Standard-UA, ohne Key | Letzter Commit 2026-11-22; Nachzug meist Tage bis ca. 2 Wochen (siehe Befunde) | niedrig: YAML, stabile bioguide-ID als Schlüssel; Person wandert zwischen current und historical | einheitliches Schema, `class` nur Senat, `district` nur House | Doku: https://github.com/unitedstates/congress-legislators#readme (Abschnitt „terms“, Zeilen zu start/end/how/party_affiliations), Daten: https://raw.githubusercontent.com/unitedstates/congress-legislators/main/legislators-current.yaml, Lizenz: https://github.com/unitedstates/congress-legislators/blob/main/LICENSE, Commits: https://github.com/unitedstates/congress-legislators/commits/main |
| Congress.gov API v3 `/member/{bioguideId}` | `terms.item[]` je Kongress: `memberType`, `congress`, `chamber`, `stateCode`, `partyCode`, `district`, `startYear`, `endYear`; zudem `partyHistory`, `currentMember`, `updateDate` | API-Doku nennt keine Datenlizenz (unbelegt); US-Bundesbehörde (17 U.S.C. § 105 gemeinfrei, https://www.law.cornell.edu/uscode/text/17/105) | Key nötig (ohne Key `API_KEY_MISSING`). Mit öffentlichem `DEMO_KEY` 200, aber 10 Anfragen/h (`x-ratelimit-limit: 10`); eigener Key: 5.000/h | Nicht prüfbar (Rate-Limit erschöpft); `updateDate` je Mitglied vorhanden | niedrig (JSON), aber unbrauchbar für Datumsgenauigkeit | einheitlich | Doku: https://github.com/LibraryOfCongress/api.congress.gov/blob/main/Documentation/MemberEndpoint.md, Limits/Key: https://github.com/LibraryOfCongress/api.congress.gov#readme |
| House Clerk `MemberData.xml` (557 KB) | je Sitz (`statedistrict`): `bioguideID`, Name, `party`, `caucus`, `state`, `district`, `elected-date`, `sworn-date`, Ausschüsse; Vakante Sitze als leerer Eintrag (FL20, TX23). Kein Enddatum, keine früheren Mitglieder | keine Lizenzangabe (unbelegt); US-Behörde, siehe oben | 200, `text/xml`, Standard-UA; `Last-Modified: 2026-11-03`, `publish-date="November 3, 2026"` | Stand 3. Nov., enthält Mitglieder bis Wahab/Blair (Sept.) | niedrig (XML, flach) | nur House | https://clerk.house.gov/xml/lists/MemberData.xml |
| House Clerk „Vacancies of the 119th Congress“ (HTML) | je Vakanz: Staat/Distrikt, Grund (Resigned/Passed Away) + Datum, Nachfolger, „Succeeded“-Datum (= Wahl), „Oath of Office“-Datum, offene Sondernwahlen | wie oben (unbelegt) | 200 HTML, Standard-UA; kein Feed, kein XML | Aktuell inkl. Wahab (Eid 2026-09-02), Blair (2026-09-01) | mittel (HTML-Scraping, Layoutabhängig) | nur House | https://clerk.house.gov/Members/ViewVacancies |
| senate.gov `senators_cfm.xml` | 100 aktuelle Senatoren: Name, `party`, `state`, `class`, `bioguide_id`, Kontakt. Kein Start/Ende | keine Angabe (unbelegt) | 200, Standard-UA; `Last-Modified: 2026-11-18` | Enthält Armstrong (OK, ernannt 2026-03), Husted, Moody | niedrig (XML) | nur Senat | https://www.senate.gov/general/contact_information/senators_cfm.xml |
| senate.gov „Senators Who Served/Appointed“, `cvc_member_data.xml` | unbekannt (nicht lesbar) | unbelegt | 403 auf `/senators/Senators_Appointed.htm`, `/legislative/Senators_Who_Served.htm`, `/legislative/LIS_MEMBER/cvc_member_data.xml` mit Standard-UA; nicht umgangen | unbelegt | – | nur Senat | die genannten URLs (403 am 2026-11-28) |
| BioGuide (bioguide.congress.gov) | Biografie inkl. Dienstzeiten (Inhalt unbelegt) | unbelegt | 403 auf Startseite mit Standard-UA; nicht umgangen | unbelegt | – | beide | https://bioguide.congress.gov/ |
| FMP | Lücke: Doku lehnt automatische Abrufe mit 403 ab, nicht umgangen; keine belegte Aussage zu Amtszeiten | – | – | – | – | – | – |

#### Befunde zu Sonderfällen (legislators-yaml, Stand main 2026-11-22, gegen House-Clerk-Vakanzenliste geprüft)

- **Unterjährige Enddaten sind real, nicht Termgrenzen.** Rücktritt: Waltz FL-06 `end 2025-01-20`, Green TN-07, Sherrill NJ-11 `2025-11-20`, Swalwell CA-14 `2026-04-14`, Gonzales TX-23 `2026-04-14`, Cherfilus-McCormick FL-20 `2026-04-21`. Tod: Turner TX-18, Grijalva AZ-07 `2025-03-13`, Connolly VA-11 `2025-05-21`, LaMalfa CA-01, Scott GA-13. Dem 119. Kongress steht damit je Person ein eigener Term mit Startdatum 2025-01-03.
- **Datum weicht teils um 1 Tag von der Clerk-Angabe ab:** Turner (Clerk: 2025-03-05, yaml `2025-03-04`), Green (Clerk 2025-07-20, yaml `2025-07-21`), LaMalfa (Clerk 2026-01-06, yaml `2026-01-05`), Scott (Clerk 2026-04-22, yaml `2026-04-21`). Das Repo korrigiert solche Fälle nachträglich (Commits 2026-10-05 „Correct two House resignation dates that were one day off“). Eine Konvention (letzter Diensttag vs. Todestag) ist in der README nicht belegt; die README sagt nur „last date on which the legislator served“.
- **Nachwahl-Sitze:** `start` = Eid, nicht Wahltag (README: „sworn in“). Passt zur Clerk-Liste: Gallagher CA-01 gewählt 2026-06-02, Eid 2026-06-10, yaml `2026-06-10`; Wahab 2026-09-02; Fuller GA-14 2026-04-14; Mejia NJ-11 2026-04-20; Menefee TX-18 2026-02-02; Van Epps TN-07 2025-12-04; Grijalva AZ-07 2025-11-12. Blair GA-13 yaml `2026-09-01` = Eid-Datum der Clerk-Liste; `how: special-election` ist nur bei Blair gesetzt, bei den übrigen Nachwahl-Mitgliedern fehlt `how` (README: „haphazardly“).
- **Senat, ernannt:** Husted (OH) `start 2025-01-21`, `how: appointment`, `end-type: special-election`, `end 2026-12-15` als erwartetes Ende (Commit 2026-11-14: er verlor die Nachwahl, Ende wird noch verschoben). Moody (FL): Ernennungsterm endet `2026-11-03`, Folgeterm ab `2026-11-04` (`how: special-election`). Der Commit vermerkt selbst „Unclear if there's a swearing in date“, d. h. Beginn ist nicht der Eid. Armstrong (OK) ernannt `2026-03-24`, Vorgänger Mullin `end 2026-03-23` (Rücktritt, Mullin kein Kammerwechsel). Vance `end 2025-01-09`, Rubio `end 2025-01-20`.
- **Kammerwechsel:** Banks, Curtis (rep bis 2025-01-03, dann sen `start 2025-01-03`); Kim NJ erscheint mit zwei Senatsterms (2024-12-09 bis 2025-01-03 und ab 2025-01-03). Kammer ergibt sich aus `terms[].type`.
- **Parteiwechsel:** Kiley (CA-03): `party: Independent`, `party_affiliations` Republican bis `2026-03-08`, Independent (`caucus: Republican`) ab `2026-03-09`. Nur dieses Feld hält Wechsel innerhalb eines Terms fest. Congress.gov führt Partei nur je Kongress-Item (`partyCode`); `partyHistory` ist laut Doku vorhanden, Inhalt nicht geprüft.
- **Aktualität:** Eid-Nachzug: Wahab Eid 2026-09-02, Commit „Rep. Wahab sworn in“ vom 2026-09-02 (am selben Tag; Commit-Datum aus der GitHub-API). Moody-Sieg (Wahl 2026-11-03) am 2026-11-14 eingepflegt. Abhängig von Freiwilligen; kein SLA belegt. Die Datei `legislators-current.yaml` enthält 539 Personen (Kongress-Mitglieder inkl. Delegierter, Stand main), historical 12.231.
- **Clerk-`MemberData.xml`** enthält nur den derzeitigen Sitzinhaber je Sitz; für ausgeschiedene Mitglieder (Waltz, Greene, LaMalfa, Swalwell) kein Eintrag. Stand 2026-11-03: neue Mitglieder bis Blair vorhanden. Zwei vakante Sitze leer. Nur die Vakanzenseite listet Austritte und Eid-Daten, aber als HTML.
- **Senat-XML** liefert weder Beginn noch Ende; ernannte Senatoren sind darin nicht gekennzeichnet.
- **Congress.gov:** Doku nennt nur `startYear`/`endYear` je Kongress-Item, damit weder Austritts- noch Eid-Datum. Eintrag für unterjähriges Ausscheiden lässt sich nur als Jahr abbilden (Livecheck nicht möglich: DEMO_KEY auf 10/h begrenzt, erschöpft).

#### Lücken

- Congress.gov-API live gegen Sonderfälle (Mullin, Waltz, Wahab) nicht prüfbar ohne eigenen Key; Antwortform mit Datumsfeldern unbelegt.
- senate.gov-Listen („Appointed“, „Who Served“, `cvc_member_data.xml`) und BioGuide: 403, Inhalt/Format unbelegt. Senat hat damit keine geprüfte amtliche Quelle für Start-/Enddaten.
- FMP: Doku 403, Lücke.
- Lizenz von Clerk, senate.gov, Congress.gov nicht ausdrücklich belegt; nur gemeinfrei als US-Bundeswerk anzunehmen.
- Zeitliche Latenz von congress-legislators nur anhand weniger Commits geschätzt, keine systematische Auswertung.
- Vorarbeit Nr. 6/7: Hinweis „Nur letzte Amtszeit je Person“ ist für den Prototyp-Importer relevant; yaml enthält aber alle Terms (siehe oben). Nr. 16 (Kongress 119 Start/Ende manuell) bleibt unberührt, `end 2027-01-03` steht in den Terms.

#### Empfehlung (keine Entscheidung)

**House:** `congress-legislators` (current + historical) als Hauptquelle für Terms mit Start, Ende, Distrikt, Partei und `party_affiliations`, gepinnt per Commit und regelmäßig aktualisiert. Abgleich gegen Clerk `ViewVacancies` (Eid- und Austrittsdaten, Wahl vs. Eid) bei Aktualisierung als Prüfung, nicht als Datenquelle (HTML). `MemberData.xml` kann als maschinenlesbare Gegenprobe für „wer sitzt heute auf welchem Sitz“ dienen (`sworn-date`). Ein-Tages-Abweichungen bei Enddaten einplanen (Regel: yaml `end` = Dienstende laut README).
**Senat:** `congress-legislators` als einzige belegt brauchbare Quelle für Beginn/Ende/Ernennung (`how: appointment`, `end-type`). `senators_cfm.xml` nur als Gegenprobe der 100 aktuellen Sitze mit Partei, Klasse, bioguide. Erwartete Enddaten ernannter Senatoren (Husted) sind vorläufig und müssen nach der Nachwahl geprüft werden. Congress.gov nur ergänzend (Jahre) und erst nach Test mit eigenem Key.

### Bereich 3: Ausschüsse und Unterausschüsse (Ticket #11)

Stand der Prüfung: 2026-11-28, alle Abrufe mit `curl` und ehrlichem eigenem User-Agent (`Congresstracker-research/1.0`), ohne Browser-Kennung. Quellen, die ich nicht selbst belegen konnte, sind als „unbelegt“ markiert.

#### Quellenübersicht

| Quelle | Felder | Lizenz | Abruf heute | Aktualität | Parse-Aufwand | House/Senate | Belege |
|---|---|---|---|---|---|---|---|
| `unitedstates/congress-legislators`: `committees-current.yaml` | Je Ausschuss `type` (house/senate/joint), `name`, `thomas_id` (z. B. HSAG, SSAF), `house_committee_id`/`senate_committee_id`, `subcommittees[]` (`name`, `thomas_id` zweistellig), Adresse, Telefon, URL, `jurisdiction`. 230 Ausschüsse/Unterausschüsse im Membership-Index; 49 Ausschüsse (23 House, 21 Senate, 5 Joint) | CC0-1.0 (GitHub-Lizenzfeld `CC0-1.0`) | 200 (raw.githubusercontent.com und unitedstates.github.io, YAML/JSON) | Mit jedem Lauf von `committee_membership.py` (Metadaten werden dort aktualisiert) | Gering: YAML, stabile IDs; Unterausschuss-ID = Eltern-`thomas_id` + Sub-ID | Struktur beider Kammern und Joint in einem Format | [Repo-Lizenz](https://github.com/unitedstates/congress-legislators/blob/main/LICENSE), [README, Abschnitt Committees](https://github.com/unitedstates/congress-legislators/blob/main/README.md), [Datei](https://raw.githubusercontent.com/unitedstates/congress-legislators/main/committees-current.yaml) |
| `unitedstates/congress-legislators`: `committee-membership-current.yaml` (auch JSON/CSV) | Je Ausschuss-/Unterausschuss-ID Liste mit `name` (nur zum Debuggen), `bioguide`, `party` (nur `majority`/`minority`), `rank` (Position je Seite), `title` (Freitext, optional), bei Joint `chamber`. Keine Start-/Enddaten (0 Treffer für `start_date`/`source` in der Datei) | CC0-1.0 | 200; 3.919 Einträge | Commits an der Datei seit 2025-01-03: 30, u. a. 5 im Jan. 2025, 4 im Apr. 2026, zuletzt 2026-11-04 („Ran committee_membership.py“). Läuft manuell/unregelmäßig, kein festes Intervall belegt | Gering: Mapping ID → Liste. Titel müssen normalisiert werden | Gleiches Schema; Senate-Rang wird vom Skript nur gezählt (siehe Befunde) | [README Data Dictionary](https://github.com/unitedstates/congress-legislators/blob/main/README.md), [Datei](https://raw.githubusercontent.com/unitedstates/congress-legislators/main/committee-membership-current.yaml), [Commit-Liste](https://github.com/unitedstates/congress-legislators/commits/main/committee-membership-current.yaml) |
| `unitedstates/congress-legislators`: `committees-historical.yaml` | `type`, `name`, `thomas_id`, `house_committee_id`, `congresses[]`, teils `names{Kongress: Name}`, Unterausschüsse. 512 `thomas_id`-Einträge | CC0-1.0 | 200 | Nur „möglicherweise unvollständig“: enthält nur Ausschüsse mit zugewiesenen Gesetzen (THOMAS-Daten) | Gering | Nur Struktur, **keine Mitglieder** | [README Data Dictionary](https://github.com/unitedstates/congress-legislators/blob/main/README.md) (Abschnitt „Committees Data Dictionary“) |
| Scraper `scripts/committee_membership.py` | Erzeugt die beiden Current-Dateien aus House Clerk `MemberData.xml` und senate.gov (`committee_memberships_{id}.htm/.xml`); Ausgabe überschreibt alles bis auf manuell gepflegte House-Mitglieder der Joint Committees | Code im selben CC0-Repo | Quellcode gelesen (347 Zeilen) | Läuft manuell (siehe oben) | Fehleranfällig: Senatoren werden über Staat + Nachname gesucht, Sonderfälle fest verdrahtet (NM/Lujan, SC/Graham) | House: bioguide direkt aus XML; Senate: Namensabgleich über `legislators-current` | [committee_membership.py](https://raw.githubusercontent.com/unitedstates/congress-legislators/main/scripts/committee_membership.py) |
| House Clerk `https://clerk.house.gov/xml/lists/MemberData.xml` | Je Mitglied `bioguideID`, `caucus`, `committee-assignments` mit `<committee comcode rank>` und `<subcommittee subcomcode rank [leadership]>`; Block `<committees>` mit `comcode`, `subcomcode`, Name, `<ratio>` Mehrheit/Minderheit, Raum, Telefon, Textfeld `com-header-text`. Kopf: `congress-num` 119, `session` 2, `majority` R, `publish-date` | Nicht ausdrücklich belegt; US-Regierungswerk, aber kein Nutzungshinweis geprüft (unbelegt) | 200, 557 KB, `text/xml`, ohne Schlüssel. `publish-date` heute: 3. Nov. 2026 | Wird vom Clerk fortgeschrieben (Datum im Kopf); Wechselrhythmus unbelegt | Mittel: Codes `comcode` vierstellig (`AG00`), Sub-Code `AG03`; Titel nur über `leadership` und Rang-1-Heuristik (siehe unten) | Nur House (inkl. House-Seite der Joint Committees) | Datei selbst: <https://clerk.house.gov/xml/lists/MemberData.xml>; Auswertung im [Scraper](https://raw.githubusercontent.com/unitedstates/congress-legislators/main/scripts/committee_membership.py) |
| House Clerk `scsoal.pdf` (Ausschuss-/Unterausschuss-Liste) | Namen, Mitglieder je Ausschuss als PDF | Unbelegt | `curl` 200, `application/pdf`, 298 KB | Datei wurde vom Clerk ersetzt (Vorarbeit: ältere Kopie weicht ab) | Hoch (PDF-Layout, Namensfehler laut Vorarbeit); Textextraktion nicht geprüft (kein Werkzeug im Lauf) | Nur House | <https://clerk.house.gov/committee_info/scsoal.pdf>; Vorarbeit `docs/uebernahme/datenherkunft.md` Nr. 10, 18 |
| House Clerk Webseiten `https://clerk.house.gov/committees` und `/committees/{comcode}` | Link-Liste aller Ausschüsse/Unterausschüsse (z. B. `/committees/AG00`, `/AG03`). Seiteninhalt nicht ausgewertet | Unbelegt | 200 (`/committees`); `/committee_info/index.aspx` und `/xml/lists/` jeweils 404/403; `robots.txt` 404 | Unbelegt | Mittel (HTML) | Nur House | <https://clerk.house.gov/committees> |
| senate.gov `committee_memberships_{code}.xml` | Laut Scraper je Mitglied `name/last`, `state`, `party`, `position` (Member, Ranking, Chairman, Vice Chairman, Ex Officio …); Unterausschüsse als Untereinträge | Unbelegt | **403 Access Denied** (Akamai) mit eigenem UA für `.xml`, `.htm`, `/committees/membership/` und `robots.txt`. Nicht umgangen | Unbelegt (Scraper holt die Seiten bei jedem Lauf) | Gering, falls erreichbar; keine bioguide-ID im XML, Zuordnung über Staat + Nachname | Nur Senate | Abruf-Ergebnis heute; Feldnutzung im [Scraper](https://raw.githubusercontent.com/unitedstates/congress-legislators/main/scripts/committee_membership.py) |
| Congress.gov API v3 `/committee` | Liste/Item: `systemCode` (z. B. `hspw00`, `ssaf13`), `name`, `chamber`, `type` (Standing, Select, Joint, Subcommittee …), `parent`, `subcommittees`, `updateDate`, `history[]` (`officialName`, `startDate`, `endDate`, `establishingAuthority`, z. B. „79 H.Res. 5“), Verweise auf Bills, Reports, Nominations. **Keine Mitglieder**: die Doku nennt kein Mitglieder-/Besetzungs-Element | Nutzung per api.data.gov-Schlüssel; Nutzungsbedingungen-Datei im Repo 404; Lizenz unbelegt | `curl` ohne Schlüssel: 403 `API_KEY_MISSING`. Mit Schlüssel nicht geprüft (kein Schlüssel angelegt) | Laufend (`updateDate`); Kongressstart-Verzug unbelegt | Gering (JSON/XML, OpenAPI) | Beide Kammern + Joint, ID mit Kammerbuchstabe | [CommitteeEndpoint.md](https://github.com/LibraryOfCongress/api.congress.gov/blob/main/Documentation/CommitteeEndpoint.md), [openapi.yaml](https://github.com/LibraryOfCongress/api.congress.gov/blob/main/Documentation/openapi.yaml) (Pfade `/committee…`), [MemberEndpoint.md](https://github.com/LibraryOfCongress/api.congress.gov/blob/main/Documentation/MemberEndpoint.md) (`leadership`, nicht Ausschüsse) |
| FMP | Nicht geprüft | Unbelegt | Doku antwortet 403 auf automatischen Abruf (`site.financialmodelingprep.com/developer/docs`); nicht umgangen | – | – | – | Lücke |

#### Befunde: Rollen-Kodierung

- **Congress-legislators: Freitext, kein Enum.** Die README sagt ausdrücklich „not normalized, … be prepared to accept any string“ ([README](https://github.com/unitedstates/congress-legislators/blob/main/README.md)). Werte heute in der Membership-Datei (Zählung eigene Auswertung): `Chairman` 145, `Chair` 79, `Chairwoman` 4, `Cochairman` 1, `Vice Chair` 36, `Vice Chairman` 12, `Vice Chairwoman` 1, `Ranking Member` 219, `Ex Officio` 118. Genderformen und Synonyme müssen auf ein Enum (Chair, Vice Chair, Ranking Member, Ex Officio, Co-Chair) abgebildet werden.
- **Ausschuss- vs. Unterausschuss-Ebene** ergibt sich nur aus der ID: Unterausschuss = Eltern-`thomas_id` + Zahl (z. B. `SSAF13`). Rollen sind darüber getrennt zuordenbar. Beispiel Senate: `Ex Officio` kommt 4-mal auf Ausschuss-Ebene und 114-mal auf Unterausschuss-Ebene vor; `Vice Chairman` im Senate nur auf Ausschuss-Ebene (3).
- **Seite:** `party` ist nur `majority`/`minority` (README: „Committee work is divided strictly by party“), nicht die Parteizugehörigkeit. Die Partei des Mitglieds kommt aus Bereich 1/2. Mehrheit wird im Scraper aus dem Kopf von `MemberData.xml` (`majority` R) bzw. der Senate-XML abgeleitet.
- **Rang:** Laut README „apparent rank … within his or her party“, aus der Reihenfolge der Webseiten; „essentially approximate“. In `MemberData.xml` ist `rank` je Seite bis 1 durchnummeriert (geprüft für `AG00`: D 1–24, R 1–29). Einzelne Einträge haben `rank=""` (Scraper würde daran scheitern; Verhalten dort nicht geprüft). Im Senate vergibt das Skript den Rang selbst als Zähler je Seite in XML-Reihenfolge ([Skript, `scrape_senate_member`](https://raw.githubusercontent.com/unitedstates/congress-legislators/main/scripts/committee_membership.py)), also keine amtliche Rangzahl.
- **House-Titel sind teils abgeleitet:** `MemberData.xml` kodiert nur `leadership="Chair|Chairman|Chairwoman|Vice Chair|Vice Chairman|Vice Chairwoman"`; „Ranking Member“ steht nicht im XML, das Skript setzt es für Rang 1 der Minderheit (Kommentar „xml doesn’t contain ranking member titles“). **Ex officio** steht im House nur im Freitext `com-header-text` des Ausschusses („The chairman and ranking minority member are ex officio members of all subcommittees“), nicht pro Mitglied; die Datei enthält daher für House keine `Ex Officio`-Titel (0 in der Auswertung).
- **Senate:** Titel aus `<position>` (Member, Ranking → „Ranking Member“, sonst unverändert). Damit sind Chairman, Vice Chairman, Ex Officio direkt vorhanden.
- **Congress.gov** kodiert keine Mitgliederrollen am Ausschuss (nur `leadership` je Mitglied, das Kammerführung betrifft, Bereich 4).

#### Befunde: Verlauf

- `committee-membership-current.yaml` ist **nur aktueller Stand** (README: „current only“, Datei hält kein Start-/Enddatum). Verlauf ist nur über die Git-Historie der Datei rekonstruierbar (30 Commits seit 2025-01-03), also pro Commit-Zeitpunkt, nicht nach rechtlichem Datum. Wechsel zwischen zwei Commits sind nicht datierbar.
- `MemberData.xml` hat nur den aktuellen Stand (`publish-date`), ebenfalls ohne Enddaten.
- **Ausschuss-Struktur** hat Verlauf: `committees-historical.yaml` (Kongressliste je Ausschuss, nur Ausschüsse mit Gesetzen) und Congress.gov `history[]` mit Start-/Enddatum und `establishingAuthority`.
- Ein **rechtliches Datum** der Mitgliedschaft (H.Res./S.Res.) liefert keine geprüfte Quelle. Die Congress.gov-Doku nennt es nur für die Gründung des Ausschusses. Das gehört zu Bereich 5.

#### Lücken

- senate.gov direkt: 403 für automatisierten Abruf (mit ehrlichem UA). Lizenz/Nutzungshinweis nicht ermittelbar; `robots.txt` ebenfalls 403.
- Congress.gov API: Schlüssel nicht beantragt, daher keine Live-Antwort gesehen; Bedingungen/Lizenz unbelegt (Terms-Datei im Repo 404).
- Clerk-Nutzungsbedingungen für `MemberData.xml` und `scsoal.pdf` unbelegt; Aktualisierungsrhythmus unbelegt.
- Wie schnell Mitgliedswechsel (z. B. nach Rücktritt/Tod) in `MemberData.xml` erscheinen, wurde nicht gemessen. Im Repo sind Commits wie 2026-04-22 („Rep. Cherfilus-McCormick resigned, Rep. David Scott died“) und 2026-07-12 nur Hinweise auf manuelle Pflege.
- Senate-Mapping über Staat + Nachname (kein bioguide im Senate-XML) ist ein Fehlerrisiko bei gleichen Nachnamen/Sonderzeichen.
- FMP: Doku nicht abrufbar; ob FMP Ausschussdaten liefert, ist unbelegt.
- Vorarbeit Nr. 11, 13, 19: Senate-XML 403 bestätigt; die dort genannten 200 mit `curl_cffi` wurden bewusst nicht wiederholt.

#### Empfehlung (keine Entscheidung)

**House:** `MemberData.xml` als amtliche Primärquelle direkt auslesen (kostenlos, ohne Schlüssel, bioguide-ID je Mitglied, `comcode`/`subcomcode`, Rang je Seite, `leadership`; Ranking-Member über Regel Rang 1 der Minderheit und Ex Officio über `com-header-text` selbst ableiten). Struktur und IDs zusätzlich gegen `committees-current.yaml` (CC0) abgleichen. `scsoal.pdf` nicht verwenden. Verlauf selbst führen (Snapshots mit Abrufdatum), rechtliches Datum aus Bereich 5.

**Senate:** Mangels erlaubtem Direktabruf (403) zunächst `committee-membership-current.yaml` plus `committees-current.yaml` aus `congress-legislators` (CC0, bioguide-ID, `Chairman`/`Vice Chairman`/`Ex Officio`/`Ranking Member` direkt, Unterausschuss-Ebene getrennt) nutzen und Titel auf ein Enum normalisieren. Aktualität ist von Maintainern abhängig (30 Commits seit Jan. 2025); die Lücke bei unterjährigen Wechseln ist offen und wäre vor der Entscheidung mit einem Stichprobenvergleich gegen senate.gov (manuell im Browser) zu prüfen. Alternativ: Congress.gov-API nur für Struktur und Verlauf der Ausschüsse (`systemCode`, `history`), da sie keine Mitglieder liefert.

**Beide Kammern:** Als stabile Ausschuss-ID `thomas_id` (congress-legislators) verwenden und `systemCode` (Congress.gov) als Querverweis mitführen; eine Zuordnung `thomas_id` ↔ `systemCode` wurde nicht geprüft (z. B. HSAG ↔ `hsag00`, unbelegt).

### Bereich 4: Führungsrollen (House/Senate, ab 119. Kongress)

Stand der Prüfung: 2026-11-28. Abruf per curl mit ehrlichem UA `Congresstracker-research/0.1` (Standard-curl-UA gleiches Ergebnis); keine Browser-Kennungen, keine Umgehung von Sperren.

#### Quellen im Vergleich

| Quelle | Abgedeckte Rollen | Felder | Lizenz | Abruf heute | Aktualität | Parse-Aufwand | House/Senate | Belege |
|---|---|---|---|---|---|---|---|---|
| unitedstates/congress-legislators `legislators-current.yaml` | Speaker, Pro tempore, Leader, Whip, Assistant Leader, Conference/Caucus Chair/Vice/Secretary, Policy Committee Chair, Senate Steering/Outreach/Strategic-Communications-Chair u. a. (33 Titel im Bestand, nur Parteispitzen, keine NRCC/DCCC/NRSC/DSCC, keine Gang of Eight als Rolle) | je Person `leadership_roles[]`: `title`, `chamber`, `start`, `end` (end fehlt = aktuell) | CC0 | 200, 1,08 MB, kein Schlüssel | 119. Kongress erst am 2025-09-09 nachgetragen (#1015, ca. 8 Monate nach Beginn); Gesamtdatei laufend gepflegt (letzter Commit 2026-11-14) | niedrig (YAML/JSON, ein Feld je Person); Titel sind Freitext, Titelmenge muss normalisiert werden | beide Kammern im selben Schema | README https://github.com/unitedstates/congress-legislators#leadership-roles ; Daten https://raw.githubusercontent.com/unitedstates/congress-legislators/main/legislators-current.yaml ; Lizenz https://github.com/unitedstates/congress-legislators/blob/main/LICENSE ; Historie per `git log` des Repos (Clone) |
| Congress.gov API v3 `/member/{bioguideId}` | nur die auf Congress.gov geführten Leadership-Positionen (Beispiel der Doku: President Pro Tempore) | `leadership.item[]`: `type`, `congress`, `current`; **keine Start-/Enddaten** | laut API-Repo keine eigene Lizenzdatei (LICENSE.md/LICENSE: 404), Nutzungsbedingungen unbelegt; Rate-Limit 5.000/h | ohne Schlüssel 403 `API_KEY_MISSING` (Schlüssel kostenlos beantragbar, hier keiner vorhanden, Antwortinhalt daher **ungeprüft**) | laut Doku `current` kann sich unterjährig ändern; tatsächliche Aktualität unbelegt | niedrig (JSON/XML), aber ein Aufruf je Mitglied | Doku nennt Feld nur im Detail-Endpoint; Kammerunterschied unbelegt | https://github.com/LibraryOfCongress/api.congress.gov/blob/main/Documentation/MemberEndpoint.md ; https://github.com/LibraryOfCongress/api.congress.gov#rate-limit |
| House Clerk `MemberData.xml` | **keine** Parteiführung; nur `leadership="Chair"/"Vice Chair"` bei Ausschuss-/Unterausschusszuweisungen | `committee-assignments` mit `rank`, `leadership`; Stammdaten inkl. `bioguideID`; ohne Daten je Rolle | Public Domain/Nutzungsbedingungen unbelegt (US-Regierungswerk, keine Lizenzaussage gefunden) | 200, 557 KB, kein Schlüssel | Stand `publish-date` 2026-11-03 | niedrig (XML) | nur House | https://clerk.house.gov/xml/lists/MemberData.xml (Header `last-modified` 2026-11-03) |
| senate.gov `senators_cfm.xml` | nur 5 Rollen: Majority Leader, Majority Whip, Democratic Leader (Titel dort „Democratic Leader Chair of the Conference“), Democratic Whip, President Pro Tempore | `leadership_position` je Senator; `bioguide_id`, `last_updated`; **keine Daten** | unbelegt | 200, kein Schlüssel | `last_updated` 2026-11-18 | niedrig (XML), Titel uneinheitlich | nur Senate; Conference-/Policy-Ämter fehlen | https://www.senate.gov/general/contact_information/senators_cfm.xml |
| senate.gov Leadership-Seite, `cvc_member_data.xml`, robots.txt | – | – | – | **403 Access Denied** (beide UAs); nicht umgangen | – | – | – | `https://www.senate.gov/senators/leadership.htm` u. a.; Lücke |
| Bioguide (bioguide.congress.gov, JSON-Suche) | laut Seitenstruktur Biografie-Texte, Leadership-Positionen unbelegt | – | – | **403** (Bot-Schutz); nicht umgangen, Inhalt ungeprüft | – | – | – | https://bioguide.congress.gov/ |
| house.gov/leadership (HTML) | Speaker, Majority/Minority Leader, Whips, Conference/Caucus Chair, Policy Chair, Caucus Vice Chair, Assistant Democratic Leader | nur Anzeigetext, keine Daten, kein Maschinenformat | unbelegt | 200 | aktuell (zeigt Obernolte als Policy Chair) | hoch (HTML-Scraping, Layout-abhängig) | nur House | https://www.house.gov/leadership |
| speaker.gov | nicht tiefer geprüft (nur Speaker-Marketingseite, 200) | – | – | 200 | – | – | – | https://www.speaker.gov/ |
| FMP | **nicht geprüft**: Doku lehnt automatische Abrufe mit 403 ab, nicht umgangen. Lücke: ob FMP Leadership-Rollen liefert, ist unbelegt | – | – | 403 | – | – | – | – |

#### Stichprobenbefund (aktuell, 2026-11-28)

| Rolle | congress-legislators | senate.gov XML | Clerk XML | house.gov HTML |
|---|---|---|---|---|
| Speaker Mike Johnson (seit 2023-10-25, neu ab 2025-01-03) | ja, start 2025-01-03 | n. a. | nein | ja |
| Majority Leader Scalise / Whip Emmer / Minority Leader Jeffries / Whip Clark | ja | n. a. | nein | ja |
| Senate Majority Leader Thune (start 2025-01-03) | ja | ja | n. a. | n. a. |
| Majority Whip Barrasso, Minority Leader Schumer, Minority Whip Durbin | ja | ja | n. a. | n. a. |
| President Pro Tempore Grassley | ja | ja | n. a. | n. a. |
| House Republican Policy Chair | **Kevin Hern** (start 2025-01-03, kein end) | n. a. | nein | **Jay Obernolte** |

- Abweichung House Policy Chair: congress-legislators und house.gov widersprechen sich. Welche Angabe stimmt und ab wann, ist aus Primärquellen hier nicht geklärt (unbelegt); Hinweis auf unterjährigen Wechsel, der im YAML fehlt oder nachhängt.
- Vorgängerrollen (Ende 2025-01-03 bei Wechsel) sind in congress-legislators mit `end` sauber erfasst (z. B. Thune: Minority Whip bis 2025-01-03, dann Majority Leader).
- Nachlauf: Ämter des 119. Kongresses kamen erst 2025-09-09 ins Repo; unterjährige Wechsel hängen vom Pflegeaufwand der Maintainer ab.

#### Lücken (keine maschinenlesbare Quelle mit Beginn/Ende gefunden)

- Campaign-Committee-Chairs (NRCC, DCCC, NRSC, DSCC): keine geprüfte Quelle; wären nur über Parteiseiten/FEC bzw. Presse belegbar (nicht untersucht).
- Gang of Eight: keine Rolle als Datensatz; ableitbar aus Titeln (Leader/Whips/Speaker) plus Vorsitz/Ranking Member der Intelligence Committees (Clerk-Ausschussdaten, Senate-Ausschuss-XML wurde mit 403 abgewiesen).
- Steering-Committee-Mitglieder (Leadership-Gremien) und Ämter unterhalb der Chairs: nicht enthalten; zudem sind House-Titel wie Assistant Speaker nur teilweise erfasst.
- Congress.gov-Daten ohne Datum und ohne Prüfung mangels Schlüssel; Bioguide, FMP, senate.gov-Leadership-Seite nicht abrufbar.

#### Empfehlung (keine Entscheidung)

House: `legislators-current.yaml` (CC0) als Hauptquelle für Parteispitzen mit Start/Ende; Abgleich gegen house.gov/leadership als Plausibilitätsprüfung für unterjährige Wechsel (Beispiel Policy Chair). Ausschuss-Chairs aus Clerk-`MemberData.xml` ergänzen. Congress.gov-API optional als zweite Meinung, sobald Schlüssel vorhanden und Inhalt geprüft.

Senate: ebenfalls `legislators-current.yaml` (deckt mehr Ämter ab als senate.gov); `senators_cfm.xml` als täglich aktueller Abgleich der fünf Kernrollen (Leader, Whips, Pro tempore), da Pflegeverzug im YAML möglich. NRSC/DSCC und Gang of Eight bleiben offen.

Allgemein: Titel normalisieren (Freitext, z. B. „Democratic Leader Chair of the Conference“ beim Senat-XML), Lücken im Produkt als „nicht abgedeckt“ ausweisen statt zu raten.

### Bereich 5: Rechtliches Datum von Wechseln (Ticket #11)

Stand 2026-11-28. Abrufe mit curl, ehrlicher UA `Congresstracker-research/0.1 (research)`. Keine Browser-Kennung.
Ausnahme: api.congress.gov wurde mit dem öffentlichen `DEMO_KEY` geprüft. Dessen Limit (10 Anfragen/h) war nach ca. 35 Aufrufen erschöpft (HTTP 429). Die Bill-Daten wurden deshalb über GovInfo Bulk gelesen. Für die Congress.gov-API gelten nur Doku-Belege.

#### 1. Rechtliche Grundlage je Wechselart

| Wechsel | House | Senate |
|---|---|---|
| Ausschussbesetzung | Standing Committees und ihre Vorsitzenden werden vom House gewählt. Die Listen kommen per H.Res. von der Mehrheits- bzw. Minderheitspartei nach Rule X cl. 5, sobald sie fertig sind. [House Rules and Manual 119](https://www.govinfo.gov/content/pkg/HMAN-119/pdf/HMAN-119.pdf) (Kommentar zu Rule X, Textstelle „standing committees and their respective chairs are elected by the House“). Der Wortlaut von Rule X cl. 5 wurde nicht separat geprüft. | Das Senate ernennt Vorsitzende und Mitglieder per Resolution. Auf Verlangen wird getrennt abgestimmt. Nachbesetzungen laufen ebenfalls per Resolution. [Standing Rules, Rule XXIV Abs. 1](https://www.govinfo.gov/content/pkg/CDOC-113sdoc18/pdf/CDOC-113sdoc18.pdf). Das ist der Wortlaut der 113. Fassung. Die aktuelle Fassung wurde nicht geprüft (unbelegt). Rule XXV regelt die Ausschüsse selbst. |
| Ausscheiden aus Ausschuss | Rücktritt aus einem Ausschuss ist eine Privileges-of-the-House-Frage (Speaker Albert 1975, O'Neill 1977). [House Rules and Manual 119](https://www.govinfo.gov/content/pkg/HMAN-119/pdf/HMAN-119.pdf). Eine Pflicht zum Brief an den Speaker ist dort nicht belegt (unbelegt). Wirksamkeit ist nach meiner Lesart die Mitteilung auf dem Floor, d. h. das Record-Datum (Annahme). | Nachbesetzung per S.Res. (Rule XXIV Abs. 1, 4). Ein Rücktritt als Rechtsakt ist nicht belegt. |
| Vorsitz / Ranking Member | Vorsitz wird mit der Besetzungs-H.Res. gewählt. Beispiel: H.Res. 38, „Ms. Foxx, Chair“ im Rules Committee. Ranking Member steht in der Minderheits-H.Res. Die Parteikonferenz entscheidet intern und ist nicht öffentlich maschinenlesbar. | Chair und Ranking Member stehen in der S.Res. („Mr. Boozman (Chair)“, S.Res. 16). |
| Unterausschüsse | Die Ausschüsse besetzen sie selbst nach Committee Rules. Eine zentrale Veröffentlichung wurde nicht gefunden (unbelegt). Clerk-MemberData listet Unterausschuss-Zuordnungen mit Rang, aber ohne Datum. | Wie House: eigene Committee Rules. Eine zentrale maschinenlesbare Quelle wurde nicht gefunden (unbelegt). |
| Amtszeit | Beginn mit der Vereidigung. Der Clerk führt `sworn-date` und `elected-date`. Ende bei Rücktritt, Tod oder Ablauf. Die Vacancies-Seite nennt „Resigned/Passed Away“ plus Datum und Nachfolge mit „Oath of Office on …“. | Die Amtszeit beginnt mit der Vereidigung und bei Ernennung durch den Gouverneur mit deren Datum. Ob das in einer Primärquelle maschinenlesbar steht, ist unbelegt. |
| Führungsrolle | Speaker: Wahl per Roll Call. 119. Kongress: Roll Call 2 am 3.1.2025, Johnson (LA) 218, Jeffries 215. Das Datum steht in `action-date`. Floor Leader und Whip sind Parteiämter und erscheinen in keiner amtlichen Resolution (Parteikonferenz, unbelegt als Datenquelle). | Präsident pro tempore per S.Res. (S.Res. 3, Grassley, 119. Kongress). Die Parteiführung (Leader, Whip) ist Parteikonferenzwahl, ohne amtliche Quelle (unbelegt). |

#### 2. Quellen im Vergleich

| Quelle | liefert Datum für | Felder | Lizenz | Abruf heute | Verzögerung | Parse-Aufwand |
|---|---|---|---|---|---|---|
| GovInfo Bulk BILLSTATUS (`/bulkdata/BILLSTATUS/119/hres/BILLSTATUS-119hres38.xml`) | Annahmedatum von H.Res./S.Res. (Floor-Aktion „agreed to“) | `actions/item`: `actionDate`, `actionTime` (nur House), `text`, `actionCode` (H37100 = „On agreeing to the resolution“, 8000/17000 = Passed in House/Senate), Quelle der Aktion; `sponsors/bioguideId`; `textVersions` mit URL | Public Domain (17 U.S.C. §105, vermerkt in den XML-Metadaten der Bills) | HTTP 200 ohne Key, geprüft | Datei-`updateDate` 2025-01-22, Last-Modified 2026-09-28 (Batch-Neugenerierung). Tagesaktualität nicht belegt | gering (XML), Aktion über `actionCode`/Text erkennen |
| GovInfo Bulk BILLS (`/bulkdata/BILLS/119/1/hres/BILLS-119hres38eh.xml`, `.../sres/BILLS-119sres16ats.xml`) | Text der Resolution (gewählte Personen, Ausschüsse) | `committee-appointment-paragraph` mit `header` (Ausschussname) und `text` (Namensliste); `dc:date`; `action-date` | Public Domain | HTTP 200 ohne Key, geprüft. Verzeichnislisting nur als HTML-Seite, Dateien per bekanntem Namen | Version „eh“/„ats“ erst nach Annahme und Druck (Verzögerung unbelegt) | mittel bis hoch: nur Nachnamen, siehe Beispiel |
| Congress.gov API v3 (`/bill/119/hres/{n}`, `/actions`, `/text`, `/committee`, `/member`, `/congressional-record`, `/daily-congressional-record`, `/house-roll-call-vote`) | wie BILLSTATUS (Daten stammen aus denselben Kammer-Lieferungen); Mitglieder-Amtszeiten nur als Jahr (`startYear`/`endYear`) | siehe [Doku-Repo](https://github.com/LibraryOfCongress/api.congress.gov/tree/main/Documentation) (u. a. CommitteeEndpoint, MemberEndpoint, HouseRollCallVoteEndpoint); Committee-Endpoint nennt Namen, `systemCode`, Eltern-Ausschuss, keine Mitglieder-Zuordnung (in der Doku nicht gefunden) | Doku-Repo ohne Lizenzdatei laut GitHub-API; Nutzungsbedingungen unbelegt | Key nötig, kostenlos; 5.000 Anfragen/h ([README](https://github.com/LibraryOfCongress/api.congress.gov)). Mit DEMO_KEY 10/h, erschöpft | Chambers liefern an Congress.gov, Fehlermeldung über Congress.gov (README); Latenz unbelegt | gering (JSON) |
| GovInfo API / Bulk CREC | Congressional Record als Beleg (Seite, Rücktrittsmitteilungen) | `api.govinfo.gov/published/...`, Key nötig (api.data.gov, 36.000/h, [usgpo/api](https://github.com/usgpo/api)). CREC-HTML-Seite per `govinfo.gov/content/pkg/CREC-2025-01-14/...` HTTP 200 | Public Domain (Annahme für GPO-Daten; im Record nicht separat geprüft) | Seiten ohne Key abrufbar; `/bulkdata/CREC` 404 (kein Bulk-Verzeichnis, nur API) | Daily Edition am Folgetag (unbelegt) | hoch: Freitext, kein Schema für Rücktritte |
| Clerk Roll-Call-XML (`clerk.house.gov/evs/2025/roll002.xml`) | Speakerwahl, jede Abstimmung | `action-date` (Format `3-Jan-2025`), `action-time`, `vote-question`, `candidate`/`candidate-total`; Wähler mit `name-id` = BioGuide | Public Domain (Regierungsdokument, nicht separat belegt) | HTTP 200, UA nicht gesperrt | zeitnah (nicht gemessen) | gering |
| Clerk MemberData (`clerk.house.gov/xml/lists/MemberData.xml`) | Vereidigung/Wahltag je Mitglied; Ausschusszuordnung aktuell | `bioguideID`, `elected-date`, `sworn-date`, `committee-assignments` (`comcode`, `rank`, `leadership`) ohne Datum | wie oben | HTTP 200, `publish-date` 2026-11-03 | Stand des Veröffentlichungsdatums, nicht tagesgenau | gering |
| Clerk Vacancies (`clerk.house.gov/Members/ViewVacancies`) | Rücktritt/Tod mit Datum, Nachfolger, „Oath of Office“-Datum | nur HTML (Text), pro Sitz: Grund + Datum, Nachfolger + Datum | wie oben | HTTP 200, HTML-Scraping | aktuell (Eintrag 2026-04-22 vorhanden) | mittel (HTML) |
| Clerk Floor Summary | nicht prüfbar: `clerk.house.gov/floorsummary/floor-summary.xml` liefert 301 auf `/floor/floor-summary.xml` (404). Quelle nicht belegt | – | – | – | – | – |
| senate.gov (Committee Assignments, Roll-Call-Listen) | – | – | – | HTTP 403 auf Standard-UA und auf `robots.txt`. Nicht umgangen. Nutzbarkeit für Automatisierung heute unbelegt | – | – |
| `unitedstates/congress-legislators` (CC0) | Beginn Amtszeit: `terms[].start` = Vereidigung, wenn bekannt, sonst Terminbeginn ([README](https://github.com/unitedstates/congress-legislators)); `end` = Ende | `committee-membership-current.yaml`: `name`, `party`, `rank`, `title`, `bioguide`, **kein** Start-/Enddatum (0 Treffer auf „date“/„start“). Nur aktuell. `committees-historical` nur Ausschüsse, nicht Mitglieder | CC0 1.0 | HTTP 200 auf raw.githubusercontent.com | Pflege durch Freiwillige, Aktualität unbelegt | gering |
| `unitedstates/congress` (CC0, Scraper) | Bill-/Vote-Daten, kein Ausschussmitglieder-Datum (nicht belegt, nur Repo-Lizenz geprüft) | – | CC0 1.0 | Scraper-Repo | – | – |

#### 3. Konkretes Beispiel 119. Kongress

**House: H.Res. 38 „Electing Members to certain standing committees“ (Engrossed 2025-01-14)**
- Text: `https://www.govinfo.gov/bulkdata/BILLS/119/1/hres/BILLS-119hres38eh.xml`. Je Ausschuss ein `<committee-appointment-paragraph>` mit `<header>Committee on Rules:</header>` und `<text>Ms. Foxx, Chair, Mrs. Fischbach, …</text>`. Der Nachname trägt das Anredepräfix (Ms./Mr.), bei Namensgleichheit den Staat („Mr. Wilson of South Carolina“). Positionshinweise wie „(to rank immediately after Mr. Strong)“ und „Chair“ stehen im Fließtext.
- Es gibt keine BioGuide-IDs im Text. Für die Zuordnung braucht man MemberData (Clerk, `formal-name` = „Mr. Begich“) oder legislators-current (`last`), und danach Auflösung der Namensgleichheit „of State“.
- Datum: `BILLSTATUS-119hres38.xml`: Aktion `H37100` „On agreeing to the resolution Agreed to without objection. (text: CR H125)“, `actionDate` 2025-01-14, `actionTime` 12:11:47. Das ist das rechtliche Datum der Wahl in den Ausschuss. Die Seitenangabe im Record (CR H125) ist der Beleg.
- Kein Parsing nötig für das Datum, Parsing nötig für die Mitgliederliste.

**Senate: S.Res. 16 „To constitute the majority party's membership on certain committees for the 119th Congress“ (2025-01-07)**
- Text: `https://www.govinfo.gov/bulkdata/BILLS/119/1/sres/BILLS-119sres16ats.xml` (Version `ats`, `is` liefert 404). Gleiche Struktur wie House: `committee-appointment-paragraph`, Namen mit Präfix, „(Chair)“ im Text. Die Liste enthält Platzhalter `_______`: Der Text bildet nicht jede Besetzung ab.
- Datum: `BILLSTATUS-119sres16.xml`: „Submitted in the Senate, considered, and agreed to without amendment by Unanimous Consent“, `actionDate` 2025-01-07, keine `actionTime`. Antragsteller `T000250` (Thune).
- Minderheit: S.Res. 17 (gleiche Form). Weitere Besetzungen: S.Res. 26, 38 (gleicher Titel, Nachträge).

#### 4. Lücken (Handeintrag oder Annahme)

- Unterausschuss-Mitgliedschaften mit Datum: keine amtliche Quelle gefunden, nur aktuelle Zuordnung ohne Datum (MemberData). Handeintrag oder Beobachtung über Snapshot-Diffs (Datum = Erstbeobachtung, nicht rechtlich).
- Ausschussrücktritt im House: Datum nur im Congressional Record (Freitext). Ob Congress.gov dafür eine Aktion führt, ist unbelegt.
- Ranking Members und Parteiämter (Leader, Whip): Wahl in der Parteikonferenz, keine amtliche Quelle. Handeintrag mit Beleg (Pressemitteilung).
- Senat-Amtszeitbeginn (Vereidigung, Gouverneurs-Ernennung): kein maschinenlesbares Datum gefunden. Offizielle Senate-Seiten waren heute per curl nicht erreichbar (403).
- Namensauflösung: Resolutionen nennen nur Nachnamen, keine BioGuide-IDs.
- Auswahlen mit Platzhaltern (`_______`) und Versionen ohne Text (vorläufig) benötigen manuelle Prüfung.

#### 5. Empfehlung (keine Entscheidung)

**House:** Rechtliches Datum der Ausschusswahl aus BILLSTATUS (Aktion „On agreeing to the resolution“, `actionCode H37100` bzw. 8000) der H.Res. mit Titel „Electing Members …“, Mitgliederliste aus BILLS-XML (`committee-appointment-paragraph`) mit Namensauflösung gegen Clerk-MemberData bzw. congress-legislators. Amtszeitbeginn aus `sworn-date` (MemberData) bzw. Vacancies-Seite (Ende, Nachfolger-Eid). Speakerwahl aus Roll-Call-XML. Rücktritte aus Ausschüssen und Unterausschüsse als Handeintrag oder Record-Prüfung. Alles ohne Key über GovInfo/Clerk abrufbar. Die Congress.gov-API nur als bequemere Alternative, mit Key.

**Senate:** Datum der Ausschussbesetzung aus BILLSTATUS der S.Res. („agreed to“, nur Tagesgenauigkeit), Mitglieder aus BILLS-XML (`ats`), mit Platzhalter-Prüfung. Amtszeitbeginn aus congress-legislators `terms.start` (Vereidigung, wenn bekannt), sonst Handeintrag. Parteiämter und Unterausschüsse als Handeintrag. senate.gov selbst ist per curl heute 403 und daher keine Basis, bis das geklärt ist.

### Parteiführungsrollen im US House (Stand 2026-11-29)

Alle Abrufe mit `curl -A "Congresstracker-research/0.1 (research script)"`. Ergebnis: Es gibt **keine** offizielle Datei (XML/JSON) mit Parteiämtern. Die beste First-Party-Quelle ist eine HTML-Seite des Clerk mit BioGuide-ID im Link.

| Quelle | Ämter | Format | BioGuide-ID? | Datum? | Abruf heute | Belege |
|---|---|---|---|---|---|---|
| Clerk `/Members/ViewLeadership` (Fallback des Nutzers) | Speaker, Majority Leader/Whip, Republican Conference Chair, Republican Policy Committee Chair, Minority Leader/Whip, Democratic Caucus Chair und Vice Chair (9 Personen) | HTML-Fragment | ja, Link `/members/J000299` usw. | nein | HTTP 200, 14 460 Byte | `https://clerk.house.gov/Members/ViewLeadership` |
| Clerk `MemberData.xml` | keine Parteiämter | XML | ja | nein | HTTP 200, 557 204 Byte | https://clerk.house.gov/member_info/MemberData_UserGuide.pdf (vom Auftrag übernommen) |
| Clerk Verzeichnis `/xml/lists/` | nicht auflistbar | – | – | – | HTTP 403 | `https://clerk.house.gov/xml/lists/`; weitere Listendateien unbelegt |
| Clerk Official List of Members `olm-119.pdf` (Stand 2026-11-02) | keine (0 Treffer für Speaker/Whip/Majority Leader) | PDF | nein | – | HTTP 200 | `https://clerk.house.gov/member_info/olm-119.pdf`, `pdftotext` |
| house.gov/leadership | wie Clerk plus Assistant Democratic Leader (Neguse) | HTML, Namen ohne ID | nein (0 Treffer „bioguide“, kein JSON-LD) | nein | HTTP 200, 30 653 Byte | `https://www.house.gov/leadership` |
| GovInfo Congressional Directory (CDIR) | Verzeichnis enthält Leitung, aber nicht geprüft | PDF/XML laut Paketstruktur | unbelegt | Ausgabedatum | API HTTP 401 (Key nötig); Content-URLs mit geratenen Ausgaben liefern HTML-Fehlerseite; Bulk `/bulkdata/CDIR` HTTP 404 | `https://api.govinfo.gov/collections/CDIR/...` 401; Ausgaben-IDs des 119. Kongresses nicht ermittelt (RSS `govinfo.gov/rss/cdir.xml` zeigt nur Ausgaben von 1913-1916) |
| Parteiseiten gop.gov, majorityleader.gov, democraticleader.gov, dems.gov | je eigene Ämter | HTML, Marketingseiten | nein | nein | alle HTTP 200; Feed nur `gop.gov/feed/` (200, Nachrichten), `majorityleader.gov/feed` 404, `democraticleader.gov/feed` 404, `dems.gov/feed` 410 | je `curl`; kein JSON-LD mit Personen, kein „bioguide“ im HTML |
| congress-legislators `leadership_roles` | Ämter, auch Assistant/Deputy | YAML | ja | ja (Start/Ende) | laut Auftrag bestätigt | Widerspruch Policy Chair (YAML Hern, Clerk Obernolte) laut Auftrag |
| Congress.gov `/member/{id}` `leadership` | Ämter | JSON | ja | nein (type, congress, current) | Key fehlt | laut Auftrag bestätigt |

#### Clerk-Seite #Leadership (Punkt 4)

- **Abruf:** `https://clerk.house.gov/Members` HTTP 200 (97 404 Byte), ohne Browser, ohne Login.
- **Nachladen:** Der Tab `#leadership1` ist im ausgelieferten HTML **leer** (`<div ... id="leadership1" ...></div>`, Zeile 709). Das Script setzt `MyAppUrlSettings.ViewLeadership = '/Members/ViewLeadership'` (Zeile 721). Das Fragment kommt per Nachladen von diesem Endpunkt; er liefert direkt HTTP 200 `text/html`, ohne Cookie oder Header (Antwortheader `cache-control: no-cache`, kein Datumsfeld).
- **Zusätzlich im Quelltext** von `/Members`: Das Hauptmenü (Zeilen ca. 274-320) enthält dieselben 9 Personen als Namens-Liste, **ohne** BioGuide-Link (nur Link auf Amtsseite). Für den Abgleich daher `ViewLeadership` nutzen.
- **Felder je Amt:** Anzeigename („Rep. Steve Scalise“), Amtstitel (`<p class="title">`), Partei nur über Spalte (`leadership-col republican` / `democratic`), Link `/members/<BioGuide-ID>`, Foto `/images/members/<ID>.jpg`, Website des Amts. **Kein Staat, kein Datum, keine Partei als Feld.** Staat und Partei kommen per ID aus `MemberData.xml`.
- **Ämter heute:** Speaker Johnson (J000299), Majority Leader Scalise (S001176), Majority Whip Emmer (E000294), Conference Chair McClain (M001136), Policy Chair **Obernolte (O000019)**, Minority Leader Jeffries (J000294), Minority Whip Clark (C001101), Caucus Chair Aguilar (A000371), Vice Chair Lieu (L000582).
- **Lücken:** Nicht enthalten sind Assistant Democratic Leader (Neguse steht auf house.gov), Republican Conference Vice Chair/Secretary, weitere Parteiämter (Chief Deputy Whip usw.). Der Clerk zeigt nur die Spitzenämter.
- **Nutzungsbedingungen/robots:** `clerk.house.gov/robots.txt` HTTP 404 (keine Vorgaben). Die gefundene `Terms_of_Service.pdf` ist eine Liste der Dienstzeiten, keine Nutzungsbedingungen. Eine Seite mit Nutzungsbedingungen: unbelegt (`/PrivacyPolicy` im Footer verlinkt, nicht gelesen). `/xml/lists/` blockt mit 403. Es erfolgte keine Umgehung.
- **Aufwand/Robustheit:** Gering (ein GET, 9 `<li class="leadership-box">`, ID per Regex aus `href="/members/…"`). Risiken: Klassen-/Markup-Änderung, Wechsel nur an Stand der Seite erkennbar (Datum selbst aus dem Diff-Datum des Abgleichs ableiten), Endpunkt ist undokumentiert und kann ohne Ankündigung wechseln. Mit Checks absicherbar: genau 1 Speaker, je Partei Leader/Whip, jede ID existiert in `MemberData.xml`.

#### Empfehlung

1. **Primär:** Clerk `/Members/ViewLeadership` monatlich abrufen (ehrlicher User-Agent, 1 Request). Die BioGuide-ID ist eindeutig, die Seite ist die amtliche Referenz und widerspricht house.gov nicht beim Policy Chair.
2. **Ergänzend:** congress-legislators `leadership_roles` für Datum und Nebenämter (Assistant Leader, Vice Chair); bei Konflikt gilt der Clerk, Abweichung als Prüfhinweis melden (Policy Chair).
3. **Wechseldatum:** keine Quelle liefert es zuverlässig; als „erstmals beobachtet am“ im eigenen Datenbestand führen, bei Bedarf nachtragen.
4. **Offen:** CDIR (GovInfo) wegen Key und unbekannter Ausgaben-IDs nicht geprüft; weitere Parteiämter (Neguse u. a.) haben keine maschinenlesbare ID-Quelle außer congress-legislators/Congress.gov.

### Ranking Member aus MemberData.xml ableiten

Stand: Abruf 2026-11-29, `MemberData.xml` mit `publish-date="November 3, 2026"`, 119. Kongress, `majority`=R, `minority`=D.

**Antwort:** Ja, für alle 20 Standing Committees, 2 von 3 Select Committees und alle 109 Unterausschüsse liefert „Minderheit (nach `caucus`) mit `rank="1"`“ genau eine Person. Wo ich das gegen die Ausschuss-Websites geprüft habe (22 Ausschüsse, 44 Unterausschüsse), stimmt sie ohne Ausnahme. Die Regel versagt nur dort, wo das House gar keinen Ranking Member stellt oder der Platz frei ist: bei den 4 Joint Committees (der Ranking Member sitzt dort im Senat) und beim Select Subcommittee QJ00 (Platz 1 der Minderheit fehlt). Ex-officio-Mitglieder und die Parteiführung stören die Regel nicht, weil sie in den Daten nicht als Ausschussmitglieder auftauchen.

#### 1. Definition von `rank`
- Der User Guide definiert `rank` nicht eigenständig. `<committee>` heißt dort „Element indicating current member’s committee assignment and member’s rank in committee“, `<subcommittee>` „… member’s rank in subcommittee“, `@leadership` „Title of position, if the Member has a committee or subcommittee leadership position.“ Zur Frage, ob der Rang je Seite gezählt wird, sagt der Guide nichts (https://clerk.house.gov/member_info/MemberData_UserGuide.pdf, S. 4).
- Die Daten zeigen es: Die Ränge laufen je Seite getrennt von 1 bis n. In 131 von 136 Codes ist das für beide Seiten lückenlos und ohne Doppelungen erfüllt.
- 5 Abweichungen, alle auf der D-Seite: EC00 Ränge 7–10, IT00/JL00/JP00 je Ränge 4–5, QJ00 Ränge 2–3. In Joint Committees wird also durchgehend gezählt, erst R, dann D.
- Ein leerer `rank=""` kommt 6-mal vor, immer als `<committee rank=""/>` ohne `comcode`, also ohne jede Ausschusszuordnung: J000299 Johnson, S001176 Scalise, J000294 Jeffries, C001101 Clark, P000197 Pelosi, W000832 Wahab.
- In 32 Fällen weicht die Zahl der Mitglieder von `<ratio>` ab, etwa AG00 D mit 24 statt 25. Die Ränge sind trotzdem lückenlos, offene Plätze werden also nachnummeriert.

#### 2. Mehrheit Rang 1 = Chair?
- Ja in 131 von 136 Codes: Genau eine Person trägt Chair, Chairman oder Chairwoman, und sie hat R-Rang 1.
- Kein D-Mitglied trägt überhaupt ein `leadership`-Attribut.
- Ausnahmen (Joint Committees): IT00 R1 S001195 Jason Smith ist „Vice Chairman“, JP00 R1 S001213 Steil „Vice Chair“; der Chair sitzt jeweils im Senat (Crapo bzw. McConnell laut `committee-membership-current.yaml`).
- Bei EC00, JL00 und QJ00 ist R1 zwar Chair, aber es gibt keinen D-Rang 1.

#### 3. Parteiführung (ViewLeadership, 9 Personen)
| Amt | BioGuide | Einträge (Code Rang leadership) |
|---|---|---|
| Speaker Johnson | J000299 | keine (`rank=""`) |
| Majority Leader Scalise | S001176 | keine (`rank=""`) |
| Majority Whip Emmer | E000294 | BA00 8; BA21 2 Vice Chairman |
| Conference Chair McClain | M001136 | BA00 26; BA10 9; BA16 11; ED00 10; ED02 7; ED13 7 |
| Policy Chair Obernolte | O000019 | BU00 14; IF00 19; IF14 11; IF16 11; IF17 5; SY00 5; SY15 1 Chair |
| Minority Leader Jeffries | J000294 | keine (`rank=""`) |
| Minority Whip Clark | C001101 | keine (`rank=""`) |
| Caucus Chair Aguilar | A000371 | AP00 13; AP02 4; AP20 5 |
| Caucus Vice Chair Lieu | L000582 | FA00 7; JU00 6; JU03 3 |

- Im Geheimdienstausschuss IG00 stehen weder Johnson noch Jeffries. Dort ist D-Rang 1 H001047 Himes, R-Rang 1 C001087 Crawford (Chairman).
- Dass Speaker und Minority Leader nach House Rule X ex officio Mitglieder sind, habe ich nicht selbst an der Regel geprüft (unbelegt). Wichtig ist hier nur: In den Daten tauchen sie nicht auf.
- Kein Mitglied der Parteiführung erhält durch die Regel einen falschen Rang-1-Treffer.

#### 4. Ex officio
- Der Text `com-header-text` (in 10 Varianten) kündigt an, dass Chair und Ranking Member Mitglieder aller Unterausschüsse sind. In den Daten stehen sie dort aber nicht:
  - Der Chair des Hauptausschusses fehlt in allen 109 Unterausschüssen, der Ranking Member in 105.
- In den 4 übrigen Fällen ist er regulär eingeteilt: AP07 D000216 DeLauro Rang 1 von 7 (dort tatsächlich Ranking Member, Website bestätigt), HA27 Morelle 2 von 2, RU04 McGovern 2 von 2, II06 Huffman 7 von 10.
- Es gibt also keine Fehltreffer durch Ex-officio-Einträge.

#### 5. Gegenprobe
- `committee-membership-current.yaml` (Commit 2026-11-04): Bei allen 136 Codes stimmt der Ranking Member mit der Regel überein. Das ist aber keine unabhängige Bestätigung: `scripts/committee_membership.py`, Z. 151–156, setzt „Ranking Member“ selbst aus `rank == 1` und Minderheit (über `caucus`).
- Ausschuss-Websites, abgerufen per curl mit eigenem User-Agent (`research-check/1.0 (curl)`), ohne Sperren: 22 Hauptausschüsse, alle mit Treffer.
  - Agriculture Craig, Appropriations DeLauro, Armed Services Smith, Financial Services Waters, Budget Boyle
  - Education and Workforce Scott, Foreign Affairs Meeks, Oversight Garcia, Homeland Security Thompson, Energy and Commerce Pallone
  - Natural Resources Huffman, Judiciary Raskin, Transportation Larsen, Rules McGovern, Small Business Velázquez
  - Ethics DeSaulnier (ethics.house.gov/about/committee-members), Science Lofgren, Veterans Takano, Ways and Means Neal
  - Intelligence Himes, China-Ausschuss Khanna, House Administration Morelle
- 44 Unterausschüsse, alle mit Treffer (Quelle `democrats-<ausschuss>.house.gov/subcommittees/…`): alle 12 AP (z. B. AP02 McCollum, AP20 Clyburn), je 6 IF, HM, JU, je 5 VR, II, 4 ED. Bei HM08 ist Ramirez nur als Erste gelistet, ohne den Titel „Ranking Member“.

#### 6. Sonderfälle
- **Ethics SO00** hat 5:5 Sitze, trotzdem trägt die Mehrheit den Chair. D-Rang 1 ist D000623 DeSaulnier, laut Website „Ranking Member“. Die Regel greift also auch hier.
- **Joint Committees** (EC00, IT00, JL00, JP00): Es gibt keinen D-Rang 1, und der Ranking Member ist laut YAML ein Senator (EC00 Hassan H001076; IT00 Wyden und JL00/JP00 Padilla sind dort Rang 1 der Minderheit, aber ohne Titel).
- **Select Committees:** IG00 und ZS00 verhalten sich normal. QJ00 hat 3 D-Sitze, aber nur Crockett (Rang 2) und Moskowitz (Rang 3). Rang 1 ist frei; warum, ist unbelegt.
- **Co-Chairs:** In der XML gibt es keine. In der YAML steht einmal „Cochairman“, das stammt aus dem Senat und ist nicht geprüft.
- **Unabhängige:** K000401 Kiley mit `party`=I und `caucus`=R gehört zur R-Seite. Er ist ED14 Rang 1 „Chairman“ und wird in den R-Rängen fortlaufend mitgezählt. Die Seite muss deshalb über `caucus` bestimmt werden, nicht über `party`.

#### Alle Ausnahmen
- EC00, IT00, JL00, JP00: kein Ranking Member im House; D-Ränge laufen ab 4 bzw. 7 weiter.
- IT00, JP00: R-Rang 1 ist Vice Chair, nicht Chair.
- QJ00: D-Rang 1 nicht besetzt.

#### Verlässliche Regel
Ranking Member eines Codes ist das Mitglied, dessen `caucus` gleich `title-info/minority` ist und das `rank="1"` hat, aber nur unter zwei Bedingungen:
- der Ausschuss bzw. der übergeordnete Ausschuss ist nicht `type="joint"`,
- es gibt genau einen solchen Treffer.

Gibt es keinen Treffer, gilt der Platz als „nicht besetzt / nicht im House“ und es wird nicht geraten. Als Plausibilitätsprüfung sollte zusätzlich gelten: Der Mehrheits-Rang 1 trägt Chair, Chairman oder Chairwoman. Ist das nicht so, den Code zur Prüfung markieren.

### US Senate: Quellen für Stammdaten, Ausschüsse und Parteiführung

Stand 2026-11-29. Abruf mit `curl` und ehrlichem User-Agent `Congresstracker-research/1.0`. Sperren wurden nicht umgangen.

#### 1. Stammdaten
| Quelle | Inhalt | Format | BioGuide-ID? | Rang/Rolle? | Abruf heute | Belege |
|---|---|---|---|---|---|---|
| `senate.gov/general/contact_information/senators_cfm.xml` | 100 `member`: Name, Partei, Staat, Class, Adresse, Web | XML | ja (`bioguide_id`) | nur `leadership_position` (siehe 3.) | 200, `Last-Modified` 2026-11-18 | Eigener Abruf; 100 Einträge gezählt, Felder `member_full, last_name, first_name, party, state, address, phone, email, website, class, bioguide_id` |

Bestätigt. Es gibt keine Austrittsinfo (nur aktuelle Senatoren), Wechsel folgen aus dem Monatsvergleich.

#### 2. Ausschüsse und Unterausschüsse
| Quelle | Inhalt | Format | BioGuide-ID? | Rang/Rolle? | Abruf heute | Belege |
|---|---|---|---|---|---|---|
| `senate.gov/general/committee_membership/committee_memberships_SSFI.xml` | Mitglieder je Ausschuss | XML | laut Skript ja (unbelegt, nicht abrufbar) | ja laut Skript | **403** (AkamaiGHost, „Access Denied“) | curl-Header `Server: AkamaiGHost`, `X-Reference-Error` |
| dieselbe URL mit `.htm` und `.json` | HTML-Mitgliederseite | HTML | unbelegt | unbelegt | 403 | eigener Abruf |
| `senate.gov/robots.txt`, `/`, `/committees/`, `/general/committee_assignments/assignments.htm` | Übersichten | HTML | unbelegt | unbelegt | je 403 | eigener Abruf |
| `finance.senate.gov/` (Ausschuss-Subdomain) | Ausschussseite | HTML | unbelegt | unbelegt | 403 | eigener Abruf |
| `senate.gov/legislative/LIS_MEMBER/cvc_member_data.xml`, `/legislative/LIS/...` (LIS) | Abstimmungs- und Mitgliederlisten | XML | unbelegt | unbelegt | 403 | eigener Abruf |
| GovInfo Congressional Directory (`govinfo.gov/app/collection/cdir`) | Verzeichnis inkl. Senate-Ausschüsse | Web-App (SPA), PDF/XML je Paket | unbelegt (Namen) | unbelegt | Seite 200 (nur JS-Hülle); geratene Paket-URL 302 → `/error` | Paket-ID nicht ermittelt, Inhalt **unbelegt** |
| `api.govinfo.gov/collections/CDIR/...` | Paketliste | JSON | – | – | 200, aber nur HTML-Hülle; API-Key nötig (unbelegt) | eigener Abruf |
| Congress.gov API `api.congress.gov/v3/committee/senate` | Ausschüsse, Mitglieder | JSON | ja laut Doku (unbelegt) | unbelegt | 401 `API_KEY_MISSING` (Key kostenlos) | eigene Antwort |
| `congress.gov/committees` (Web) | Ausschussseiten | HTML | – | – | 403 (Challenge) | eigener Abruf |

Ergebnis: Auf senate.gov ist jeder Ausschuss-Pfad für Programme gesperrt (403). Ein anderer amtlicher, ohne Schlüssel abrufbarer Weg ist nicht belegt. Offen bleiben Congress.gov-API (Key nötig, ob Mitglieder mit Rolle enthalten, ungeprüft) und Congressional Directory (Paket-URL ungeprüft, erscheint nur zweijährlich).

#### 3. Parteiführung
| Quelle | Inhalt | Format | BioGuide-ID? | Rang/Rolle? | Abruf heute | Belege |
|---|---|---|---|---|---|---|
| `senators_cfm.xml`, Feld `leadership_position` | 5 Ämter bei 5 Senatoren | XML | ja | Titel als Text | 200 | Werte: `Majority Leader` (Thune T000250), `Majority Whip` (Barrasso B001261), `President Pro Tempore` (Grassley G000386), `Democratic Leader Chair of the Conference` (Schumer S000148, zwei Ämter in einem String), `Democratic Whip` (Durbin D000563) |
| `senate.gov/senators/leadership.htm`, `/about/origins-foundations/leadership-officers.htm` | vollständigere Liste | HTML | unbelegt | unbelegt | 403 | eigener Abruf |

Es fehlen u. a. Republican Conference Chair, Policy-Ausschuss-Vorsitze und Vice Chairs. Eine vollständigere amtliche Liste ist nicht abrufbar. Der Titel ist kein sauberes Einzelfeld und muss am Leerzeichen/„Chair of“ zerlegt werden.

#### 4. Ausweichquelle `unitedstates/congress-legislators`
| Punkt | Befund | Beleg |
|---|---|---|
| Aktualität | letzter Commit an `committee-membership-current.yaml`: 2026-11-04 („Ran committee_membership.py“); davor 2026-09-02, 2026-07-15 | `gh api repos/unitedstates/congress-legislators/commits?path=committee-membership-current.yaml` |
| Inhalt | Senate-Ausschüsse (93 Schlüssel `S*`), je Mitglied `bioguide`, `rank`, `party` (majority/minority), `title` (Chairman, Ranking Member, Vice Chairman, Ex Officio) | JSON-Fassung `unitedstates.github.io/.../committee-membership-current.json` 200; yaml auf raw.githubusercontent.com 200 |
| Lizenz | CC0 | Aufgabenstellung, `LICENSE` im Repo nicht erneut geprüft |
| Abruf in Skript | `scripts/committee_membership.py` Z. 166: Index `https://www.senate.gov/pagelayout/committees/b_three_sections_with_teasers/membership.htm`; Z. 179: `.../committee_memberships_%s.htm`; Z. 194: `.../committee_memberships_%s.xml` | Quelltext |
| User-Agent | `scripts/utils.py` Z. 253: `scraper.user_agent = "the @unitedstates project (https://github.com/unitedstates/congress-legislators)"`, scrapelib, 60 Anfragen/Minute, 3 Wiederholungen | Quelltext |
| Warum es dort funktioniert | **unbelegt**: Im Repo (Python, Markdown) keine Doku zu 403 oder Sperren. Vermutung (unbelegt): Akamai blockt je nach Herkunfts-IP oder Client-Merkmalen; der Lauf geschieht von einem anderen Rechner. | grep nach `403|block|user.?agent` ohne Treffer zu senate.gov |
| Sonst | Der Sync liegt monatlich bis zweimonatlich; Lauf ist manuell („Ran committee_membership.py“), kein CI | Commit-Abstände |

#### Empfehlung (analog zum House)
1. **Stammdaten und Führung:** `senators_cfm.xml` monatlich abrufen. Das sind BioGuide-ID, Name, Partei, Staat plus die 5 Führungsämter. Die Wechsel ergeben sich aus dem Vergleich mit dem Vormonat.
2. **Ausschüsse:** Die amtliche Quelle ist gesperrt, also wird sie nicht umgangen. Als Quelle `committee-membership-current.json` (bzw. yaml) aus congress-legislators nehmen, ein Abruf ohne Sperre, BioGuide-ID, Rang und Titel enthalten. Nachteil: Stand bis zu 2 Monate alt, abhängig von Wartenden. Das Datum des letzten Commits je Lauf mitspeichern.
3. **Zusätzlich prüfen (offen):** Congress.gov-API mit kostenlosem Key (Mitglieder/Rollen je Senate-Ausschuss) und Congressional Directory als zweijährliche Gegenprobe.
4. **Parteiführung vollständig:** Es gibt keine abrufbare amtliche Quelle; Republican Conference Chair u. ä. bleiben vorerst unabgedeckt (Nebenämter sind laut Entscheidung nicht nötig).
5. Optional: höflich Anfrage an das Senate Help Desk, ob ein Zugang für Programme erlaubt ist (unbelegt, nicht gestellt).

### v1: Ausschüsse, Unterausschüsse und Besetzung (House und Senate)

Belege: v1 = `/home/bene/Nextcloud/Projekte/bmb_trdprg/congress_tracker` (Checkout `main`), `pre-stufe1` = gelöschter Code. Stand der Prüfung gegen den Code, Wegweiser `datenherkunft.md` Nr. 9–20.

**Zeitlinie:** Bis 2026-11-13 speiste ein Roster-CSV-Pfad (PDF bzw. XML, Namensabgleich) die Pipeline (`pre-stufe1:utils/name_matcher.py:57-58`). Mit Commit `be78235` (2026-11-13) ersetzt `scripts/build_reference_data.py` ihn für beide Kammern durch congress-legislators (BioGuide-ID). Der Roster-Pfad blieb als totes Beiwerk (SCR-7, `docs/sanierung/audit.md:192`).

#### Gemeinsamer Hauptpfad (beide Kammern, in Pipeline genutzt)
| Quelle | Weg | Felder | Ablage | in Pipeline genutzt? | Belege |
|---|---|---|---|---|---|
| congress-legislators `committees-current.yaml` (Ausschüsse und Unterausschüsse) | raw.githubusercontent.com an gepinntem Commit; `urllib` (`_http`), manuell per `build_reference_data.py [--source-commit]` | `thomas_id`, `type` (house/senate/joint), `name`; Unterausschuss-ID = Eltern-ID + Sub-ID, `parent_committee_id` | `data/reference/committees.csv` (congress, committee_id, chamber, parent_committee_id, name); Roh-YAML `raw/119/` | ja, `utils/reference_data.py` | `build_reference_data.py:182-191`, `:44`, `utils/reference_data.py:27` |
| `committee-membership-current.yaml` (Besetzung) | je Kongress alle Git-Commits der Datei über `api.github.com/.../commits?path=` (31 Stände 2025-01-04 bis 2026-11-04), jeder Stand roh geladen, in `data/reference/_cache` | BioGuide-ID, `party` → `side` (majority/minority), `rank`, `title`, `chamber` → `member_chamber`; Unterausschüsse über zusammengesetzte ID | `data/reference/committee_memberships.csv` (4.110 Zeilen, `first_seen`, `last_seen`); nur jüngste YAML in `raw/119/`, Snapshot-Liste im `manifest.json` | ja, Schlüssel `(congress, bioguide_id)`; aber `first_seen`/`last_seen` ignoriert (CM-15) | `build_reference_data.py:95-106`, `:194-207`, `:45`; `utils/reference_data.py:68,85-105`; audit.md:172 |

Rollen: Rohtitel (Chairman, Chairwoman, Chair, Vice Chair/Chairman, Ranking Member, Ex Officio) werden beim Laden ebenenabhängig normalisiert: Ausschuss „Chairman/Vice Chairman“, Unterausschuss „Chair/Vice Chair“ (`reference_data.py:31-38`). Danach Umweg über den F2-String (ID → Name → Parse → ID, CM-11) und `tags/committee_tag.py:18-40` (Cochairman zählt als Chairman, Rollenschlüssel `committee_*`/`subcommittee_*`). Ob die Zeile ein House- oder Senate-Mitglied ist, steht nur in `member_chamber`/Ausschuss-`chamber`.
Takt: nur manuell, kein Timer. Ein Kongresswechsel braucht neuen Commit-Pin und neue `REFERENCE_CONGRESSES` in `config/settings.py` (CM-2/SCR-6, audit.md:151).
Verlauf: Vereinigung aller Stände; ein Austritt erscheint nur als `last_seen` < jüngster Stand, die Rolle stammt aus dem letzten Vorkommen (`build_reference_data.py:194-195`). Kein Verlauf der Rollen über die Zeit.

#### House
| Quelle | Weg | Felder | Ablage | in Pipeline genutzt? | Belege |
|---|---|---|---|---|---|
| Clerk `committee_info/scsoal.pdf` (Roster aus PDF) | PDF manuell abgelegt (`scrapers/house_pdf_parsing_tool/`), Parser `pdfplumber` mit Koordinaten und Schriftgrößen; Rohsicherung zusätzlich mit curl_cffi (`--official-snapshot`) | Name (Namensabgleich, keine BioGuide-ID), Partei, Staat, Rolle (Regex), Ausschuss und Unterausschüsse als F2-String; Rang nur implizit | `data/mappings/house_member&(sub)committees.csv` (436 Personen, 2026-06-12); `data/raw/119/official/house_scsoal.pdf` | früher ja (Namensabgleich `name_matcher.py:57`); nach `be78235` nein, nur noch Zeilenzahl im Bericht | `parse_house_committee_pdf.py:30-36` (Rollen-Regex), `:877`; `build_reference_data.py:109-126`; `settings.py:422` |
| `us_house_all_committees.csv` (Struktur-Orakel, 115 Zeilen) | manuell aus demselben PDF | Ausschuss/Unterausschuss-Namen | `data/mappings/` | nur zur Validierung des Parsers (`validate_house.py`), nicht unabhängig | `datenherkunft.md` Nr. 12 |
House-Rang und Ranking Member kommen im Hauptpfad aus congress-legislators (`rank`, `title` „Ranking Member“); das PDF-Parsing ist nur Altbestand (SCR-7, Seiten hart 4–56, Parser 4–58).

#### Senate
| Quelle | Weg | Felder | Ablage | in Pipeline genutzt? | Belege |
|---|---|---|---|---|---|
| Senate-PDF „Committee Membership List“ (2026-02-08) | manuell vom Browser gedruckt (Gesamt-PDF und 26 Einzel-PDFs), Parser pdfplumber (Schriftart: Rolle kursiv) | Name „Last, First (ST)“, Rolle, Sub; Namensabgleich | `pre-stufe1:scrapers/senate_pdf_parsing_tool/` und `joint_committees_senators.csv` | früher ja; ersetzt durch XML (`e9380a7`, 2026-06-09), dann gelöscht (`8df141e`) | `pre-stufe1:.../senate_pdf_info.md:1-20`; `datenherkunft.md` Nr. 15 |
| senate.gov Membership-XML je Ausschuss (`.../committee_memberships_{code}.xml`) | **curl_cffi mit `impersonate="chrome"`** (Akamai prüft TLS-Fingerprint; requests/curl = 403); Discovery der Codes aus Dropdown von `membership_assignments.htm`, Sanity-Gate ≥10, Manifest-Diff (+NEU/−ENTFALLEN); manuell | Name, Staat, `<position>` → Rolle (`Ranking`→Ranking Member, Chairman/Vice, Cochairman, Ex Officio, Sub: Chair), Majority/Minority; kein BioGuide | `scrapers/senate_committee_xml/raw/*.xml` (26, Stand 2026-06-08, committet); `parse_senate_xml.py` → `data/mappings/senate_member&(sub)committees.csv` (100 Personen) | früher ja (Roster); nach `be78235` nein | `fetch_senate_xml.py:1-35,37-45,120-135`; `parse_senate_xml.py:28-50`; `data/reference/raw/119/manifest.json` |
| `us_senate_all_committees.csv` (71 Zeilen) | Herkunft unbekannt (`8ea4697`) | Namen | `data/mappings/` | nur Parser-Validierung | `datenherkunft.md` Nr. 13 |
**Sperre:** Der curl_cffi-Weg lief am 2026-06-08 (26 Dateien, Manifest `fetched_at`). Am 2026-11-13 lieferte derselbe Code (`snapshot_official`, `build_reference_data.py:109-126`) HTTP 403; Fehler steht im Manifest (`official_snapshot.senate_xml_error`) und in `pre-stufe1:docs/reviews/t3-1b43496c/entscheidungen.md:11`. Der Weg ist also nicht verlässlich, die Aussage „heute 200 mit curl_cffi“ in `datenherkunft.md` Nr. 11 ist unbelegt. Die Senate-Besetzung im Hauptpfad kommt aus congress-legislators, nicht aus senate.gov.

#### Lehren für v2
1. Besetzung und Struktur beider Kammern aus einer ID-basierten, lizenzfreien Quelle (BioGuide-ID, CC0); Namensabgleich über PDF/XML nicht übernehmen.
2. senate.gov hinter Akamai nicht als Pipelinequelle planen: curl_cffi lief einmal, später 403; manuelle PDF-Ausdrucke sind nicht reproduzierbar.
3. `first_seen`/`last_seen` und Snapshot-Liste von Anfang an in der Auswertung verwenden (Mitgliedschaft zum Handelsdatum, CM-15), nicht nur speichern.
4. Schlüssel immer `(congress, committee_id)`; ID bedeutet je Kongress etwas anderes. Kongress 120 ab 2027-01-03 vorab einplanen (CM-2).
5. Rollen einmal normalisieren (Seite, Rang, Rolle als Felder) statt F2-String-Roundtrip (CM-11) und ebenenabhängige Schreibweisen.
6. Elternausschüsse ohne Branchenzuordnung und fehlende Rangfolge (CM-5/E4) früh klären; Aktualisierung automatisieren statt manueller Commit-Pins.

### congress-legislators (CL) als einzige Quelle für House und Senate? Prüfung vom 2026-11-29

**Antwort:** Inhaltlich deckt CL alle vier Bedarfe für beide Kammern ab, und heute stimmen die House-Daten fast vollständig mit dem Clerk überein (2523/2523 Ausschusssitze, 0 Abweichungen bei Rang und Titel). Die Schwäche liegt bei der Aktualität: Ein- und Austritte kommen meist nach 1 Tag, Ausschüsse aber nur alle 36 Tage (Median, max. 86), und Parteiämter werden kaum gepflegt (House-Policy-Chair seit mindestens 7 Monaten falsch). Im Senate ist CL für Amtsdaten und Ausschüsse ohnehin die einzige maschinenlesbare Quelle; als alleinige Quelle für beide Kammern verfehlt CL aber den Abgleich alle 14 Tage, an 67 % der Tage waren die Ausschussdaten älter als 14 Tage.

Belege: CL-Commits unter `github.com/unitedstates/congress-legislators/commit/<hash>`, Skript `scripts/committee_membership.py` in Stand `2b1fe72` (main, 2026-11-22). Amtlich abgerufen am 2026-11-29: `MemberData.xml` (publish-date „November 3, 2026“), `ViewLeadership`, `senators_cfm.xml`. Ältere Clerk-Stände stammen aus der Wayback Machine (web.archive.org, Zeitstempel genannt).

| Bedarf | House: CL vs. amtlich | Senate: CL vs. amtlich |
|---|---|---|
| 1 Stammdaten (ID, Name, Partei, Kammer, Staat, Distrikt/Klasse) | ✅ 439/439 gleich, 2 Formabweichungen | ✅ 100/100 gleich, 1 Namensabweichung |
| 2 Ein-/Austritte, Parteiwechsel | ✅ Median 1 Tag Verzug (23 Fälle); ⚠️ Grund (Tod/Rücktritt) fehlt, 4 Enddaten ±1 Tag | ⚠️ nur CL hat Daten; 0–2 Tage Verzug (7 Fälle), amtliches Datum nicht prüfbar |
| 3 Ausschüsse, Rolle, Seite, Rang | ✅ heute identisch; ⚠️ nur alle 36 Tage aktualisiert | ⚠️ nicht prüfbar (403); Rang nur gezählt; eine Senatorin fehlte 113 Tage |
| 4 Parteiführung | ⚠️ 8/9 richtig, Policy Chair falsch | ✅ 5/5 richtig; ⚠️ 249 Tage verspätet eingetragen |

#### A. Vollständigkeit heute
- **House, Stammdaten:** 439 Mitglieder in CL (`type: rep`) = 439 IDs in MemberData, dazu 2 Vakanzen (FL20, TX23) in beiden. Partei, `caucus`, Staat und Distrikt stimmen bei allen; auch Kiley (K000401) steht beidseitig auf `I`/Caucus `R`. Abweichungen:
  - R000600, Staat: CL `AS`, Clerk `AQ` (unterschiedliches Kürzel für American Samoa)
  - W000832, `official_full`: CL fehlt, Clerk „Aisha Wahab“
- **House, Ausschüsse:** 2523 Sitze in beiden Quellen, Schnittmenge 2523, 0 Abweichungen bei Rang, Seite und Titel. 131 Titel „Ranking Member“ gibt es nur in CL, sie werden dort abgeleitet (siehe C). Die Übereinstimmung ist erwartbar, denn CL liest dieselbe Datei (Skript L66) und lief am 2026-11-04 (`9726171`), einen Tag nach dem Clerk-Stand.
- **Senate, Stammdaten:** 100 = 100 BioGuide-IDs, Partei, Staat und Klasse sind alle gleich. Abweichung: G000608, Nachname: CL „Graham Nordone“, senate.gov „Graham“.
- **Senate, Ausschüsse:** CL hat 21 Ausschüsse, 72 Unterausschüsse und 1362 Sitze; jeder der 100 Senatoren hat mindestens einen. Ein amtlicher Abgleich ist nicht möglich, weil die Ausschuss-XML von senate.gov 403 liefert (nicht umgangen).
- **Parteiführung:** House: H001082 (Hern) ist in CL Republican Policy Committee Chair, der Clerk nennt O000019 (Obernolte). Die übrigen 8 Ämter stimmen. Senate: alle 5 stimmen (Thune, Barrasso, Grassley, Schumer, Durbin).

#### B. Aktualität
- **`legislators-current.yaml`:** 75 Commits an 47 Tagen (2025-01-01 bis 2026-11-29); Abstand Median 7,5 Tage, max. 68 Tage (2025-05-21 bis 07-28).
- **`committee-membership-current.yaml`:** 31 Commits an 28 Tagen, davon 17 echte Skriptläufe; der Rest sind Handlöschungen ausgeschiedener Mitglieder. Abstände zwischen den Läufen: Median 36,5 Tage, max. 86 (2025-06-17 `65259e4` bis 2025-09-11 `5de69ba`). An 459 von 682 Tagen (67 %) war der letzte Lauf älter als 14 Tage.
- **Ein- und Austritte im House**, Clerk-Datum (`sworn-date` / `pred-vacate-date`) gegen CL-Commit, Verzug in Tagen: Waltz 9 (`46eea11`), Turner 0 (`141c39d`), R. Grijalva 1 (`7a88eb0`), Patronis und Fine je 2 (`697832d`), Connolly 0 (`6ac17cb`), M. Green 8 (`3c7c72d`), Walkinshaw 1 (`9e26acf`), A. Grijalva 2 (`b5e8d42`), **Sherrill 47** (`dbcec15`), Van Epps 1 (`82b1eac`), Greene 1 (`6530e8d`), LaMalfa 0 (`c8a3b6a`), Menefee 1 (`5bbfc5d`), Swalwell 0 (`7473925`), Fuller 1 (`d518626`), Gonzales 1 (`5ff3dc2`), Mejia 1 (`4861ba4`), Cherfilus-McCormick 1 und D. Scott 0 (`a9ee69e`), Gallagher 1 (`8a54982`), Blair 1 (`2cf2dad`), Wahab 0 (`811bf44`). Ergebnis: 23 Fälle, Median 1 Tag, 20 von 23 innerhalb von 2 Tagen.
  - Enddaten ±1 Tag (CL gegen Clerk): T000489 03-04 / 03-05, G000590 07-21 / 07-20, L000578 2026-01-05 / 01-06, S001157 2026-04-21 / 04-22.
  - Parteiwechsel Kiley: CL-Datum 2026-03-09, eingetragen am 2026-03-24 (`8acd897`), also 15 Tage später. Ein amtliches Datum gibt es nicht (unbelegt).
  - Blair stand rund 5 Stunden mit falscher Partei in CL (`2cf2dad`, korrigiert in `811bf44`).
  - Den Grund des Ausscheidens kennt CL nicht. Issue #15 („reason for a term ending“) ist seit 2013 offen, und `how` ist nur bei 1 von 11 House-Nachwahlen gesetzt. Der Clerk führt den Grund in `predecessor-info cause`.
- **Senate**, Datum aus CL (amtlich nicht prüfbar): Vance 0 (`06566df`), Justice 2 (`41bb6e8`), Rubio 2 (`c9f7c34`), Husted und Moody 1 (`f3da29c`), Mullin/Armstrong 1–2 (`239e0c0`), Graham 1 (`d0fa668`), Graham Nordone 1 (`f6438c0`); Moodys Sieg in der Nachwahl am 2026-11-03 folgte nach 11 Tagen (`51aa716`).
- **Ausschüsse zu Beginn des 119. Kongresses**, Clerk (Wayback) gegen CL, jeweils House-Sitze:
  - Hauptausschüsse: Clerk 762 Sitze am 2025-01-17, CL 754 am 2025-01-21 (`c9550e5`), also **4 Tage** später.
  - Erste 16 Unterausschüsse: Clerk am 2025-02-14, CL am 2025-03-04 (`7a6f065`), **18 Tage** später.
  - Unterausschüsse vollständig (1554 Sitze, 107): Clerk am 2025-03-13, CL am 2025-04-04 (2420 Sitze, `c56f57e`), **22 Tage** später.
  - Senate: 413 Hauptsitze ab 2025-01-17 (`9fb206b`), Unterausschüsse ab 2025-01-28 und vollständig erst am 2025-04-04.

#### C. Rang und Rollen (Skript `scripts/committee_membership.py`, Stand `2b1fe72`)
- **House:** Rang und Titel stammen 1:1 aus MemberData, `membership["rank"] = int(cm.attrib["rank"])` (L147), Titel aus `leadership` (L149–150). Nur wenn dieses Attribut fehlt, wird abgeleitet (L151–156): `#xml doesn't contain ranking member titles` → Rang 1 der Mehrheit = „Chair“, der Minderheit = „Ranking Member“. Die Seite ergibt sich aus `caucus`, verglichen mit dem Caucus des ersten Chair-Inhabers (L114, L129–130). Das ist dieselbe Regel wie im Teilentscheid zu #13. „Ex Officio“ kommt im House in keiner der beiden Quellen vor.
- **Senate:** Der Titel kommt aus `<position>` (L266–268). Der Rang wird gezählt, `count_by_party[party] += 1; entry["rank"] = count_by_party[party]` (L285–286), und zwar in der Reihenfolge der XML. Laut Kommentar ist das „a rough seniority order“ (L259); auch das README nennt den Rang „essentially approximate“ (README L316).
  - Rang 1 passt zum Titel: Bei der Mehrheit ist es überall „Chairman“, bei der Minderheit 87-mal „Ranking Member“ und 4-mal ein Sonderfall (Vice Chairman bzw. Co-Chair in SLIA, SLET, SLIN, SCNC).
  - Die 118 Ex-officio-Sitze erhalten einen gezählten Rang am Listenende (z. B. SSAF13: B001236, Rang 7).
  - Ränge ab 2 sind damit nicht amtlich belegt.
- **Senate, Zuordnung:** Senatoren werden über (Staat, Nachname) zugeordnet (L52–53, L273–275). Wer nicht passt, fällt still heraus. G000608 fehlte so vom Amtsantritt (2026-07-14) bis zum 2026-11-04, also **113 Tage** in 2 Läufen (`f9e4eda`, `46b3d14`). Behoben hat das PR #1065 mit einer Sonderregel (L272).

#### D. Parteiführung (`leadership_roles`)
- **Abdeckung:** House 9/9, dazu ein Nebenamt (Assistant Minority Leader N000191). Senate 5/5, dazu 13 Nebenämter. Die Titel sind CL-eigene Bezeichnungen, etwa „Senate Minority Leader“ statt „Democratic Leader Chair of the Conference“ (PR #1015: „Titles match what's used for previous positions … not the official titles“).
- **Verspätung:** Für den 119. Kongress kamen alle Ämter erst am 2025-09-09 (`59e569d`, PR #1015 eines Freiwilligen), **249 Tage** nach dem 2025-01-03. Seitdem gab es keine Änderung an Parteiämtern.
- **Hern oder Obernolte:** Der Clerk zeigte Hern noch am 2026-02-06 und Obernolte ab dem 2026-04-22 (Wayback). CL führt Hern bis heute ohne Enddatum, also seit mindestens 221 Tagen falsch.

#### E. Risiken
- **Pflege:** 185 Commits seit 2025 von 24 Autoren, davon 64 (35 %) von Joshua Tauberer (`JoshData`), der die meisten Wechsel einträgt. README L28: „manual edits by volunteers“. JoshData in #1026: „the files are maintained substantially by hand“.
- **Zustand:** Nicht archiviert, letzter Push 2026-11-22, 78 offene Issues und PRs. Datenbezogen:
  - PR #1010 „Run committee_membership.py“ ist seit 2025-07-15 offen.
  - #1066: Der Clerk selbst hinkte um 11 Unterausschuss-Sitze hinterher.
  - #1072: Die JSON/YAML-Kopien auf `unitedstates.github.io` sind veraltet; man sollte `main` direkt lesen.
  - PR #1068 (Senate-Nachwahlen) ist noch ein Entwurf.
  - Hinweise auf eine geplante Einstellung habe ich nicht gefunden (unbelegt).
- **Abhängigkeit:** Ruht CL, bleiben die Daten auf dem alten Stand, ohne Fehlermeldung und ohne Datumsangabe in der Datei (README L291: „as of the date of the last update“). Unser Abgleich sähe dann einfach „keine Änderung“. Erkennen ließe sich das nur am Commit-Datum oder an einem Vergleich mit den amtlichen Listen. Für Senate-Ausschüsse und Senate-Amtsdaten gibt es keinen maschinenlesbaren Ersatz.

#### Empfehlung (ohne Entscheidung)
- **Variante 1, CL allein für beide Kammern:** Das ist am einfachsten, ein Format und ein Abruf. Der Preis: Ausschüsse sind im Mittel 5 Wochen alt, die Parteiämter unzuverlässig, und der Grund des Ausscheidens fehlt.
- **Variante 2, amtlich plus CL (naheliegend):** Fürs House bleiben MemberData.xml und ViewLeadership wie beschlossen (aktueller, mit Grund und vollständigem Rang). Für den Senate dient CL als Quelle für Amtszeiten und Ausschüsse. `senators_cfm.xml` kontrolliert dabei Stammdaten und die 5 Parteiämter, eine Kontrolle meldet Senatoren ohne Ausschuss, und das Alter des letzten CL-Commits wird überwacht.
