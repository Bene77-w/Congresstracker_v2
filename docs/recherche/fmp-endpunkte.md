# FMP-Endpunkte für Release 1 und 2 (Tarif Starter)

Ticket [#5](https://github.com/Bene77-w/Congresstracker_v2/issues/5), Karte [#1](https://github.com/Bene77-w/Congresstracker_v2/issues/1). Alle Abrufe am **2026-12-03** im Browser (Playwright), ohne API-Key und ohne Konto. *unbelegt* bedeutet: In der Doku nicht zu finden oder ohne Key nicht prüfbar. *Beispielantwort* heißt: Die Felder stammen aus dem JSON-Beispiel der Doku, nicht aus einem echten Abruf.

**Quellen.** Doku: `https://site.financialmodelingprep.com/developer/docs/stable/<slug>` (Slug je Endpunkt in den Tabellen). Tarife: https://site.financialmodelingprep.com/pricing-plans (Matrix je Endpunkt, Zeilen per Klick aufgeklappt). Die Aussage „Basic/Starter“ in den Tabellen ist wörtlich die Matrix-Zelle.

## Kurzfassung

1. Alle für Release 1 nötigen Endpunkte sind im Starter enthalten: Trades (Symbol, Name, BioGuide-ID, Latest), `profile`, `symbol-change`, `historical-price-eod/*`, `splits`, `dividends`, `sec-profile`, `available-sectors/-industries`, `company-screener`.
2. **Keine Trade-ID.** Das Beispiel hat 16 Felder (Senate 15 bis 16), keine ID. `link` zeigt auf die Meldung (PDF bzw. Senate-PTR), nicht auf die einzelne Transaktion. Der Schlüssel muss aus Feldern gebildet werden.
3. Es gibt **keinen Ausschuss-Endpunkt**. Senate Profiles, Positions und Net Worth gehören nicht zum Starter, sondern ab Premium. Mitglieder und Ausschüsse müssen aus dem Altbestand oder einer anderen Quelle kommen.
4. Sektor und Industry gibt es nur **aktuell** (`profile`). Eine Historie der Klassifikation ist in der Doku nicht beschrieben. Die Quelle der Klassifikation nennt die Doku nicht.
5. Die Doku listet nicht alle Sektoren und Industries. Die acht Beispielwerte (4 Sektoren, 4 Industries) stehen alle in den 11 Sektoren bzw. 145 Industries von v1. Das beweist keine Gleichheit der Listen.
6. Basic (kostenlos) liefert `profile` (jedes US-Symbol), `sec-profile` und `profile-cik`, EOD-Kurse aber nur für 87 Symbole. Trades gibt es dort nur über `house-latest`/`senate-latest` (Seite 0, höchstens 25 Datensätze). Stock-Listen, `available-*`, `symbol-change` und `search-cusip`/`-isin` fehlen.

## 1. Endpunkte

Basis `https://financialmodelingprep.com/stable/`. Pflichtparameter mit `*`. Spalte „Basic“ und „Starter“: Zelle der Tarif-Matrix. „87 Symbole“ steht für „Symbol Limited to AAPL, TSLA, AMZN and 84 more“ (die Liste selbst ist *unbelegt*).

### 1.1 Senate/House (Congress)

Matrix-Gruppe „Senate“. Beispielfelder siehe Abschnitt 2.

| Slug (Doku) | Pfad und Parameter | Basic | Starter |
|---|---|---|---|
| `house-latest` | `house-latest?page=&limit=`. „Maximum 250 records per request \| Page maxed at 100“ | Seite max. 0, höchstens 25 Datensätze | voller Zugriff |
| `senate-latest` | `senate-latest?page=&limit=`, Limits wie oben | wie `house-latest` | voller Zugriff |
| `house-trading` | `house-trades?symbol*&page&limit`, Limits wie oben | nicht enthalten | voller Zugriff |
| `senate-trading` | `senate-trades?symbol*&page&limit` | nicht enthalten | voller Zugriff |
| `house-trading-by-name` | `house-trades-by-name?name*` (kein `page`/`limit` dokumentiert) | nicht enthalten | voller Zugriff |
| `senate-trading-by-name` | `senate-trades-by-name?name*` | nicht enthalten | voller Zugriff |
| `house-trading-by-id` | `house-trades-by-id?senateID&page&limit`. Der Parametername ist auch für das House `senateID` | nicht enthalten | voller Zugriff |
| `senate-trading-by-id` | `senate-trades-by-id?senateID&page&limit` | nicht enthalten | voller Zugriff |
| `senate-profiles` | `senate-profile?active&senateID&latestParty&latestPosition&page&limit`. „Maximum 500 records per request \| Page maxed at 20“ | nicht enthalten | **nicht enthalten** (ab Premium) |
| `senate-positions` | `senate-positions?senateID&party&position&page&limit`. „Maximum 300 … Page maxed at 50“ | nicht enthalten | **nicht enthalten** (ab Premium) |
| `senate-net-worth`, `senate-net-worth-aggregated` | Felder nicht geprüft | nicht enthalten | **nicht enthalten** (ab Premium) |

Weitere Congress-Endpunkte (etwa Ausschüsse, Abstimmungen) stehen weder in der Endpunktliste der Doku-Übersicht noch in der Matrix. *Kein Beleg für Existenz.*

### 1.2 Company Profile und Information

| Slug | Pfad und Parameter | Basic | Starter |
|---|---|---|---|
| `profile-symbol` | `profile?symbol*` | Symbole nur US-Börsen | voll, global |
| `profile-cik` | `profile-cik?cik*` | voller Zugriff | voller Zugriff |
| `sec-company-full-profile` | `sec-profile?symbol*&cik` | voller Zugriff | voller Zugriff |
| `delisted-companies` | `delisted-companies?page&limit`, „Maximum 100 records per request“ | nur Seite 0 | nur Seite 0 |
| `company-notes`, `peers` | nicht geprüft | voller Zugriff | voller Zugriff |

`profile`, Beispielantwort (AAPL, 39 Felder): `symbol, price, marketCap, beta, lastDividend, range, change, changePercentage, volume, averageVolume, companyName, currency, cik, isin, cusip, exchangeFullName, exchange, industry, website, description, ceo, sector, country, fullTimeEmployees, phone, address, city, state, zip, image, ipoDate, defaultImage, isEtf, isActivelyTrading, isAdr, isFund`.

`sec-profile`, Beispielantwort: `symbol, cik, registrantName, sicCode, sicDescription, sicGroup, isin, businessAddress, mailingAddress, phoneNumber, postalCode, city, state, country, description, ceo, website, exchange, stateLocation, stateOfIncorporation, fiscalYearEnd, ipoDate, employees, secFilingsUrl, taxIdentificationNumber, fiftyTwoWeekRange, isActive, assetType, openFigiComposite, priceCurrency, marketSector, securityType, isEtf, isAdr, isFund`. Beispielwerte AAPL: `sicCode "3571"`, `sicDescription "Electronic Computers"`, `sicGroup "Consumer Electronics"`, `assetType "stock"`, `marketSector "Technology"`, `securityType null`.

`delisted-companies`, Beispielantwort: `symbol, companyName, exchange, ipoDate, delistedDate`. Laut FAQ der Doku liefert FMP Kurshistorie nur für „select US companies“, Details nur über den Vertrieb (https://site.financialmodelingprep.com/developer/docs/stable/delisted-companies).

### 1.3 Stock Directory und Search

| Slug | Pfad und Parameter | Basic | Starter | Beispielfelder |
|---|---|---|---|---|
| `company-symbols-list` | `stock-list` | nicht enthalten | nur US-Börsen | `symbol, companyName` |
| `financial-symbols-list` | `financial-statement-symbol-list` | nicht enthalten | nur US-Börsen | `symbol, companyName, tradingCurrency, reportingCurrency` |
| `cik-list` | `cik-list?page&limit` (max. 10 000) | nicht enthalten | voller Zugriff | `cik, companyName` |
| `symbol-changes-list` | `symbol-change?invalid&limit` | nicht enthalten | voller Zugriff | `date, companyName, oldSymbol, newSymbol` |
| `etfs-list` | `etf-list` | nicht enthalten | nur US-Börsen | `symbol, name` |
| `actively-trading-list` | `actively-trading-list` | nicht enthalten | nur US-Börsen | `symbol, name` |
| `available-exchanges` | `available-exchanges?extended` | nicht enthalten | voll, global | `exchange, name, countryName, countryCode, symbolSuffix, delay` |
| `available-sectors` | `available-sectors` | nicht enthalten | voller Zugriff | `sector` |
| `available-industries` | `available-industries` | nicht enthalten | voller Zugriff | `industry` |
| `available-countries` | `available-countries` | nicht enthalten | voller Zugriff | `country` |
| `search-symbol` | `search-symbol?query*&limit&exchange` | voll, global | voll, global | `symbol, name, currency, exchangeFullName, exchange` |
| `search-name` | `search-name?query*&limit&exchange` | voll, global | voll, global | wie `search-symbol` |
| `search-cik` | `search-cik?cik*&limit` | voller Zugriff | voller Zugriff | `symbol, companyName, cik, exchangeFullName, exchange, currency` |
| `search-cusip` | `search-cusip?cusip*` | nicht enthalten | voll, global | `symbol, companyName, cusip, marketCap` |
| `search-isin` | `search-isin?isin*` | nicht enthalten | voll, global | `symbol, name, isin, marketCap` |
| `search-company-screener` | `company-screener?sector&industry&exchange&country&isEtf&isFund&isActivelyTrading&marketCapMoreThan&…&page&limit&includeAllShareClasses` | nicht enthalten | nur US-Börsen | `symbol, companyName, marketCap, sector, industry, beta, price, lastAnnualDividend, volume, exchange, exchangeShortName, country, isEtf, isFund, isActivelyTrading` |
| `search-exchange-variants` | nicht geprüft | nicht enthalten | voll, global | – |

**Symbol Changes.** Die Doku beschreibt den Endpunkt als „historical record of all ticker transitions over time“, mit „effective date“ (Feld `date`) und Beispielen IOT → IOR und QQQQ → QQQ (https://site.financialmodelingprep.com/developer/docs/stable/symbol-changes-list). Wie weit die Historie zurückreicht und ob sie vollständig ist, ist *unbelegt*. Eine zweite FAQ dort sagt, die Stable-API „omits symbol or asset renames“ im Screener.

Die CUSIP-Suche gibt als `symbol` im Beispiel `APC.F` (Frankfurt) zurück. Der US-Ticker ist damit nicht gesichert (nur Beispiel).

### 1.4 Sector und Industry (Klassifikation)

| Slug | Pfad | Basic | Starter | Beispielfelder |
|---|---|---|---|---|
| `industry-classification-list` | `standard-industrial-classification-list?industryTitle&sicCode` | voller Zugriff | voller Zugriff | `office, sicCode, industryTitle` |
| `industry-classification-search` | `industry-classification-search?symbol&cik&sicCode` | nicht enthalten | voller Zugriff | Beispielantwort leer (`{}`) |
| `all-industry-classification` | `all-industry-classification?page&limit` | nicht enthalten | voller Zugriff | `symbol, name, cik, sicCode, industryTitle, businessAddress, phoneNumber` |
| `sector-performance-snapshot` | `sector-performance-snapshot?date*&exchange&sector` | Zeitraum bis 1 Monat, nur US-Börsen | bis 1 Jahr, nur US-Börsen | `date, sector, exchange, averageChange` |
| `industry-performance-snapshot` | `industry-performance-snapshot?date*&exchange&industry` | wie oben | wie oben | `date, industry, exchange, averageChange` |
| `historical-sector-performance`, `historical-industry-performance` | `…?sector*/industry`, `from`, `to`, `exchange` | wie oben | wie oben | wie oben |
| `sector-pe-snapshot`, `industry-pe-snapshot`, `historical-sector-pe`, `historical-industry-pe` | – | wie oben | wie oben | `date, industry, exchange, pe` |

Die Klassifikation, die Release 2 braucht (Sektor/Industry je Ticker), steht in `profile` und `company-screener` (`sector`, `industry`), die Liste aller Werte in `available-sectors` und `available-industries` (Abschnitt 3 und 4).

### 1.5 Kurse: EOD, Indizes, ETF, Splits, Dividenden

Alle `historical-price-eod/*` nehmen `symbol*`, `from`, `to` (Datum), „Maximum 5000 records per request“. Basic: nur die 87 Symbole. Starter: nur US-Börsen. Tarifgrenze „Historical Data Range“: Basic und Starter je „5 years“, Premium und Ultimate „30+ years“ (Pricing-Seite). Ob die 5 Jahre auch für `from` weiter zurück hart abgeschnitten werden, ist *unbelegt* (kein Test).

| Slug | Pfad | Beispielfelder |
|---|---|---|
| `historical-price-eod-full` | `historical-price-eod/full` | `symbol, date, open, high, low, close, volume, change, changePercent, vwap` |
| `historical-price-eod-light` | `historical-price-eod/light` | `symbol, date, price, volume` |
| `historical-price-eod-non-split-adjusted` | `historical-price-eod/non-split-adjusted` | `symbol, date, adjOpen, adjHigh, adjLow, adjClose, volume` (die Feldnamen heißen `adj…`, auch im „unadjusted“-Endpunkt) |
| `historical-price-eod-dividend-adjusted` | `historical-price-eod/dividend-adjusted` | wie `non-split-adjusted` |
| `splits-company` | `splits?symbol*&limit`, „Maximum 1000“ | `symbol, date, numerator, denominator, splitType` (Basic: höchstens 5 Antworten, 87 Symbole; Starter: US-Börsen) |
| `dividends-company` | `dividends?symbol*&limit`, „Maximum 1000“ | `symbol, date, recordDate, paymentDate, declarationDate, adjDividend, dividend, yield, frequency` (Basic: höchstens 5, 87 Symbole; Starter: US-Börsen) |
| `index-historical-price-eod-full` / `-light` | `historical-price-eod/full?symbol=^…` | wie `…eod-full` |
| `indexes-list` | `index-list` | `symbol, name, exchange, currency` (Basic und Starter: voller Zugriff) |
| `eod-bulk` | `eod-bulk?date*` | `symbol, date, open, low, high, close, adjClose, volume` (Basic und Starter: nicht enthalten, erst Ultimate) |

- **Indizes:** Index-Charts und -Quotes gelten in Basic und Starter nur für „^GSPC, ^DJI, ^IXIC and 6 more“, also 9 Indizes. `sp500-constituent`, Nasdaq- und Dow-Listen und deren Historie sind im Starter nicht enthalten.
- **SPY (ETF-Kurs):** Die Kursendpunkte gelten im Starter für „US-Börsen“ ohne Einschränkung nach Assetklasse. Dass `historical-price-eod/full?symbol=SPY` funktioniert, ist daraus *abgeleitet, nicht belegt*. Alternativ gilt der Index `^GSPC`. `etf/info?symbol=SPY` ist im Starter enthalten (Beispiel: `symbol, name, description, isin, assetClass, securityCusip, domicile, website, etfCompany, expenseRatio, assetsUnderManagement, avgVolume, inceptionDate, nav, navCurrency, holdingsCount, isActivelyTrading, updatedAt, sectorsList[]`). ETF-Holdings sind nicht enthalten.
- **Echtzeit und Batch:** `batch-quote` und die `full-*-quotes` sind im Starter nicht enthalten. `quote` (einzeln) ist enthalten.

## 2. Trade-Datensatz

Quellen: `house-trading`, `house-latest`, `house-trading-by-name`, `house-trading-by-id`, `senate-trading`, `senate-latest`, `senate-trading-by-name`, `senate-trading-by-id` (alle Beispielantworten).

**Felder House** (16, Beispiel `house-trades`):

| Feld | Beispielwert |
|---|---|
| `symbol` | `AAPL` (`""` im Senate-by-name-Beispiel, siehe unten) |
| `senateID` | `C001120` (BioGuide-Format; heißt auch im House so) |
| `disclosureDate` | `2026-07-17` |
| `transactionDate` | `2026-06-01` |
| `firstName`, `lastName` | `Dan`, `Crenshaw` |
| `office` | `Dan Crenshaw` (Name, nicht das Büro) |
| `district` | House `TX02`, Senate `RI` bzw. `""` (Beispiel Moreno) |
| `owner` | House `""` oder `Joint`, Senate `Self`, `Spouse` |
| `assetDescription` | `Apple Inc` (Ziffern wie `Meta Platforms Inc (1)` kommen vor) |
| `assetType` | `Stock`, im Senate-Beispiel `Corporate Bond` |
| `type` | `Sale`, `Purchase` |
| `amount` | `"$1,001 - $15,000"` (Bereich als Text) |
| `capitalGainsOver200USD` | `"False"` (String) |
| `comment` | `""` |
| `link` | House `…/ptr-pdfs/2026/20035024.pdf`, Senate `https://efdsearch.senate.gov/search/view/ptr/<uuid>/` |

**Senate:** dieselben Felder. `capitalGainsOver200USD` fehlt in den Beispielen von `senate-latest` und `senate-trades-by-id`, steht in `senate-trades` und `senate-trades-by-name`. Ob das Feld in echten Antworten fehlt oder nur in den Beispielen, ist *unbelegt*.

**Eindeutige ID: nein.** Kein Feld ist als ID bezeichnet. `senateID` identifiziert das Mitglied. `link` identifiziert die Meldung: Das Beispiel von `house-latest` (META) und das von `house-trades-by-id` (MNST) tragen denselben `link` (`…/20034963.pdf`), eine Meldung enthält also mehrere Transaktionen. Ein stabiler Schlüssel müsste aus `senateID`, `link`, `transactionDate`, `symbol`/`assetDescription`, `type`, `amount`, `owner` zusammengesetzt werden. Ob identische Zeilen vorkommen können (zwei gleiche Teilkäufe am selben Tag), ist *unbelegt*.

**Weitere Auffälligkeiten (nur aus Beispielen):**
- `symbol` kann leer sein: Das Beispiel `senate-trades-by-name` hat `symbol ""` bei `assetDescription "Berkshire Hathaway Inc"`. Auch andere Anlageklassen (Anleihen) kommen vor, wobei `symbol` dann der Ticker des Emittenten ist (`CM`).
- Namensendpunkte (`…-by-name`) gibt es für beide Kammern. Beispielparameter `name=Jerry` bzw. `James`. Ob Teiltreffer auf Vor- oder Nachname gehen, ist *unbelegt*.
- Mitglieder-Endpunkte (`…-by-id`) filtern nach `senateID`. Eine Liste aller IDs liefert der Starter nicht (Senate Profiles ab Premium).

## 3. Klassifikation: aktuell oder mit Historie, und Quelle

- **Aktuell, ohne Historie (nach Doku).** `profile` und `company-screener` liefern `sector` und `industry` ohne Datumsbezug. Die FAQ der Profil-Seite sagt zu Beta: „historical Beta data is not available. The API provides only the current Beta value“ (https://site.financialmodelingprep.com/developer/docs/stable/profile-symbol). Für Sektor und Industry steht dort nur: „Industry information for any ticker can be accessed through the Profile API, which provides sector and industry classifications.“ Ein Endpunkt für historische Klassifikation steht in der Endpunktliste nicht. *Unbelegt*, ob ein Abruf zu einem früheren Datum etwas anderes liefert. Die Historie der Klassifikation müsste v2 selbst aufbauen (Snapshots) oder aufgeben.
- **Aktualisierung.** FAQ von `sec-company-full-profile`: „The industry classification data is updated periodically to ensure accuracy and to reflect any changes in industry standards.“ Der Takt ist *unbelegt*.
- **Quelle.** In den geprüften Doku-Seiten fehlen die Begriffe Morningstar, GICS und Yahoo. Eine Herkunftsangabe für `sector` und `industry` in `profile` ist *unbelegt*. Welche Namen die Klassifikation sonst enthält, zeigt die Doku nur an den acht Beispielwerten in Abschnitt 4.
- **SIC als zweite Klassifikation.** `sec-profile` und `all-industry-classification` liefern SIC-Code und -Titel. Das ist die Bezeichnung der SEC-Systematik (`sicDescription`, `secFilingsUrl`). Dass FMP die Werte direkt von der SEC bezieht, steht nicht ausdrücklich in der Doku (*unbelegt*). Das Beispiel zeigt `sicGroup "Consumer Electronics"` neben `sicCode "3571"` (`sicGroup` fällt im AAPL-Beispiel mit der `industry` von `profile` zusammen. Ob das allgemein gilt oder `sicGroup` eine FMP-eigene Gruppierung ist, ist *unbelegt*).
- **S&P-500-Endpunkte** liefern zusätzlich `sector` und `subSector` (Beispiel `Honeywell Aerospace Inc`: `sector "Technology"`, `subSector "Aerospace & Defense"`). Das ist eine andere Zuordnung als in `profile` und im Starter nicht enthalten.

## 4. Abgleich mit den 145 Industries aus v1

Gelesen: `…/congress_tracker/data/committee_matcher_v2/taxonomy/approved_baseline.json`, `industries[].industry_name` und `sector_name`: 145 Industries in 11 Sektoren (Communication Services 7, Industrials 25, Basic Materials 14, Consumer Cyclical 23, Financial Services 15, Consumer Defensive 12, Healthcare 11, Technology 12, Energy 8, Real Estate 12, Utilities 6).

**Die Doku enthält keine vollständige Liste** von Sektoren oder Industries. `available-sectors` und `available-industries` zeigen je einen Beispielwert. Die vollständigen Listen sind nur mit Key abrufbar (Starter) und deshalb *unbelegt*. Die in der Doku vorkommenden Werte:

| Wert in der FMP-Doku | Fundstelle (Slug) | In v1 | Sektor in v1 |
|---|---|---|---|
| Sektor `Technology` | `profile-symbol` | ja | – |
| Sektor `Basic Materials` | `available-sectors`, `sector-performance-snapshot` | ja | – |
| Sektor `Energy` | `historical-sector-performance` | ja | – |
| Sektor `Financial Services` | Fließtext `historical-industry-performance` | ja | – |
| Industry `Consumer Electronics` | `profile-symbol`, `search-company-screener` | ja | Technology (passt zum Profil-Beispiel) |
| Industry `Steel` | `available-industries` | ja | Basic Materials |
| Industry `Advertising Agencies` | `industry-performance-snapshot`, `industry-pe-snapshot` | ja | Communication Services |
| Industry `Biotechnology` | `industry-performance-snapshot` (Parameterbeispiel) | ja | Healthcare |

Ergebnis: **8 von 8 Beispielwerten stehen in v1, 0 Abweichungen.** Das zeigt, dass FMP dieselbe Namensfamilie verwendet wie v1 (Yahoo-/Morningstar-ähnliche Bezeichnungen). Es belegt weder dieselbe Anzahl noch dieselbe Sektorzuordnung der übrigen 138 Industries. Der vollständige Abgleich braucht einmal `available-industries` und für die Zuordnung Industry→Sektor eine Stichprobe über `company-screener` (Starter).

Das ETF-Beispiel `etf/info` zeigt in `sectorsList[].industry` zudem `Cash & Others` und `Communication S…` (Antwort abgeschnitten). `Cash & Others` steht nicht in v1. Das ist ein Wert der ETF-Gewichtung, nicht der Unternehmensklassifikation.

## 5. Was der kostenlose Basic-Tarif liefert

Quelle: Pricing-Seite (Matrix und Fließtext). Basic: 250 Aufrufe je Tag, 500 MB Bandbreite je 30 Tage („Free plan – 500MB“), Historie 5 Jahre, keine Echtzeitdaten.

| Zweck | Basic |
|---|---|
| Trades | nur `house-latest` und `senate-latest`, Seite 0, höchstens 25 Datensätze. `…-trades`, `…-by-name`, `…-by-id` nicht enthalten |
| Profil (Sektor/Industry) | `profile` für US-Börsen (nicht auf 87 Symbole beschränkt); `profile-cik` und `sec-profile` voller Zugriff |
| Klassifikationslisten | `standard-industrial-classification-list` ja; `available-sectors`, `available-industries`, `all-industry-classification`, `industry-classification-search` nein |
| Verzeichnisse | Stock List, Symbol Changes, CIK-Liste, ETF-Liste, Exchanges nein. `search-symbol`, `search-name`, `search-cik` ja; `search-cusip`, `search-isin` nein |
| Kurse | EOD `full`, `light`, `non-split-adjusted`, `dividend-adjusted` nur für 87 Symbole. Index-Charts für 9 Indizes |
| Splits, Dividenden | nur 87 Symbole, höchstens 5 Antworten |
| Delisted | nur Seite 0 (wie Starter) |
| Sektor-Performance | Zeitraum bis 1 Monat (Starter: 1 Jahr) |

Zum Testen reicht Basic für `profile` (Sektor/Industry eines beliebigen US-Tickers), `sec-profile` (SIC) und EOD-Kurse der 87 Symbole. Trade-Felder (außer 25 Datensätze aus `…-latest`), `symbol-change` und die vollständigen Listen `available-sectors`/`available-industries` lassen sich ohne Starter nicht testen. Ob die 87 Symbole Kongress-Aktien wie META, NVDA, MSFT enthalten, ist *unbelegt* (Liste nicht veröffentlicht). Ob das Basic-Konto eine Kreditkarte verlangt, ist nicht geprüft.

## 6. Abweichungen zur früheren Recherche (2026-11-28)

- Bestätigt: Starter hat House- und Senate-Trades „Full Access“, `Page maxed at 100`, 250 je Abruf, Historie 5 Jahre, Delisted nur Seite 0, 20 GB je 30 Tage (Starter, laut Pricing-Seite „trailing 30 days bandwidth limit“).
- Neu: Basic erhält `house-latest` und `senate-latest` (25 Datensätze), nicht „House Trades: Not included“ insgesamt.
- Neu: Senate Profiles, Positions und Net Worth (Mitglieder-Metadaten) sind erst ab Premium (Starter: „Not included“).
- Neu: Die Trade-Beispiele enthalten zusätzlich `firstName`, `lastName`, `office`, `district`, `capitalGainsOver200USD`, `comment`. In der früheren Feldliste fehlten sie.
- Nicht erneut geprüft: Lizenz und Preise (siehe `datenanbieter.md`).

## Unbelegt (gesammelt)

1. Vollständige Listen aller Sektoren und Industries (nur mit Key über `available-*`).
2. Quelle der Klassifikation (Morningstar, GICS, eigene) und Aktualisierungstakt.
3. Historie der Klassifikation (kein Endpunkt dokumentiert).
4. Trade-Historie im Starter: ab wann (5 Jahre laut Matrix gilt zumindest für Kurse), Update-Takt und ob identische Zeilen vorkommen.
5. Echte Antworten: Alle Felder stammen aus den Doku-Beispielen. Ob `capitalGainsOver200USD`, `comment` und leere `symbol` in der Praxis so vorkommen, ist ungeprüft.
6. Bedeutung des Badges „Limited Access“ an Parametern in der Doku (vermutlich die Tarifgrenze der Matrix).
7. SPY-EOD im Starter (abgeleitet), Inhalt der 87 Basic-Symbole.
8. Reichweite von `symbol-change` (Beginn der Historie) und Vollständigkeit.
9. Echtes Verhalten bei `page` über 100 hinaus. Die Doku sagt „Page maxed at 100“.
10. Ob ein Kreditkarten- oder Phone-Nachweis für das Basic-Konto nötig ist.
