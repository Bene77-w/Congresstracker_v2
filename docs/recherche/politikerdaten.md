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

✅ = automatisch und brauchbar · ⚠️ = mit Einschränkung · ✋ = nur von Hand

| Bereich | House | Senate |
|---|---|---|
| **BioGuide-ID und Stammdaten** | ✅ congress-legislators; zur Kontrolle ✅ Clerk `MemberData.xml` | ✅ congress-legislators; zur Kontrolle ✅ `senators_cfm.xml` |
| **Amtszeiten** (auch Rücktritt, Tod, Nachwahl) | ✅ congress-legislators mit Tagesdatum; Kontrolle über die Clerk-Liste Vacancies | ✅ congress-legislators; amtlich gibt es nichts mit Datum |
| **Ausschüsse, Rolle, Seite, Rang** | ✅ Clerk `MemberData.xml` (amtlich); „Ranking Member“ wird aus Rang 1 der Minderheit abgeleitet | ⚠️ nur congress-legislators, weil senate.gov sperrt; der Rang ist nur aus der Reihenfolge gezählt |
| **Führungsrollen** | ⚠️ congress-legislators mit Beginn und Ende, aber teils verspätet (119. Kongress erst nach 8 Monaten eingetragen) | ⚠️ wie House; `senators_cfm.xml` kontrolliert 5 Kernrollen |
| **Rechtliches Datum** | ⚠️ Ausschusswahl über GovInfo (Datum des Beschlusses; Namen ohne ID, müssen zugeordnet werden); ✅ Eid über Clerk; ✋ Unterausschüsse, Rücktritte aus Ausschüssen, Parteiämter | ⚠️ Ausschusswahl über GovInfo; ✋ Amtsbeginn, Unterausschüsse, Parteiämter |
| **Verbindung zu den FMP-Trades** | ⚠️ unbelegt, ein Probeaufruf von „House Trades By ID“ steht aus | ✅ FMP liefert die BioGuide-ID (`senateID: "M001242"` laut FMP-Doku) |

Kosten: Alle Quellen außer FMP sind kostenlos.

## 4. Wichtige Einschränkungen

- **congress-legislators ist kein amtlicher Dienst.** Wechsel kommen meist nach Tagen, manchmal nach Monaten. Enddaten weichen gelegentlich um einen Tag vom Clerk ab.
- **Ausschussmitgliedschaften haben in keiner Quelle ein Datum.** Alle Listen zeigen nur den heutigen Stand. Den Verlauf muss v2 selbst führen: Abrufe vergleichen und das rechtliche Datum aus den Beschlüssen (GovInfo) oder von Hand ergänzen.
- **Widersprüche kommen vor.** Beispiel: Den Policy Chair der Republikaner im House führt congress-legislators als Kevin Hern, house.gov als Jay Obernolte.
- **Keine Quelle gibt es** für die Leiter der Wahlkampfkomitees der Parteien (NRCC, DCCC, NRSC, DSCC) und für die „Gang of Eight“ (die acht Mitglieder, die über Geheimdienstangelegenheiten informiert werden). Die Gang of Eight lässt sich aber aus Führungsrollen und Geheimdienstausschüssen ableiten.
