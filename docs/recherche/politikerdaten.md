# Datenquellen für Politikerprofile

Stand 2026-11-29. Recherche zu „Datenquellen für Politikerprofile recherchieren“ (#11). Die Entscheidung fällt in „Datenquellen für Politikerprofile wählen“ (#13).
Die Belege (URLs) und alle Einzelheiten stehen in [politikerdaten-details.md](politikerdaten-details.md).

**Kurz gesagt:** Eine kostenlose Gemeinschaftsdatenbank (congress-legislators) liefert fast alles für beide Kammern. Die amtlichen Listen von House und Senate taugen gut zur Kontrolle. Das rechtliche Datum eines Wechsels gibt es nur teilweise maschinenlesbar, der Rest ist Handarbeit.

## 1. Begriffe

| Begriff | Bedeutung |
|---|---|
| **BioGuide-ID** | Lebenslange Kennung jedes Kongressmitglieds, z. B. `M001242`. Sie wird vom Kongress vergeben, gilt für beide Kammern und bleibt bei einem Kammerwechsel gleich. Sie ist der Schlüssel unserer Profildateien. |
| **Stammdaten** | Die Grunddaten einer Person, die sich selten ändern: BioGuide-ID, Name und Partei. |
| **Amtszeit** (term) | Ein zusammenhängender Zeitraum als Abgeordneter oder Senator, mit Kammer, Staat, Distrikt (nur House), Partei, Beginn und Ende. Ein Rücktritt, Tod oder eine Nachwahl beendet oder beginnt eine Amtszeit mitten im Kongress. |
| **Seite** | Mehrheit (majority) oder Minderheit (minority) in einem Ausschuss. |
| **Rang** | Platz einer Person auf ihrer Seite im Ausschuss (1 = dienstältestes Mitglied). |
| **Chair / Ranking Member** | Chair ist der Vorsitz eines Ausschusses (Mehrheitspartei). Ranking Member ist das ranghöchste Mitglied der Minderheit. |
| **Ex Officio** | Mitglied kraft Amtes, z. B. ist der Chair eines Ausschusses automatisch Mitglied aller seiner Unterausschüsse. |
| **Führungsrolle** | Amt in der Kammer oder Partei, etwa Speaker, Majority/Minority Leader, Whip (organisiert die Abstimmungen der Fraktion) oder Conference Chair (leitet die Fraktion). |
| **Rechtliches Datum** | Der Tag, ab dem ein Wechsel rechtlich gilt, etwa die Wahl in einen Ausschuss durch Beschluss der Kammer, die Vereidigung (Eid) oder ein Rücktritt. |
| **H.Res. / S.Res.** | Beschluss des House bzw. des Senate. Mit solchen Beschlüssen werden unter anderem Ausschüsse besetzt. |
| **CC0** | Lizenz „gemeinfrei“: Die Daten dürfen ohne Bedingungen genutzt werden. |
| **SLA** | Service Level Agreement, eine vertragliche Zusage, wie schnell und verlässlich ein Anbieter liefert. „Ohne SLA“ heißt: Niemand garantiert, dass ein Wechsel bis zu einem bestimmten Tag eingetragen ist. |
| **API, Key** | Schnittstelle für Programme. Ein Key ist ein persönlicher Zugangsschlüssel, oft kostenlos und mit einem Limit an Abrufen pro Stunde. |
| **403** | Der Server verweigert den Abruf, hier, weil er automatische Abrufe blockiert. Wir umgehen das nicht. |
| **XML, YAML** | Maschinenlesbare Textformate; ein Skript kann sie ohne Aufwand einlesen. |

## 2. Die Anbieter

| Anbieter | Was es ist | Zugang |
|---|---|---|
| **congress-legislators** | Gemeinschaftsprojekt auf GitHub (`unitedstates/congress-legislators`). Freiwillige werten die amtlichen Quellen aus und pflegen Dateien mit allen Mitgliedern, Amtszeiten, Führungsrollen und Ausschüssen. | frei, CC0, ohne Key |
| **House Clerk** | Die Verwaltung des House (clerk.house.gov). Sie veröffentlicht `MemberData.xml` mit allen aktuellen Abgeordneten und ihren Ausschüssen, eine Liste der frei gewordenen Sitze (Vacancies) und die Abstimmungsergebnisse. | frei, ohne Key; Lizenz nicht ausdrücklich angegeben, als Werk der US-Bundesregierung vermutlich gemeinfrei |
| **senate.gov** | Die offizielle Website des Senate. Die Senatorenliste `senators_cfm.xml` ist abrufbar, die Ausschusslisten sind für Programme gesperrt (403). | teilweise |
| **GovInfo** | Veröffentlichungsportal der Druckerei der US-Regierung (GPO). Es enthält den Text und den Verlauf jedes Beschlusses als XML, also auch die Beschlüsse zur Ausschussbesetzung. | frei, gemeinfrei, ohne Key |
| **Congress.gov API** | Schnittstelle der Library of Congress. Sie liefert für Profile wenig Neues: Amtszeiten nur als Jahre, Ausschüsse ohne Mitglieder. | kostenloser Key nötig |
| **Bioguide** | Biografisches Verzeichnis des Kongresses und Herkunft der BioGuide-ID. | für Programme gesperrt (403) |
| **FMP** | Financial Modeling Prep, unser bezahlter Anbieter für die Trades (gewählt in „Datenanbieter wählen“, #4). Er liefert keine Ausschüsse oder Rollen, nur die ID der Person je Trade. | Starter-Abo |

## 3. Wer liefert was

✅ = liefert es vollständig · ⚠️ = liefert es mit Einschränkung (Nummer → Abschnitt 4) · 🚫 = hätte es, sperrt aber Programme (403) · – = liefert es nicht

### House

| Anbieter | Stammdaten | Amtszeiten | Ausschüsse, Rolle, Seite, Rang | Führungsrollen | Rechtliches Datum |
|---|---|---|---|---|---|
| congress-legislators | ✅ | ✅ ⚠️ E14 | ⚠️ E8, E15 | ⚠️ E5 | ✅ Amtsbeginn (= Eid) |
| Clerk `MemberData.xml` | ✅ | ✅ Eid; Austritt über Vorgänger (E16) | ✅ ⚠️ E2, E8 | – (nur Ausschuss-Chairs, Vice Chairs) | ✅ Eid, Austritt mit Grund |
| Clerk Vacancies | – | ⚠️ E12 (nur Wechsel) | – | – | ⚠️ E12 Rücktritt, Tod, Eid |
| Clerk Abstimmungen (Roll Call) | – | – | – | – | ✅ Speakerwahl |
| Clerk `Members/ViewLeadership` | – | – | – | ⚠️ E12, E17 (9 Ämter mit BioGuide-ID) | – |
| house.gov/leadership | – | – | – | ⚠️ E11, E12 | – |
| GovInfo | – | – | – | – | ⚠️ E6 Ausschusswahl und Vorsitz |
| Congress.gov API | ⚠️ E13 | ⚠️ E13 (nur Jahre) | – (nur Struktur, keine Mitglieder) | ⚠️ E13 (ohne Datum) | ⚠️ E6, E13 (wie GovInfo) |
| Bioguide | 🚫 | 🚫 | – | 🚫 | – |
| **keine Quelle, nur von Hand** | | | Verlauf (E8) | Wahlkampfkomitees (E10) | Unterausschüsse, Ausschussrücktritte, Parteiämter (E7) |

### Senate

| Anbieter | Stammdaten | Amtszeiten | Ausschüsse, Rolle, Seite, Rang | Führungsrollen | Rechtliches Datum |
|---|---|---|---|---|---|
| congress-legislators | ✅ | ✅ ⚠️ E1 | ⚠️ E3, E4, E8 | ⚠️ E5 | ⚠️ E7 Amtsbeginn nicht immer = Eid |
| senate.gov `senators_cfm.xml` | ⚠️ E11 | – | – | ⚠️ E11 (5 Kernrollen ohne Datum) | – |
| senate.gov Ausschusslisten, Leadership-Seite, Senatorenlisten | – | 🚫 | 🚫 | 🚫 | – |
| GovInfo | – | – | – | – | ⚠️ E6 Ausschusswahl und Vorsitz, Präsident pro tempore |
| Congress.gov API | ⚠️ E13 | ⚠️ E13 (nur Jahre) | – (nur Struktur, keine Mitglieder) | ⚠️ E13 (ohne Datum) | ⚠️ E6, E13 (wie GovInfo) |
| Bioguide | 🚫 | 🚫 | – | 🚫 | – |
| **keine Quelle, nur von Hand** | | | Verlauf (E8) | Wahlkampfkomitees (E10) | Amtsbeginn ohne Eid-Datum, Unterausschüsse, Parteiämter (E7) |

### Verbindung zu den FMP-Trades

FMP liefert zu jedem Trade die ID der Person. Im **Senate** ist das die BioGuide-ID (✅, `senateID: "M001242"` laut FMP-Doku), im **House** ist es ungeprüft (⚠️ E9).

Kosten: Alle Quellen außer FMP sind kostenlos.

## 4. Einschränkungen eingeordnet

Gewicht: **gering** = kaum spürbar · **mittel** = braucht eine Prüfung oder etwas Bauaufwand · **hoch** = kann falsche Profile erzeugen oder blockiert die Planung

| Nr | Einschränkung | Was das konkret heißt | Folge für uns | Gewicht |
|---|---|---|---|---|
| E1 | Senate-Amtszeiten ohne amtliche Kontrolle | senate.gov veröffentlicht für Programme keine Liste mit Beginn und Ende. Die Daten kommen nur aus congress-legislators. | Ein falsches Datum fällt uns nicht automatisch auf. Senatswechsel sind selten (2025/26: etwa 5). | gering |
| E2 | House: „Ranking Member“ abgeleitet | Die Clerk-Datei nennt Chair und Vice Chair, aber nie „Ranking Member“. Regel: Mitglied der Minderheit (nach `caucus`, nicht `party`) mit `rank="1"`. Geprüft 2026-11-29: Die Ränge laufen je Seite lückenlos 1 … n, Rang 1 der Mehrheit ist überall Chair. Die Regel trifft in allen 20 Standing Committees, 2 von 3 Select Committees und allen 109 Unterausschüssen genau eine Person; 22 Haupt- und 44 Unterausschüsse stimmen mit den Ausschuss-Websites überein. Speaker, Majority und Minority Leader sowie Minority Whip haben keine Ausschüsse, Ex-officio-Mitglieder stehen nicht in den Unterausschüssen; Fehltreffer entstehen dadurch nicht. Ausnahmen ohne Treffer: Joint Committees (Ranking Member sitzt im Senate) und QJ00 (Rang 1 der Minderheit frei). | Zuverlässig. Bei Joint Committees und ohne Treffer bleibt der Platz leer. Zur Kontrolle prüft das Skript, ob Rang 1 der Mehrheit den Chair-Titel trägt. | gering |
| E3 | Senate-Ausschüsse nur indirekt | senate.gov sperrt seine Ausschusslisten für Programme (403). Die Freiwilligen von congress-legislators holen genau diese Listen ab und veröffentlichen sie. Wir bekommen also dieselben amtlichen Daten, aber aus zweiter Hand und erst, wenn dort jemand das Skript laufen lässt (2025/26: rund 30-mal). | Wechselt ein Senator den Ausschuss, sehen wir das mit Tagen bis Wochen Verzug. Die meisten Wechsel passieren zum Kongressbeginn, unterjährig trägst du sie ohnehin von Hand ein. | mittel |
| E4 | Senate-Rang nur gezählt | senate.gov listet die Mitglieder je Seite in Rangfolge, aber ohne Nummer. Das Skript nummeriert sie 1, 2, 3 … in dieser Reihenfolge. | Der Rang stimmt, solange die Liste nach Dienstalter sortiert ist; amtlich bestätigt ist die Zahl nicht. Release 1 zeigt den Rang nur an. | gering |
| E5 | Führungsrollen verspätet | Leader, Whips usw. trägt congress-legislators von Hand nach. Für den 119. Kongress kamen sie erst 8 Monate nach Beginn. Einmal widersprechen sich Quellen (House Policy Chair: Hern laut congress-legislators, Obernolte laut house.gov). | Ein Profil kann monatelang eine alte Rolle zeigen. Abhilfe: Kontrolle gegen die amtlichen Listen (wo vorhanden) und dein Handeintrag bei Wechseln. | mittel |
| E6 | Ausschusswahl: Namen ohne ID | GovInfo liefert den Beschluss mit Datum. Darin stehen nur Namen wie „Mr. Wilson of South Carolina“, keine BioGuide-ID. Ein Senatsbeschluss enthielt Lücken (`_______`). | Das Skript muss die Namen den Personen zuordnen. Nicht eindeutige Fälle landen in einer Prüfliste für dich. Zusätzlicher Bauaufwand. | mittel |
| E7 | Kein rechtliches Datum für: Unterausschüsse, Rücktritte aus Ausschüssen, Parteiämter (Leader, Whips), Amtsbeginn im Senate | Diese Wechsel werden nicht per Kammerbeschluss gefasst oder nicht maschinenlesbar veröffentlicht. | Pflichteintrag von Hand, wie in „Politikerprofile: Inhalte, Quelle und Verlauf der Mitgliedschaften“ (#3) vorgesehen. Vorschlag, noch offen: Fehlt der Eintrag, gilt ersatzweise der Tag, an dem der Abgleich den Wechsel zuerst sieht. | mittel |
| E8 | Kein Verlauf der Ausschussmitgliedschaften | Alle Quellen zeigen nur den heutigen Stand, ohne „Mitglied seit/bis“. | v2 muss den Verlauf selbst führen: Abrufe vergleichen, Datum aus E6 oder von Hand. Dass der Verlauf gespeichert wird, ist in #3 entschieden. | mittel |
| E9 | FMP-House-ID ungeprüft | Für den Senate ist belegt, dass FMP die BioGuide-ID liefert, für das House nicht. | Liefert FMP im House keine BioGuide-ID, müssen Trades über Name und Staat zugeordnet werden, mit Fehlerrisiko. Ein Probeaufruf mit deinem Key klärt das. | hoch, bis geprüft |
| E10 | Keine Quelle für Wahlkampfkomitees und „Gang of Eight“ | Die Leiter von NRCC, DCCC, NRSC und DSCC (Wahlkampfkomitees der Parteien) führt keine Quelle. Die Gang of Eight (8 Mitglieder, die über Geheimdienstangelegenheiten unterrichtet werden) ist kein eigener Datensatz. | Wahlkampfkomitees nur von Hand. Die Gang of Eight lässt sich automatisch ableiten (Leader beider Kammern plus Chair und Ranking Member der Geheimdienstausschüsse). | gering |
| E11 | Amtliche Listen nur mit heutigem Stand | `MemberData.xml`, `senators_cfm.xml` und house.gov/leadership zeigen nur, wer heute im Amt ist. Ausgeschiedene Mitglieder und Enddaten fehlen. | Als Hauptquelle ungeeignet, als Kontrolle gut: Sie zeigen, ob congress-legislators den heutigen Stand richtig hat. | gering |
| E12 | Nur als Webseite | Die Clerk-Vacancies und house.gov/leadership gibt es nur als Webseite (HTML), nicht als Datendatei. | Ändert sich das Seitenlayout, bricht das Skript. Weil beide nur zur Kontrolle dienen, fällt dann nur die Kontrolle aus. | gering |
| E13 | Congress.gov: wenig Mehrwert | Braucht einen kostenlosen Key; mit eigenem Key nicht getestet. Laut Doku Amtszeiten nur als Jahre, Führungsrollen ohne Datum, Ausschüsse ohne Mitglieder. | Liefert nichts, was eine andere Quelle nicht genauer hat. | gering |
| E14 | Enddaten teils um einen Tag versetzt | congress-legislators und Clerk zählen den letzten Tag manchmal unterschiedlich (letzter Diensttag oder Tag des Rücktritts). | Die Kontrolle im House meldet das, du entscheidest einmal, welche Zählung gilt. | gering |
| E15 | House-Ausschüsse aus zweiter Hand | congress-legislators liest für das House dieselbe Clerk-Datei, aktualisiert sie aber nur gelegentlich. | Der Clerk direkt ist aktueller; congress-legislators liefert im House nur Struktur und Ausschuss-IDs. | gering |
| E16 | Clerk: Austritte nur über den Sitz | Laut [User Guide](https://clerk.house.gov/member_info/MemberData_UserGuide.pdf) enthält die Datei nur aktuelle Mitglieder. Für jeden im laufenden Kongress neu besetzten oder freien Sitz nennt `predecessor-info` aber den Vorgänger mit BioGuide-ID, Grund (Rücktritt, Tod, Ausschluss) und Austrittsdatum. Stand 2026-11-03: 13 Fälle, darunter die 2 freien Sitze. Wird ein Sitz zweimal im Kongress frei, steht nur der letzte Vorgänger da; mit Beginn des nächsten Kongresses verschwinden die Einträge. | Wer regelmäßig abruft, verpasst keinen Austritt. Parteiwechsel (z. B. Kiley) zeigt `party` nur als heutigen Stand, das Datum ergibt sich aus dem Abruf. Zu Kongressbeginn können die Ausschussdaten leer sein, bis die Ausschüsse sich konstituiert haben (User Guide). | gering |
| E17 | House-Parteiämter nur als Clerk-Webseite | Eine Datei mit Parteiämtern gibt es nicht. Die Seite [clerk.house.gov/Members#Leadership](https://clerk.house.gov/Members#Leadership) lädt ihre Liste aus `https://clerk.house.gov/Members/ViewLeadership` nach. Dieser Endpunkt ist per Programm abrufbar (HTTP 200, geprüft 2026-11-29) und nennt 9 Ämter, je mit Link `/members/<BioGuide-ID>`: Speaker, Majority Leader und Whip, Republican Conference Chair, Republican Policy Committee Chair, Minority Leader und Whip, Democratic Caucus Chair und Vice Chair. Ohne Datum; der Endpunkt ist undokumentiert. Es fehlen weitere Parteiämter, z. B. Assistant Democratic Leader sowie Vice Chair und Secretary der Republican Conference. | Monatlich auslesen ist einfach: ein Abruf, die IDs stehen im Link. Ändert der Clerk das Layout, fällt der Abruf auf; dann muss das Skript angepasst werden. Fehlende Nebenämter kämen nur aus congress-legislators oder von Hand. | gering |
