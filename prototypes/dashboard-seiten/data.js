// PROTOTYP – Wegwerf-Code. Erfundene Beispieldaten für das Entscheidungsticket
// „Seiten des Dashboards“ (#6). Namen der Abgeordneten, Trades und Kurse sind erfunden;
// die Felder folgen FMP (Trades, profile, sec-profile) und den Politikerprofilen (#12).
(function () {
  'use strict';

  // ---------- Zufall mit festem Startwert, damit jede Variante dieselben Daten sieht ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rnd = mulberry32(119);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const between = (a, b) => a + Math.floor(rnd() * (b - a + 1));

  // ---------- Datum ----------
  const TODAY = '2026-12-04';      // heute
  const DATA_UNTIL = '2026-12-03'; // letzter Abruf
  const LAST_VISIT = '2026-11-27'; // letzter Besuch des Nutzers (für „neu“)
  const CONGRESS_START = '2025-01-03';
  const d2s = (d) => d.toISOString().slice(0, 10);
  const s2d = (s) => new Date(s + 'T00:00:00Z');
  const addDays = (s, n) => { const d = s2d(s); d.setUTCDate(d.getUTCDate() + n); return d2s(d); };
  const daysBetween = (a, b) => Math.round((s2d(b) - s2d(a)) / 86400000);

  // Handelstage (ohne Wochenenden; Feiertage ignoriert)
  const tradingDays = [];
  for (let s = '2025-01-02'; s <= DATA_UNTIL; s = addDays(s, 1)) {
    const wd = s2d(s).getUTCDay();
    if (wd !== 0 && wd !== 6) tradingDays.push(s);
  }

  // ---------- Abgeordnete (erfunden) ----------
  // chamber: house | senate. district wie FMP (House „TX02“, Senate Bundesstaat).
  const members = [
    ['M000101', 'Daniel', 'Harwick', 'R', 'house', 'TX', 'TX07'],
    ['M000102', 'Elena', 'Brightwater', 'D', 'house', 'CA', 'CA12'],
    ['M000103', 'Marcus', 'Delaney', 'R', 'house', 'FL', 'FL19'],
    ['M000104', 'Priya', 'Raman', 'D', 'house', 'NJ', 'NJ05'],
    ['M000105', 'Thomas', 'Kettering', 'R', 'house', 'OH', 'OH08'],
    ['M000106', 'Grace', 'Okafor', 'D', 'house', 'GA', 'GA13'],
    ['M000107', 'Robert', 'Linwood', 'R', 'house', 'NC', 'NC10'],
    ['M000108', 'Sofia', 'Marquez', 'D', 'house', 'AZ', 'AZ03'],
    ['M000109', 'William', 'Ashcombe', 'R', 'house', 'TN', 'TN06'],
    ['M000110', 'Hannah', 'Lindqvist', 'D', 'house', 'MN', 'MN04'],
    ['M000111', 'Jacob', 'Pruett', 'R', 'house', 'OK', 'OK01'],
    ['M000112', 'Naomi', 'Castellano', 'D', 'house', 'NY', 'NY14'],
    ['M000113', 'Curtis', 'Vandermeer', 'R', 'house', 'MI', 'MI02'],
    ['M000114', 'Leah', 'Whitford', 'D', 'house', 'WA', 'WA09'],
    ['S000201', 'Richard', 'Stanholm', 'R', 'senate', 'WY', 'WY'],
    ['S000202', 'Catherine', 'Abernathy', 'D', 'senate', 'VA', 'VA'],
    ['S000203', 'Gordon', 'McAllister', 'R', 'senate', 'MT', 'MT'],
    ['S000204', 'Monica', 'Feld', 'D', 'senate', 'CO', 'CO'],
    ['S000205', 'Arthur', 'Pennington', 'R', 'senate', 'SC', 'SC'],
    ['S000206', 'Isabel', 'Truong', 'I', 'senate', 'ME', 'ME'],
  ].map(([bioguide, firstName, lastName, party, chamber, state, district]) => ({
    bioguide, firstName, lastName, name: `${firstName} ${lastName}`, party, chamber, state, district,
    termStart: chamber === 'house' ? '2025-01-03' : pick(['2019-01-03', '2021-01-03', '2023-01-03']),
  }));
  const memberById = Object.fromEntries(members.map((m) => [m.bioguide, m]));

  // ---------- Ausschüsse (Codes nach congress-legislators, Kongress 119) ----------
  // level: main | sub; type: standing | select | joint
  const committees = [
    ['119:HSAS', 'House Armed Services', 'house', null, 'standing'],
    ['119:HSAS25', 'Cyber, Information Technologies, and Innovation', 'house', '119:HSAS', 'standing'],
    ['119:HSAS28', 'Tactical Air and Land Forces', 'house', '119:HSAS', 'standing'],
    ['119:HSBA', 'House Financial Services', 'house', null, 'standing'],
    ['119:HSBA16', 'Capital Markets', 'house', '119:HSBA', 'standing'],
    ['119:HSBA21', 'Digital Assets, Financial Technology, and Artificial Intelligence', 'house', '119:HSBA', 'standing'],
    ['119:HSIF', 'House Energy and Commerce', 'house', null, 'standing'],
    ['119:HSIF14', 'Health', 'house', '119:HSIF', 'standing'],
    ['119:HSIF03', 'Energy', 'house', '119:HSIF', 'standing'],
    ['119:HSAG', 'House Agriculture', 'house', null, 'standing'],
    ['119:HSWM', 'House Ways and Means', 'house', null, 'standing'],
    ['119:HLIG', 'House Permanent Select Committee on Intelligence', 'house', null, 'select'],
    ['119:SSAS', 'Senate Armed Services', 'senate', null, 'standing'],
    ['119:SSAS14', 'Airland', 'senate', '119:SSAS', 'standing'],
    ['119:SSBK', 'Senate Banking, Housing, and Urban Affairs', 'senate', null, 'standing'],
    ['119:SSBK08', 'Securities, Insurance, and Investment', 'senate', '119:SSBK', 'standing'],
    ['119:SSFI', 'Senate Finance', 'senate', null, 'standing'],
    ['119:SSEG', 'Senate Energy and Natural Resources', 'senate', null, 'standing'],
    ['119:SSCM', 'Senate Commerce, Science, and Transportation', 'senate', null, 'standing'],
    ['119:JSEC', 'Joint Economic Committee', 'joint', null, 'joint'],
  ].map(([code, name, chamber, parent, type]) => ({ code, name, chamber, parent, type, level: parent ? 'sub' : 'main' }));
  const committeeByCode = Object.fromEntries(committees.map((c) => [c.code, c]));

  // ---------- Mitgliedschaften mit Verlauf (Zeiträume, beim Lesen berechnet – hier vorberechnet) ----------
  // source: quelle (congress-legislators) | korrektur (Handeintrag)
  const memberships = [];
  const ms = (bioguide, code, role, from, to = null, source = 'quelle', note = null) =>
    memberships.push({ bioguide, code, role, from, to, source, note });
  // House
  ms('M000101', '119:HSAS', 'chair', CONGRESS_START);
  ms('M000101', '119:HSAS28', 'ex_officio', CONGRESS_START);
  ms('M000101', '119:HLIG', 'member', CONGRESS_START);
  ms('M000102', '119:HSBA', 'ranking_member', CONGRESS_START);
  ms('M000102', '119:HSBA21', 'member', CONGRESS_START);
  ms('M000103', '119:HSAS', 'member', CONGRESS_START);
  ms('M000103', '119:HSAS25', 'member', CONGRESS_START, '2025-07-15');
  ms('M000103', '119:HSAS25', 'chair', '2025-07-15');
  ms('M000103', '119:HSAS28', 'member', CONGRESS_START);
  ms('M000104', '119:HSIF', 'member', CONGRESS_START);
  ms('M000104', '119:HSIF14', 'ranking_member', CONGRESS_START);
  ms('M000105', '119:HSBA', 'member', CONGRESS_START);
  ms('M000105', '119:HSBA16', 'chair', CONGRESS_START);
  ms('M000105', '119:JSEC', 'member', CONGRESS_START);
  ms('M000106', '119:HSAG', 'member', CONGRESS_START);
  ms('M000106', '119:HSIF', 'member', '2025-09-22');
  ms('M000107', '119:HSIF', 'chair', CONGRESS_START);
  ms('M000107', '119:HSIF03', 'ex_officio', CONGRESS_START);
  ms('M000108', '119:HSAS', 'member', CONGRESS_START);
  ms('M000108', '119:HSAS25', 'ranking_member', CONGRESS_START);
  ms('M000109', '119:HSWM', 'member', CONGRESS_START);
  ms('M000109', '119:HSBA', 'member', CONGRESS_START, '2025-04-30');
  ms('M000110', '119:HSAG', 'ranking_member', CONGRESS_START);
  ms('M000111', '119:HSIF', 'member', CONGRESS_START);
  ms('M000111', '119:HSIF03', 'chair', CONGRESS_START);
  ms('M000111', '119:HSAG', 'member', CONGRESS_START);
  ms('M000112', '119:HSBA', 'member', CONGRESS_START);
  ms('M000112', '119:HSBA21', 'ranking_member', CONGRESS_START);
  ms('M000113', '119:HLIG', 'chair', CONGRESS_START);
  ms('M000113', '119:HSAS', 'member', CONGRESS_START);
  ms('M000114', '119:HSIF', 'member', CONGRESS_START);
  ms('M000114', '119:HSIF14', 'member', CONGRESS_START);
  ms('M000114', '119:JSEC', 'member', CONGRESS_START);
  // Senate
  ms('S000201', '119:SSEG', 'chair', CONGRESS_START);
  ms('S000201', '119:SSFI', 'member', CONGRESS_START);
  ms('S000202', '119:SSAS', 'member', CONGRESS_START);
  ms('S000202', '119:SSAS14', 'ranking_member', CONGRESS_START);
  ms('S000202', '119:SSBK', 'member', CONGRESS_START);
  ms('S000203', '119:SSBK', 'chair', CONGRESS_START);
  ms('S000203', '119:SSBK08', 'ex_officio', CONGRESS_START);
  ms('S000203', '119:JSEC', 'vice_chair', CONGRESS_START);
  ms('S000204', '119:SSCM', 'member', CONGRESS_START);
  ms('S000204', '119:SSEG', 'ranking_member', CONGRESS_START);
  ms('S000205', '119:SSAS', 'chair', CONGRESS_START);
  ms('S000205', '119:SSAS14', 'ex_officio', CONGRESS_START);
  ms('S000205', '119:SSFI', 'member', CONGRESS_START, '2026-02-10');
  ms('S000206', '119:SSCM', 'member', CONGRESS_START);
  ms('S000206', '119:SSBK08', 'ranking_member', '2025-01-03', '2025-03-20', 'korrektur',
    'Rechtliches Datum laut S.Res. 41, Quelle nannte erst den 2025-02-11');
  ms('S000206', '119:SSBK08', 'ranking_member', '2025-03-20');
  ms('S000206', '119:SSBK', 'member', CONGRESS_START);

  const ROLE_LABEL = { chair: 'Chair', vice_chair: 'Vice Chair', ranking_member: 'Ranking Member', ex_officio: 'Ex officio', member: 'Mitglied' };

  // ---------- Wertpapiere (Klassifikation aus FMP profile + sec-profile) ----------
  const securities = [
    ['NVDA', 'NVIDIA Corp', 'Technology', 'Semiconductors', '3674', 'Semiconductors & Related Devices', 'Stock', 140],
    ['MSFT', 'Microsoft Corp', 'Technology', 'Software - Infrastructure', '7372', 'Services-Prepackaged Software', 'Stock', 420],
    ['AAPL', 'Apple Inc', 'Technology', 'Consumer Electronics', '3571', 'Electronic Computers', 'Stock', 235],
    ['AVGO', 'Broadcom Inc', 'Technology', 'Semiconductors', '3674', 'Semiconductors & Related Devices', 'Stock', 220],
    ['CRWD', 'CrowdStrike Holdings Inc', 'Technology', 'Software - Infrastructure', '7372', 'Services-Prepackaged Software', 'Stock', 350],
    ['PANW', 'Palo Alto Networks Inc', 'Technology', 'Software - Infrastructure', '7372', 'Services-Prepackaged Software', 'Stock', 180],
    ['PLTR', 'Palantir Technologies Inc', 'Technology', 'Software - Infrastructure', '7372', 'Services-Prepackaged Software', 'Stock', 75],
    ['LMT', 'Lockheed Martin Corp', 'Industrials', 'Aerospace & Defense', '3760', 'Guided Missiles & Space Vehicles & Parts', 'Stock', 470],
    ['RTX', 'RTX Corp', 'Industrials', 'Aerospace & Defense', '3724', 'Aircraft Engines & Engine Parts', 'Stock', 118],
    ['GD', 'General Dynamics Corp', 'Industrials', 'Aerospace & Defense', '3730', 'Ship & Boat Building & Repairing', 'Stock', 265],
    ['NOC', 'Northrop Grumman Corp', 'Industrials', 'Aerospace & Defense', '3812', 'Search, Detection, Navigation, Guidance', 'Stock', 480],
    ['BA', 'Boeing Co', 'Industrials', 'Aerospace & Defense', '3721', 'Aircraft', 'Stock', 170],
    ['DE', 'Deere & Co', 'Industrials', 'Agricultural - Machinery', '3523', 'Farm Machinery & Equipment', 'Stock', 430],
    ['JPM', 'JPMorgan Chase & Co', 'Financial Services', 'Banks - Diversified', '6021', 'National Commercial Banks', 'Stock', 240],
    ['GS', 'Goldman Sachs Group Inc', 'Financial Services', 'Financial - Capital Markets', '6211', 'Security Brokers, Dealers & Flotation Companies', 'Stock', 580],
    ['COIN', 'Coinbase Global Inc', 'Financial Services', 'Financial - Data & Stock Exchanges', '6199', 'Finance Services', 'Stock', 260],
    ['XOM', 'Exxon Mobil Corp', 'Energy', 'Oil & Gas Integrated', '2911', 'Petroleum Refining', 'Stock', 110],
    ['CVX', 'Chevron Corp', 'Energy', 'Oil & Gas Integrated', '2911', 'Petroleum Refining', 'Stock', 155],
    ['NEE', 'NextEra Energy Inc', 'Utilities', 'Regulated Electric', '4911', 'Electric Services', 'Stock', 72],
    ['UNH', 'UnitedHealth Group Inc', 'Healthcare', 'Medical - Healthcare Plans', '6324', 'Hospital & Medical Service Plans', 'Stock', 510],
    ['LLY', 'Eli Lilly and Co', 'Healthcare', 'Drug Manufacturers - General', '2834', 'Pharmaceutical Preparations', 'Stock', 780],
    ['PFE', 'Pfizer Inc', 'Healthcare', 'Drug Manufacturers - General', '2834', 'Pharmaceutical Preparations', 'Stock', 26],
    ['ADM', 'Archer-Daniels-Midland Co', 'Consumer Defensive', 'Agricultural Farm Products', '2070', 'Fats & Oils', 'Stock', 50],
    ['KO', 'Coca-Cola Co', 'Consumer Defensive', 'Beverages - Non-Alcoholic', '2080', 'Beverages', 'Stock', 63],
    ['WMT', 'Walmart Inc', 'Consumer Defensive', 'Discount Stores', '5331', 'Retail-Variety Stores', 'Stock', 90],
    ['AMZN', 'Amazon.com Inc', 'Consumer Cyclical', 'Specialty Retail', '5961', 'Retail-Catalog & Mail-Order Houses', 'Stock', 220],
    ['TSLA', 'Tesla Inc', 'Consumer Cyclical', 'Auto - Manufacturers', '3711', 'Motor Vehicles & Passenger Car Bodies', 'Stock', 400],
    ['GOOGL', 'Alphabet Inc', 'Communication Services', 'Internet Content & Information', '7370', 'Services-Computer Programming, Data Processing', 'Stock', 190],
    ['META', 'Meta Platforms Inc', 'Communication Services', 'Internet Content & Information', '7370', 'Services-Computer Programming, Data Processing', 'Stock', 600],
    ['SPY', 'SPDR S&P 500 ETF Trust', null, null, null, null, 'ETF', 590],
  ].map(([symbol, name, sector, industry, sicCode, sicDescription, assetType, p0]) => ({
    symbol, name, sector, industry, sicCode, sicDescription, assetType, p0,
    classificationChanges: [],
  }));
  // eine Klassifikationsänderung als Beispiel (wöchentlich gespeichert, nur Änderungen)
  securities.find((s) => s.symbol === 'PLTR').classificationChanges.push(
    { date: '2025-08-11', field: 'industry', from: 'Software - Application', to: 'Software - Infrastructure' });
  const securityBySymbol = Object.fromEntries(securities.map((s) => [s.symbol, s]));

  // ---------- EOD-Kurse (Zufallsweg, erfunden) ----------
  const prices = {};
  for (const s of securities) {
    const drift = s.symbol === 'SPY' ? 0.0005 : (rnd() - 0.4) * 0.002;
    const vol = s.symbol === 'SPY' ? 0.009 : 0.012 + rnd() * 0.018;
    let p = s.p0;
    prices[s.symbol] = tradingDays.map((d) => {
      p = Math.max(1, p * (1 + drift + (rnd() - 0.5) * 2 * vol));
      return [d, Math.round(p * 100) / 100];
    });
  }
  const priceIndex = {};
  for (const sym in prices) priceIndex[sym] = Object.fromEntries(prices[sym].map(([d, c], i) => [d, i]));
  // Schlusskurs am Tag oder am nächsten Handelstag
  function closeOnOrAfter(symbol, date) {
    const series = prices[symbol]; if (!series) return null;
    let i = priceIndex[symbol][date];
    if (i === undefined) { i = series.findIndex(([d]) => d >= date); if (i < 0) return null; }
    return { date: series[i][0], close: series[i][1], i };
  }

  // ---------- Trades (FMP-Felder) ----------
  const AMOUNTS = ['$1,001 - $15,000', '$15,001 - $50,000', '$50,001 - $100,000', '$100,001 - $250,000',
    '$250,001 - $500,000', '$500,001 - $1,000,000', '$1,000,001 - $5,000,000'];
  const AMOUNT_WEIGHTS = [50, 22, 11, 8, 5, 3, 1];
  function weightedAmount() {
    let r = rnd() * 100;
    for (let i = 0; i < AMOUNTS.length; i++) { r -= AMOUNT_WEIGHTS[i]; if (r <= 0) return AMOUNTS[i]; }
    return AMOUNTS[0];
  }
  // Vorlieben je Abgeordnetem, damit Profile unterschiedlich aussehen
  const preferences = {
    M000101: ['LMT', 'RTX', 'GD', 'NOC', 'PLTR', 'BA'], M000103: ['PLTR', 'CRWD', 'PANW', 'LMT', 'NVDA'],
    M000102: ['JPM', 'GS', 'COIN', 'AAPL'], M000105: ['GS', 'JPM', 'MSFT', 'SPY'], M000112: ['COIN', 'NVDA', 'META'],
    M000104: ['UNH', 'LLY', 'PFE'], M000107: ['XOM', 'CVX', 'NEE', 'UNH'], M000111: ['XOM', 'CVX', 'DE', 'ADM'],
    M000106: ['ADM', 'DE', 'KO', 'WMT'], M000110: ['DE', 'ADM', 'MSFT'], M000113: ['PLTR', 'NOC', 'MSFT', 'GOOGL'],
    S000201: ['XOM', 'CVX', 'NEE'], S000203: ['JPM', 'GS', 'COIN'], S000205: ['LMT', 'GD', 'BA', 'RTX'],
    S000202: ['RTX', 'NOC', 'JPM'], S000204: ['NEE', 'TSLA', 'GOOGL'], S000206: ['AMZN', 'META', 'GS'],
  };
  const stockUniverse = securities.filter((s) => s.symbol !== 'SPY').map((s) => s.symbol);
  const activity = { M000101: 9, M000103: 8, M000105: 7, M000112: 6, M000107: 6, S000203: 6, S000205: 5 };

  // Trade-ID: im echten System Hash über link, alle Felder und laufende Nummer (ADR). Hier kurzer Pseudohash.
  function pseudoHash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  const trades = [];
  const filings = [];
  let filingNo = 20030000;
  for (const m of members) {
    const nFilings = activity[m.bioguide] ?? between(1, 4);
    for (let f = 0; f < nFilings; f++) {
      // ein Teil der ersten Meldungen fällt in die Woche seit dem letzten Besuch
      const disclosureDate = f === 0 && rnd() < 0.4
        ? pick(['2026-11-28', '2026-12-01', '2026-12-02', '2026-12-03'])
        : tradingDays[between(40, tradingDays.length - 1)];
      const link = m.chamber === 'house'
        ? `https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/${disclosureDate.slice(0, 4)}/${filingNo++}.pdf`
        : `https://efdsearch.senate.gov/search/view/ptr/${pseudoHash(m.bioguide + disclosureDate)}-${pseudoHash(disclosureDate + f)}/`;
      const nTrades = between(1, rnd() < 0.2 ? 9 : 4);
      const filing = { link, bioguide: m.bioguide, disclosureDate, tradeIds: [] };
      for (let t = 0; t < nTrades; t++) {
        const transactionDate = addDays(disclosureDate, -between(3, 44));
        const pref = preferences[m.bioguide];
        const symbol = pref && rnd() < 0.7 ? pick(pref) : pick(stockUniverse);
        const sec = securityBySymbol[symbol];
        const type = rnd() < 0.55 ? 'Purchase' : (rnd() < 0.7 ? 'Sale' : 'Sale (Partial)');
        const owner = m.chamber === 'house' ? pick(['', '', 'Joint', 'Spouse']) : pick(['Self', 'Self', 'Spouse', 'Joint']);
        const row = {
          symbol, senateID: m.bioguide, disclosureDate, transactionDate,
          firstName: m.firstName, lastName: m.lastName, office: m.name, district: m.district,
          owner, assetDescription: sec.name, assetType: sec.assetType, type, amount: weightedAmount(),
          capitalGainsOver200USD: type === 'Purchase' ? 'False' : pick(['True', 'False']), comment: '', link,
        };
        row.id = pseudoHash(link + JSON.stringify(row) + '#1');
        row.chamber = m.chamber;
        trades.push(row); filing.tradeIds.push(row.id);
      }
      filings.push(filing);
    }
  }
  // Sonderfälle aus der FMP-Recherche: leeres Symbol, Anleihe, Option
  const specials = [
    { m: 'S000201', symbol: '', assetDescription: 'Berkshire Hathaway Inc', assetType: 'Stock', type: 'Purchase', amount: '$15,001 - $50,000' },
    { m: 'S000202', symbol: '', assetDescription: 'US Treasury Bill 4.2% 03/2026', assetType: 'Government Bond', type: 'Purchase', amount: '$250,001 - $500,000' },
    { m: 'M000101', symbol: 'NVDA', assetDescription: 'NVIDIA Corp Call 01/15/2027 $150', assetType: 'Stock Option', type: 'Purchase', amount: '$50,001 - $100,000' },
  ];
  for (const sp of specials) {
    const m = memberById[sp.m];
    const disclosureDate = '2026-11-' + String(between(28, 30)).padStart(2, '0');
    const transactionDate = addDays(disclosureDate, -between(10, 30));
    const link = m.chamber === 'house'
      ? `https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/2026/${filingNo++}.pdf`
      : `https://efdsearch.senate.gov/search/view/ptr/${pseudoHash(sp.assetDescription)}/`;
    const row = { symbol: sp.symbol, senateID: m.bioguide, disclosureDate, transactionDate, firstName: m.firstName,
      lastName: m.lastName, office: m.name, district: m.district, owner: m.chamber === 'house' ? '' : 'Self',
      assetDescription: sp.assetDescription, assetType: sp.assetType, type: sp.type, amount: sp.amount,
      capitalGainsOver200USD: 'False', comment: sp.assetType === 'Stock Option' ? 'Call options; strike $150' : '', link };
    row.id = pseudoHash(link + JSON.stringify(row) + '#1');
    row.chamber = m.chamber;
    trades.push(row);
    filings.push({ link, bioguide: m.bioguide, disclosureDate, tradeIds: [row.id] });
  }
  trades.sort((a, b) => b.disclosureDate.localeCompare(a.disclosureDate) || b.transactionDate.localeCompare(a.transactionDate));
  filings.sort((a, b) => b.disclosureDate.localeCompare(a.disclosureDate));
  const tradeById = Object.fromEntries(trades.map((t) => [t.id, t]));

  // ---------- Meldungen (Probleme, gesammelt; Mail nur bei Ausfall) ----------
  const reports = [
    { id: 'r1', date: '2026-12-03', severity: 'warnung', area: 'Trades', status: 'offen',
      title: 'Trade ohne Symbol', text: 'S000201 „Berkshire Hathaway Inc“ (Purchase, 2026-11) hat kein Symbol. Kein Kurs, keine Klassifikation.' },
    { id: 'r2', date: '2026-12-03', severity: 'warnung', area: 'Kurse', status: 'offen',
      title: 'Kein Kurs für Anleihe', text: 'S000202 „US Treasury Bill 4.2% 03/2026“: Asset-Typ Government Bond, keine EOD-Kurse.' },
    { id: 'r3', date: '2026-12-01', severity: 'info', area: 'Politikerprofile', status: 'offen',
      title: 'Korrektur durch Quelle aufgehoben', text: 'S000206 in 119:SSBK08: Quellstand 4f1c2e0 setzt Ranking Member ab 2025-03-20; die Korrektur gilt bis dahin.' },
    { id: 'r4', date: '2026-11-30', severity: 'warnung', area: 'Politikerprofile', status: 'offen',
      title: 'Unbekannter Rollentitel', text: '„Co-Chair“ in 119:JSEC (Quellstand 9ab77d1). Bis zur Zuordnung als member gelesen.' },
    { id: 'r5', date: '2026-11-24', severity: 'info', area: 'Klassifikation', status: 'erledigt',
      title: 'Klassifikation geändert', text: 'PLTR: industry „Software - Application“ → „Software - Infrastructure“.' },
    { id: 'r6', date: '2026-11-18', severity: 'fehler', area: 'Trades', status: 'erledigt',
      title: 'Abruf fehlgeschlagen', text: 'senate-latest: HTTP 503 bei drei Versuchen. Nachgeholt am 2026-11-19.' },
    { id: 'r7', date: '2026-10-02', severity: 'warnung', area: 'Politikerprofile', status: 'erledigt',
      title: 'Quelle 90 Tage unverändert', text: 'committee-membership-current.yaml seit 2026-07-03 unverändert. Aufgelöst durch Quellstand vom 2026-10-06.' },
  ];

  // ---------- Status der Abrufe (für Kopf- oder Fußzeilen) ----------
  const fetchStatus = [
    { source: 'FMP Trades (House, Senate)', last: '2026-12-03 06:10', next: '2026-12-04 06:10', ok: true },
    { source: 'FMP EOD-Kurse', last: '2026-12-03 23:30', next: '2026-12-04 23:30', ok: true },
    { source: 'FMP Klassifikation', last: '2026-11-30 05:00', next: '2026-12-07 05:00', ok: true },
    { source: 'Politikerprofile (congress-legislators)', last: '2026-11-30 04:00', next: '2026-12-07 04:00', ok: true },
  ];

  // ---------- Abfragen ----------
  function membershipsAt(bioguide, date) {
    return memberships.filter((x) => x.bioguide === bioguide && x.from <= date && (x.to === null || x.to > date));
  }
  function membershipsOf(bioguide) { return memberships.filter((x) => x.bioguide === bioguide); }
  function membersOfCommittee(code) { return memberships.filter((x) => x.code === code); }
  function subcommitteesOf(code) { return committees.filter((c) => c.parent === code); }
  function tradesOf(bioguide) { return trades.filter((t) => t.senateID === bioguide); }
  function tradesOfSymbol(symbol) { return trades.filter((t) => t.symbol === symbol); }
  function filingOf(trade) { return filings.find((f) => f.link === trade.link); }
  function isNew(trade) { return trade.disclosureDate > LAST_VISIT; }
  function reportingLag(trade) { return daysBetween(trade.transactionDate, trade.disclosureDate); }
  function amountRange(amount) {
    const nums = amount.replace(/[$,]/g, '').split(' - ').map(Number);
    return { low: nums[0], high: nums[1] ?? nums[0], mid: (nums[0] + (nums[1] ?? nums[0])) / 2 };
  }
  // Rendite ab Handelsdatum nach festen Fristen, Aktie und SPY (nur Anzeige, keine Bewertung)
  const HORIZONS = [30, 90, 180];
  function returnsFor(trade) {
    if (!trade.symbol || !prices[trade.symbol]) return null;
    const base = closeOnOrAfter(trade.symbol, trade.transactionDate);
    const spyBase = closeOnOrAfter('SPY', trade.transactionDate);
    if (!base || !spyBase) return null;
    return HORIZONS.map((h) => {
      const target = addDays(trade.transactionDate, h);
      if (target > DATA_UNTIL) return { h, stock: null, spy: null, diff: null };
      const p = closeOnOrAfter(trade.symbol, target); const s = closeOnOrAfter('SPY', target);
      const stock = p.close / base.close - 1; const spy = s.close / spyBase.close - 1;
      return { h, stock, spy, diff: stock - spy };
    }).concat([(() => {
      const last = prices[trade.symbol][prices[trade.symbol].length - 1];
      const spyLast = prices.SPY[prices.SPY.length - 1];
      const stock = last[1] / base.close - 1; const spy = spyLast[1] / spyBase.close - 1;
      return { h: 'heute', stock, spy, diff: stock - spy };
    })()]);
  }
  function priceSeries(symbol, from, to) {
    return (prices[symbol] || []).filter(([d]) => (!from || d >= from) && (!to || d <= to));
  }
  function search(q) {
    q = q.trim().toLowerCase(); if (!q) return [];
    const out = [];
    for (const m of members) if (m.name.toLowerCase().includes(q) || m.bioguide.toLowerCase() === q)
      out.push({ kind: 'member', id: m.bioguide, label: m.name, sub: `${m.party}-${m.district} · ${m.chamber === 'house' ? 'House' : 'Senate'}` });
    for (const s of securities) if (s.symbol.toLowerCase().startsWith(q) || s.name.toLowerCase().includes(q))
      out.push({ kind: 'security', id: s.symbol, label: `${s.symbol} · ${s.name}`, sub: s.industry || s.assetType });
    for (const c of committees) if (c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q))
      out.push({ kind: 'committee', id: c.code, label: c.name, sub: c.code + (c.parent ? ' · Unterausschuss' : '') });
    return out.slice(0, 20);
  }

  // ---------- Formatierung ----------
  const fmtDate = (s) => s ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : '–';
  const fmtPct = (x) => x === null || x === undefined ? '–' : `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1)} %`;
  const fmtUsd = (x) => '$' + Math.round(x).toLocaleString('en-US');
  const fmtAmountShort = (amount) => {
    const r = amountRange(amount); const k = (n) => n >= 1e6 ? Math.round(n / 1e6) + ' Mio.' : Math.round(n / 1000) + 'k';
    return `${k(r.low)}–${k(r.high)}`;
  };
  const typeLabel = (t) => ({ Purchase: 'Kauf', Sale: 'Verkauf', 'Sale (Partial)': 'Teilverkauf', Exchange: 'Tausch' })[t] || t;
  const partyColor = (p) => ({ D: '#2563eb', R: '#dc2626', I: '#7c3aed' })[p];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ---------- Kurschart (SVG, gemeinsam für alle Varianten) ----------
  // opts: { symbol, from, to, markers: [{date, label, color}], width, height, withSpy }
  function priceChartSVG(opts) {
    const W = opts.width || 640, H = opts.height || 220, P = { l: 44, r: 12, t: 12, b: 24 };
    const series = priceSeries(opts.symbol, opts.from, opts.to);
    if (series.length < 2) return `<svg width="${W}" height="${H}"><text x="10" y="20" font-size="12" fill="#888">Keine Kurse</text></svg>`;
    const base = series[0][1];
    let lines = [{ pts: series.map(([d, c]) => [d, c / base - 1]), color: opts.color || '#0f172a', w: 1.8 }];
    if (opts.withSpy !== false) {
      const spy = priceSeries('SPY', series[0][0], series[series.length - 1][0]);
      const sb = spy[0][1];
      lines.push({ pts: spy.map(([d, c]) => [d, c / sb - 1]), color: '#94a3b8', w: 1.2, dash: '4 3' });
    }
    const all = lines.flatMap((l) => l.pts.map((p) => p[1]));
    const min = Math.min(...all), max = Math.max(...all);
    const x0 = s2d(series[0][0]).getTime(), x1 = s2d(series[series.length - 1][0]).getTime();
    const X = (d) => P.l + (s2d(d).getTime() - x0) / (x1 - x0) * (W - P.l - P.r);
    const Y = (v) => P.t + (max - v) / (max - min || 1) * (H - P.t - P.b);
    const path = (pts) => pts.map(([d, v], i) => `${i ? 'L' : 'M'}${X(d).toFixed(1)},${Y(v).toFixed(1)}`).join('');
    const ticks = [min, (min + max) / 2, max];
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px" role="img" aria-label="Kursverlauf ${esc(opts.symbol)} und SPY">`;
    for (const v of ticks) svg += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e2e8f0"/><text x="${P.l - 6}" y="${Y(v) + 4}" font-size="10" text-anchor="end" fill="#64748b">${fmtPct(v)}</text>`;
    if (min < 0 && max > 0) svg += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(0)}" y2="${Y(0)}" stroke="#cbd5e1"/>`;
    svg += `<text x="${P.l}" y="${H - 6}" font-size="10" fill="#64748b">${fmtDate(series[0][0])}</text><text x="${W - P.r}" y="${H - 6}" font-size="10" text-anchor="end" fill="#64748b">${fmtDate(series[series.length - 1][0])}</text>`;
    for (const l of lines) svg += `<path d="${path(l.pts)}" fill="none" stroke="${l.color}" stroke-width="${l.w}" ${l.dash ? `stroke-dasharray="${l.dash}"` : ''}/>`;
    // Beschriftungen stufenweise versetzen, damit nahe Marker nicht überlappen
    (opts.markers || []).forEach((m, i) => {
      if (m.date < series[0][0] || m.date > series[series.length - 1][0]) return;
      svg += `<line x1="${X(m.date)}" x2="${X(m.date)}" y1="${P.t}" y2="${H - P.b}" stroke="${m.color || '#f59e0b'}" stroke-width="1.2"/><text x="${X(m.date) + (X(m.date) > W - 70 ? -3 : 3)}" text-anchor="${X(m.date) > W - 70 ? 'end' : 'start'}" y="${P.t + 10 + (i % 3) * 12}" font-size="10" fill="${m.color || '#b45309'}">${esc(m.label)}</text>`;
    });
    return svg + '</svg>';
  }

  // ---------- Routing (Hash) – gemeinsam, damit Links zwischen Varianten gleich bleiben ----------
  // #/start  #/trades?filter…  #/trade/<id>  #/members  #/member/<bioguide>  #/security/<symbol>
  // #/committees  #/committee/<code>  #/meldungen
  function parseRoute() {
    const h = location.hash.replace(/^#\/?/, '') || 'start';
    const [path, query = ''] = h.split('?');
    const [page, ...rest] = path.split('/');
    return { page, id: rest.length ? decodeURIComponent(rest.join('/')) : null, params: new URLSearchParams(query) };
  }
  const link = {
    start: () => '#/start', trades: (q) => '#/trades' + (q ? '?' + q : ''), trade: (id) => `#/trade/${id}`,
    members: () => '#/members', member: (id) => `#/member/${id}`, security: (s) => `#/security/${encodeURIComponent(s)}`,
    committees: () => '#/committees', committee: (c) => `#/committee/${encodeURIComponent(c)}`, meldungen: () => '#/meldungen',
  };

  window.CT = {
    TODAY, DATA_UNTIL, LAST_VISIT, CONGRESS_START, HORIZONS, ROLE_LABEL, AMOUNTS,
    members, memberById, committees, committeeByCode, memberships, securities, securityBySymbol,
    trades, tradeById, filings, reports, fetchStatus, prices,
    membershipsAt, membershipsOf, membersOfCommittee, subcommitteesOf, tradesOf, tradesOfSymbol, filingOf,
    isNew, reportingLag, amountRange, returnsFor, priceSeries, closeOnOrAfter, search,
    fmtDate, fmtPct, fmtUsd, fmtAmountShort, typeLabel, partyColor, esc, addDays, daysBetween,
    priceChartSVG, parseRoute, link,
  };
})();
