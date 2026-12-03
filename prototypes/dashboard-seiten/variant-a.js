// PROTOTYP – Wegwerf-Code. Variante A: klassische mehrseitige App mit fester Seitenleiste und Tabellen.
// Filter, Sortierung und Seite liegen im Hash-Query (#/trades?…), damit Links teilbar sind.
(function () {
  'use strict';
  const CT = window.CT;
  const { esc, fmtDate, fmtPct } = CT;
  const PAGE_SIZE = 50;

  // ---------- Styles ----------
  const CSS = `
  body { margin: 0; background: #fff; }
  .va-app { --ink: #111827; --ink2: #4b5563; --ink3: #6b7280; --line: #e5e7eb; --line2: #f0f1f4; --bg: #f9fafb; --acc: #4f46e5; --accbg: #eef2ff;
    display: flex; min-height: 100vh; font: 14px/1.5 ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: var(--ink);
    font-variant-numeric: tabular-nums; -webkit-font-smoothing: antialiased; }
  .va-app *, .va-app *::before, .va-app *::after { box-sizing: border-box; }
  .va-app a { color: inherit; text-decoration: none; }
  .va-app .va-main a:not(.va-chip):not(.va-btn):not(.va-plain) { color: #3730a3; }
  .va-app .va-main a:not(.va-chip):not(.va-btn):hover { text-decoration: underline; text-underline-offset: 2px; }
  .va-app a:focus-visible, .va-app button:focus-visible, .va-app input:focus-visible, .va-app select:focus-visible, .va-app summary:focus-visible {
    outline: 2px solid var(--acc); outline-offset: 2px; border-radius: 4px; }
  .va-side { width: 232px; flex: none; background: var(--bg); border-right: 1px solid var(--line); padding: 16px 12px 70px; position: sticky; top: 0; height: 100vh; overflow-y: auto; }
  .va-brand { display: flex; align-items: center; gap: 10px; padding: 2px 8px 18px; font-weight: 650; font-size: 15px; letter-spacing: -.01em; }
  .va-logo { width: 26px; height: 26px; border-radius: 7px; background: var(--ink); color: #fff; display: grid; place-items: center; font-size: 13px; font-weight: 700; }
  .va-brand small { display: block; font-weight: 400; font-size: 12px; color: var(--ink3); letter-spacing: 0; }
  .va-app .va-side a { display: flex; justify-content: space-between; align-items: center; color: var(--ink2); padding: 6px 10px; border-radius: 6px; margin-bottom: 2px; font-weight: 500; }
  .va-app .va-side a:hover { background: #eef0f3; color: var(--ink); }
  .va-app .va-side a[aria-current="page"] { background: #fff; color: var(--ink); box-shadow: 0 0 0 1px var(--line), 0 1px 2px rgba(16,24,40,.05); font-weight: 600; }
  .va-badge-n { background: #fee2e2; color: #991b1b; border-radius: 10px; padding: 0 7px; font-size: 12px; font-weight: 600; }
  .va-search { padding: 0 2px 14px; }
  .va-search label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  .va-search input { width: 100%; height: 32px; padding: 0 10px; border-radius: 6px; border: 1px solid var(--line); background: #fff; color: var(--ink); font: inherit; }
  .va-side-foot { margin: 20px 8px 0; padding-top: 14px; border-top: 1px solid var(--line); font-size: 12px; color: var(--ink3); line-height: 1.7; }
  .va-side-foot b { color: var(--ink2); font-weight: 600; }
  .va-main { flex: 1; min-width: 0; padding: 28px 32px 70px; max-width: 1480px; }
  .va-head { margin-bottom: 20px; }
  .va-head h1 { font-size: 24px; line-height: 1.25; font-weight: 650; letter-spacing: -.02em; margin: 0; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .va-main h2 { font-size: 13px; font-weight: 600; margin: 32px 0 10px; color: var(--ink); letter-spacing: 0; }
  .va-main h2 .va-count { color: var(--ink3); font-weight: 400; margin-left: 6px; }
  .va-sub { color: var(--ink3); margin: 4px 0 0; }
  .va-muted { color: var(--ink3); }
  .va-small { font-size: 12px; }
  .va-crumb { font-size: 12px; margin-bottom: 10px; color: var(--ink3); }
  .va-avatar { width: 44px; height: 44px; border-radius: 50%; display: inline-grid; place-items: center; color: #fff; font-weight: 650; font-size: 15px; flex: none; }
  .va-stats { display: flex; flex-wrap: wrap; border: 1px solid var(--line); border-radius: 10px; margin: 16px 0 0; background: #fff; }
  .va-stat { padding: 10px 20px 10px 16px; border-right: 1px solid var(--line); min-width: 130px; flex: 1; }
  .va-stat:last-child { border-right: 0; }
  .va-stat span { display: block; font-size: 12px; color: var(--ink3); }
  .va-stat b { font-size: 17px; font-weight: 600; letter-spacing: -.01em; }
  .va-stat b small { font-size: 12px; font-weight: 400; color: var(--ink3); }
  .va-kpis { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
  .va-kpi { border: 1px solid var(--line); border-radius: 10px; padding: 14px 18px; display: block; }
  .va-app a.va-kpi:hover { border-color: #c7cbd3; background: var(--bg); text-decoration: none; }
  .va-kpi span { display: block; color: var(--ink3); }
  .va-kpi b { display: block; font-size: 32px; line-height: 1.15; font-weight: 600; letter-spacing: -.02em; color: var(--ink); margin: 2px 0; }
  .va-kpi em { font-style: normal; font-size: 12px; color: #3730a3; }
  .va-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr); gap: 32px; align-items: start; }
  .va-cols > div > h2:first-child { margin-top: 0; }
  .va-tablewrap { overflow-x: auto; border: 1px solid var(--line); border-radius: 10px; background: #fff; }
  .va-table { border-collapse: collapse; width: 100%; }
  .va-table th, .va-table td { font-size: 13px; padding: 7px 10px; text-align: left; vertical-align: top; border-bottom: 1px solid var(--line2); }
  .va-table thead th { background: var(--bg); font-weight: 500; font-size: 12px; color: var(--ink3); white-space: nowrap; border-bottom: 1px solid var(--line); padding-top: 7px; padding-bottom: 7px; }
  .va-app .va-table thead th a { color: var(--ink3); }
  .va-app .va-table thead th[aria-sort="ascending"] a, .va-app .va-table thead th[aria-sort="descending"] a { color: var(--ink); font-weight: 600; }
  .va-app .va-table thead th a:hover { color: var(--ink); text-decoration: none; }
  .va-table tbody tr:last-child td, .va-table tbody tr:last-child th { border-bottom: 0; }
  .va-table tbody tr { transition: background .08s; }
  .va-table tbody tr:hover { background: var(--bg); }
  .va-table tr[data-href] { cursor: pointer; }
  .va-table tr[data-href]:hover td:first-child { box-shadow: inset 2px 0 0 var(--acc); }
  .va-table tr.va-corr { background: #fffbeb; }
  .va-table .va-num { text-align: right; }
  .va-nowrap { white-space: nowrap; }
  .va-table.va-kv th { width: 190px; background: transparent; font-weight: 400; color: var(--ink3); white-space: nowrap; font-size: 13px; }
  .va-table.va-kv td { word-break: break-word; }
  .va-party { font-weight: 600; white-space: nowrap; font-size: 12px; }
  .va-buy, .va-sell { display: inline-flex; align-items: center; gap: 4px; padding: 1px 8px; border-radius: 999px; font-weight: 500; white-space: nowrap; font-size: 12px; }
  .va-buy { color: #166534; background: #ecfdf3; box-shadow: inset 0 0 0 1px #abefc6; }
  .va-sell { color: #9a3412; background: #fff4ed; box-shadow: inset 0 0 0 1px #f9dbaf; }
  .va-pos { color: #15803d; } .va-neg { color: #b91c1c; }
  .va-new { background: var(--accbg); color: #3730a3; font-size: 11px; font-weight: 600; border-radius: 999px; padding: 0 7px; margin-left: 6px; }
  .va-tag { display: inline-block; border-radius: 999px; padding: 0 8px; font-size: 12px; background: #f3f4f6; color: var(--ink2); white-space: nowrap; font-weight: 500; }
  .va-tag.va-korr { background: #fef3c7; color: #92400e; }
  .va-sev-fehler { background: #fee2e2; color: #991b1b; }
  .va-sev-warnung { background: #fef3c7; color: #92400e; }
  .va-sev-info { background: #e0f2fe; color: #075985; }
  .va-toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .va-pill, .va-dd > summary { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border: 1px solid var(--line); border-radius: 8px; background: #fff;
    font-size: 13px; color: var(--ink2); cursor: pointer; list-style: none; max-width: 100%; }
  .va-dd > summary::-webkit-details-marker { display: none; }
  .va-pill:hover, .va-dd > summary:hover { border-color: #c7cbd3; background: var(--bg); }
  .va-pill select { border: 0; background: transparent; font: inherit; color: var(--ink); padding: 0; margin: 0; cursor: pointer; max-width: 150px; text-overflow: ellipsis; }
  .va-pill.va-on, .va-dd.va-on > summary { border-color: #a5b4fc; background: var(--accbg); color: #3730a3; }
  .va-pill.va-on select { color: #3730a3; font-weight: 600; }
  .va-pill input[type=search] { border: 0; outline: 0; background: transparent; font: inherit; width: 160px; }
  .va-pill:focus-within { outline: 2px solid var(--acc); outline-offset: 2px; }
  .va-pill input[type=checkbox] { margin: 0; accent-color: var(--acc); }
  .va-dd { position: relative; }
  .va-pop { position: absolute; z-index: 20; top: 36px; left: 0; width: 280px; background: #fff; border: 1px solid var(--line); border-radius: 10px; padding: 12px; box-shadow: 0 8px 24px rgba(16,24,40,.12); display: grid; gap: 10px; }
  .va-pop label { display: grid; gap: 3px; font-size: 12px; color: var(--ink3); }
  .va-pop input, .va-pop select { font: inherit; height: 30px; padding: 0 8px; border: 1px solid var(--line); border-radius: 6px; color: var(--ink); background: #fff; }
  .va-chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 10px 0 0; min-height: 0; }
  .va-chip { display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 8px 0 10px; border-radius: 999px; background: var(--accbg); color: #3730a3; font-size: 12px; font-weight: 500; }
  .va-chip:hover { background: #e0e7ff; }
  .va-chip i { font-style: normal; font-size: 14px; line-height: 1; opacity: .7; }
  .va-reset { font-size: 12px; margin-left: 4px; }
  .va-btn { display: inline-flex; align-items: center; height: 30px; padding: 0 12px; border: 1px solid var(--ink); background: var(--ink); color: #fff; border-radius: 8px; cursor: pointer; font: inherit; font-size: 13px; }
  .va-app .va-main a.va-kpi:hover { text-decoration: none; }
  .va-resultbar { display: flex; justify-content: space-between; align-items: center; margin: 14px 0 8px; color: var(--ink3); font-size: 13px; }
  .va-pager { display: flex; gap: 14px; align-items: center; font-size: 13px; }
  .va-pager .va-off { color: #c0c4cc; }
  .va-note { border: 1px solid #fde68a; background: #fffbeb; color: #78350f; padding: 10px 14px; border-radius: 10px; margin: 0 0 16px; }
  .va-info { border: 1px solid var(--line); background: var(--bg); color: var(--ink2); padding: 10px 14px; border-radius: 10px; margin: 0 0 16px; }
  .va-empty { border: 1px dashed #d1d5db; border-radius: 10px; padding: 32px 16px; text-align: center; color: var(--ink3); }
  .va-empty b { display: block; color: var(--ink); font-weight: 600; margin-bottom: 2px; }
  .va-empty a { margin-top: 8px; display: inline-block; }
  .va-bar { display: grid; grid-template-columns: 190px 1fr 90px; gap: 12px; align-items: center; margin: 4px 0; font-size: 13px; }
  .va-bar i { display: block; height: 8px; background: #6366f1; border-radius: 4px; }
  .va-bar span:last-child { text-align: right; color: var(--ink3); }
  .va-chart { border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; }
  .va-legend { font-size: 12px; color: var(--ink3); margin-top: 4px; }
  .va-legend .va-line { display: inline-block; width: 22px; border-top: 2px solid #0f172a; vertical-align: middle; margin: 0 6px 0 0; }
  .va-legend .va-line.va-dash { border-top: 2px dashed #94a3b8; margin-left: 14px; }
  @media (max-width: 1100px) { .va-cols { grid-template-columns: 1fr; } .va-main { padding: 20px 20px 70px; } }
  `;

  // ---------- kleine Helfer ----------
  const A = (href, text, attrs = '') => `<a href="${esc(href)}" ${attrs}>${text}</a>`;
  const qs = (obj) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(obj)) if (v !== '' && v !== null && v !== undefined && v !== false) p.set(k, v === true ? '1' : v);
    return p.toString();
  };
  const fmtDateTime = (s) => `${fmtDate(s.slice(0, 10))} ${s.slice(11)}`;
  const chamberLabel = (c) => ({ house: 'House', senate: 'Senate', joint: 'Gemeinsam' })[c] || c;
  const roleLabel = (r) => CT.ROLE_LABEL[r] || r;
  const ownerLabel = (o) => ({ Self: 'Selbst', Spouse: 'Ehepartner', Joint: 'Gemeinsam', Dependent: 'Kind' })[o] || o || '–';
  const isCurrent = (m) => m.to === null || m.to > CT.TODAY;
  const memberOf = (t) => CT.memberById[t.senateID];

  function partyHtml(m) {
    return `<span class="va-party" style="color:${CT.partyColor(m.party)}">${esc(m.party)}-${esc(m.district)}</span>`;
  }
  function memberLink(m) { return A(CT.link.member(m.bioguide), esc(m.name)); }
  function committeeLink(code) {
    const c = CT.committeeByCode[code];
    return A(CT.link.committee(code), esc(c ? c.name : code));
  }
  function typeHtml(t) {
    const label = esc(CT.typeLabel(t.type));
    if (t.type === 'Purchase') return `<span class="va-buy">▲ ${label}</span>`;
    if (t.type.startsWith('Sale')) return `<span class="va-sell">▼ ${label}</span>`;
    return `<span class="va-tag">${label}</span>`;
  }
  const pctClass = (x) => x === null ? '' : (x >= 0 ? 'va-pos' : 'va-neg');
  function noChart(t) {
    return !t.symbol || !CT.prices[t.symbol] || /option|bond/i.test(t.assetType);
  }
  const retCache = new Map();
  function retToday(t) {
    if (noChart(t)) return null;
    if (!retCache.has(t.id)) { const r = CT.returnsFor(t); retCache.set(t.id, r ? r[r.length - 1] : null); }
    return retCache.get(t.id);
  }
  function retHtml(t) {
    const r = retToday(t);
    if (!r) return '<span class="va-muted">–</span>';
    return `<span class="${pctClass(r.stock)}">${fmtPct(r.stock)}</span> <span class="va-muted va-small">SPY ${fmtPct(r.spy)}</span>`;
  }
  function sectionTitle(h, text) { return `<${h}>${text}</${h}>`; }
  function emptyBox(text, hint = '', action = '') {
    return `<div class="va-empty" role="status"><b>${esc(text)}</b>${esc(hint)}${action ? `<br>${action}` : ''}</div>`;
  }
  const head = (title, sub, { crumb = '', lead = '' } = {}) => `${crumb ? `<div class="va-crumb">${crumb}</div>` : ''}<header class="va-head"><h1>${lead}${title}</h1>${sub ? `<p class="va-sub">${sub}</p>` : ''}</header>`;
  const stats = (list) => `<div class="va-stats">${list.map(([k, v]) => `<div class="va-stat"><span>${esc(k)}</span><b>${v}</b></div>`).join('')}</div>`;
  const initials = (m) => `<span class="va-avatar" style="background:${CT.partyColor(m.party)}" aria-hidden="true">${esc(m.firstName[0] + m.lastName[0])}</span>`;

  // ---------- Sortierbare Kopfzeile ----------
  function sortTh(label, key, base, params, cur, cls = '') {
    const active = cur.sort === key;
    const dir = active && cur.dir === 'asc' ? 'desc' : 'asc';
    const href = `${base}?${qs({ ...params, sort: key, dir, page: '' })}`;
    const aria = active ? (cur.dir === 'asc' ? 'ascending' : 'descending') : 'none';
    return `<th scope="col" class="${cls}" aria-sort="${aria}">${A(href, esc(label) + (active ? (cur.dir === 'asc' ? ' ▲' : ' ▼') : ''), 'class="va-plain"')}</th>`;
  }

  // ---------- Trades-Tabelle (überall wiederverwendet) ----------
  const COLS = {
    disc: ['Meldedatum', (t) => `${fmtDate(t.disclosureDate)}${CT.isNew(t) ? '<span class="va-new">neu</span>' : ''}`, 'va-nowrap'],
    tx: ['Handelsdatum', (t) => fmtDate(t.transactionDate), 'va-nowrap'],
    lag: ['Verzug (Tage)', (t) => CT.reportingLag(t), 'va-num'],
    member: ['Abgeordnete(r)', (t) => { const m = memberOf(t); return `${memberLink(m)} ${partyHtml(m)}`; }, 'va-nowrap'],
    sym: ['Ticker', (t) => t.symbol && CT.securityBySymbol[t.symbol] ? A(CT.link.security(t.symbol), esc(t.symbol)) : '<span class="va-muted">–</span>', 'va-nowrap'],
    asset: ['Wertpapier', (t) => `${A(CT.link.trade(t.id), esc(t.assetDescription))}${t.assetType !== 'Stock' ? ` <span class="va-tag">${esc(t.assetType)}</span>` : ''}`, ''],
    type: ['Typ', typeHtml, ''],
    amount: ['Betrag', (t) => esc(t.amount).replace(' - ', '–'), 'va-nowrap'],
    owner: ['Eigentümer', (t) => esc(ownerLabel(t.owner)), 'va-nowrap'],
    ret: ['Rendite seit Handel', retHtml, 'va-nowrap'],
  };
  const SORT_KEYS = {
    disc: (t) => t.disclosureDate, tx: (t) => t.transactionDate, lag: (t) => CT.reportingLag(t),
    member: (t) => memberOf(t).lastName, sym: (t) => t.symbol, type: (t) => t.type,
    amount: (t) => CT.amountRange(t.amount).mid, ret: (t) => { const r = retToday(t); return r ? r.diff : -Infinity; },
  };

  // opts: cols (Schlüssel), extra {key: [Label, fn(t), cls]}, sort {base, params, cur}
  function tradesTable(list, opts = {}) {
    const cols = opts.cols || Object.keys(COLS);
    const defs = { ...COLS, ...(opts.extra || {}) };
    if (!list.length) return emptyBox(opts.empty || 'Keine Trades', opts.hint || 'Für diese Auswahl gibt es keine Trades.', opts.action || '');
    const head = cols.map((k) => {
      const [label, , cls] = defs[k];
      return opts.sort && SORT_KEYS[k] ? sortTh(label, k, opts.sort.base, opts.sort.params, opts.sort.cur, cls) : `<th scope="col" class="${cls}">${esc(label)}</th>`;
    }).join('');
    const rows = list.map((t) => `<tr data-href="${esc(CT.link.trade(t.id))}">${cols.map((k) => `<td class="${defs[k][2]}">${defs[k][1](t)}</td>`).join('')}</tr>`).join('');
    return `<div class="va-tablewrap"><table class="va-table"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  // ---------- Layout ----------
  const NAV = [['start', 'Start', CT.link.start()], ['trades', 'Trades', CT.link.trades()], ['members', 'Abgeordnete', CT.link.members()],
    ['committees', 'Ausschüsse', CT.link.committees()], ['meldungen', 'Meldungen', CT.link.meldungen()]];
  const NAV_OF = { start: 'start', trades: 'trades', trade: 'trades', security: 'trades', members: 'members', member: 'members',
    committees: 'committees', committee: 'committees', meldungen: 'meldungen' };

  function shell(route, content) {
    const cur = NAV_OF[route.page];
    const open = CT.reports.filter((r) => r.status === 'offen').length;
    const items = NAV.map(([key, label, href]) =>
      `<a href="${href}" ${key === cur ? 'aria-current="page"' : ''}>${label}${key === 'meldungen' && open ? `<span class="va-badge-n" aria-label="${open} offene Meldungen">${open}</span>` : ''}</a>`).join('');
    return `<div class="va-app">
      <nav class="va-side" aria-label="Hauptnavigation">
        <div class="va-brand"><span class="va-logo" aria-hidden="true">C</span><span>Congresstracker<small>119. Kongress</small></span></div>
        <form class="va-search" role="search" data-search><label for="va-q">Suche nach Name oder Ticker</label>
          <input id="va-q" type="search" name="q" placeholder="Suchen …" aria-label="Suche nach Name oder Ticker"></form>
        ${items}
        <p class="va-side-foot">Letzter Besuch<br><b>${fmtDate(CT.LAST_VISIT)}</b><br>Daten bis<br><b>${fmtDate(CT.DATA_UNTIL)}</b></p>
      </nav>
      <main class="va-main" id="va-main">${content}</main></div>`;
  }

  // ---------- Seiten ----------
  const fetchTable = () => `<div class="va-tablewrap"><table class="va-table"><thead><tr><th scope="col">Quelle</th><th scope="col">Letzter Abruf</th><th scope="col">Nächster Abruf</th><th scope="col">Status</th></tr></thead><tbody>${
    CT.fetchStatus.map((s) => `<tr><th scope="row" style="font-weight:500">${esc(s.source)}</th><td class="va-nowrap">${fmtDateTime(s.last)}</td><td class="va-nowrap">${fmtDateTime(s.next)}</td><td>${s.ok ? '<span class="va-pos">● OK</span>' : '<span class="va-neg">▲ Fehler</span>'}</td></tr>`).join('')}</tbody></table></div>`;

  function pageStart() {
    const newTrades = CT.trades.filter(CT.isNew);
    const newFilings = CT.filings.filter((f) => f.disclosureDate > CT.LAST_VISIT);
    const open = CT.reports.filter((r) => r.status === 'offen');
    const members = new Set(newTrades.map((t) => t.senateID)).size;
    return `${head('Start', `Neu seit deinem letzten Besuch am ${fmtDate(CT.LAST_VISIT)} · Daten bis ${fmtDate(CT.DATA_UNTIL)}`)}
      <div class="va-kpis">
        <a class="va-kpi" href="${CT.link.trades('new=1')}"><span>Neue Trades</span><b>${newTrades.length}</b><em>von ${members} Abgeordneten · alle ansehen →</em></a>
        <div class="va-kpi"><span>Neue PTR-Meldungen</span><b>${newFilings.length}</b><em class="va-muted">seit ${fmtDate(CT.LAST_VISIT)}</em></div>
        <a class="va-kpi" href="${CT.link.meldungen()}"><span>Offene Meldungen</span><b>${open.length}</b><em>zu den Meldungen →</em></a>
      </div>
      <h2>Neue Trades<span class="va-count">${newTrades.length}</span></h2>
      ${tradesTable(newTrades, { cols: ['disc', 'tx', 'lag', 'member', 'sym', 'asset', 'type', 'amount', 'owner'], empty: 'Nichts Neues', hint: 'Seit dem letzten Besuch wurden keine Trades gemeldet.' })}
      <h2>Abruf-Status</h2>${fetchTable()}`;
  }

  function parseFilter(p) {
    return {
      by: p.get('by') || 'disc', from: p.get('from') || '', to: p.get('to') || '', chamber: p.get('chamber') || '', party: p.get('party') || '',
      type: p.get('type') || '', min: Number(p.get('min')) || 0, sector: p.get('sector') || '', committee: p.get('committee') || '',
      q: (p.get('q') || '').trim(), new: p.get('new') === '1', sort: p.get('sort') || 'disc', dir: p.get('dir') === 'asc' ? 'asc' : 'desc',
      page: Math.max(1, Number(p.get('page')) || 1),
    };
  }
  function matches(t, f) {
    const date = f.by === 'tx' ? t.transactionDate : t.disclosureDate;
    if (f.from && date < f.from) return false;
    if (f.to && date > f.to) return false;
    const m = memberOf(t);
    if (f.chamber && m.chamber !== f.chamber) return false;
    if (f.party && m.party !== f.party) return false;
    if (f.type && t.type !== f.type) return false;
    if (f.min && CT.amountRange(t.amount).low < f.min) return false;
    if (f.sector && (CT.securityBySymbol[t.symbol] || {}).sector !== f.sector) return false;
    if (f.committee && !CT.membershipsAt(t.senateID, t.transactionDate).some((x) => x.code === f.committee)) return false;
    if (f.q) {
      const q = f.q.toLowerCase();
      if (!(m.name.toLowerCase().includes(q) || t.symbol.toLowerCase().includes(q) || t.assetDescription.toLowerCase().includes(q))) return false;
    }
    if (f.new && !CT.isNew(t)) return false;
    return true;
  }
  const opt = (value, label, cur) => `<option value="${esc(value)}"${String(cur) === String(value) ? ' selected' : ''}>${esc(label)}</option>`;
  const baseOf = (f) => ({ by: f.by === 'tx' ? 'tx' : '', from: f.from, to: f.to, chamber: f.chamber, party: f.party, type: f.type, min: f.min || '', sector: f.sector,
    committee: f.committee, q: f.q, new: f.new, sort: f.sort === 'disc' ? '' : f.sort, dir: f.sort === 'disc' && f.dir === 'desc' ? '' : f.dir });

  // Kompakte Filterleiste: Pills mit Auswahl, Zeitraum als Popover, aktive Filter als Chips
  function filterForm(f) {
    const sectors = [...new Set(CT.securities.map((s) => s.sector).filter(Boolean))].sort();
    const mins = [1001, 15001, 50001, 100001, 250001, 500001, 1000001];
    const pill = (label, name, on, inner) => `<label class="va-pill${on ? ' va-on' : ''}"><span>${label}</span><select name="${name}">${inner}</select></label>`;
    const comm = ['house', 'senate', 'joint'].map((ch) => `<optgroup label="${chamberLabel(ch)}">${CT.committees.filter((c) => c.chamber === ch)
      .map((c) => opt(c.code, `${c.parent ? '– ' : ''}${c.name}`, f.committee)).join('')}</optgroup>`).join('');
    const byLabel = f.by === 'tx' ? 'Handelsdatum' : 'Meldedatum';
    const range = (f.from || f.to) ? `${byLabel}: ${f.from ? fmtDate(f.from) : '…'} – ${f.to ? fmtDate(f.to) : '…'}` : '';
    const chips = [];
    const base = baseOf(f);
    const chip = (text, drop) => chips.push(A(CT.link.trades(qs({ ...base, ...drop })), `${esc(text)} <i aria-hidden="true">×</i>`, `class="va-chip" aria-label="Filter entfernen: ${esc(text)}"`));
    if (range) chip(range, { from: '', to: '' });
    if (f.chamber) chip(`Kammer: ${chamberLabel(f.chamber)}`, { chamber: '' });
    if (f.party) chip(`Partei: ${f.party}`, { party: '' });
    if (f.type) chip(`Typ: ${CT.typeLabel(f.type)}`, { type: '' });
    if (f.min) chip(`Betrag ab ${CT.fmtUsd(f.min)}`, { min: '' });
    if (f.sector) chip(`Sektor: ${f.sector}`, { sector: '' });
    if (f.committee) chip(`Ausschuss: ${(CT.committeeByCode[f.committee] || { name: f.committee }).name}`, { committee: '' });
    if (f.q) chip(`Suche: ${f.q}`, { q: '' });
    if (f.new) chip('Nur neue', { new: '' });
    return `<form class="va-filter" data-filter aria-label="Trades filtern">
      <input type="hidden" name="sort" value="${esc(f.sort)}"><input type="hidden" name="dir" value="${f.dir}">
      <div class="va-toolbar" role="group" aria-label="Filter">
        <label class="va-pill${f.q ? ' va-on' : ''}"><span>Suche</span><input type="search" name="q" value="${esc(f.q)}" placeholder="Name oder Ticker"></label>
        <details class="va-dd${range ? ' va-on' : ''}"><summary>Zeitraum</summary><div class="va-pop">
          <label>Bezogen auf<select name="by">${opt('disc', 'Meldedatum', f.by)}${opt('tx', 'Handelsdatum', f.by)}</select></label>
          <label>Von<input type="date" name="from" value="${esc(f.from)}"></label>
          <label>Bis<input type="date" name="to" value="${esc(f.to)}"></label>
          <button class="va-btn" type="submit">Anwenden</button></div></details>
        ${pill('Kammer', 'chamber', f.chamber, opt('', 'Alle', f.chamber) + opt('house', 'House', f.chamber) + opt('senate', 'Senate', f.chamber))}
        ${pill('Partei', 'party', f.party, opt('', 'Alle', f.party) + opt('D', 'D', f.party) + opt('R', 'R', f.party) + opt('I', 'I', f.party))}
        ${pill('Typ', 'type', f.type, opt('', 'Alle', f.type) + opt('Purchase', 'Kauf', f.type) + opt('Sale', 'Verkauf', f.type) + opt('Sale (Partial)', 'Teilverkauf', f.type))}
        ${pill('Betrag ab', 'min', f.min, opt('', 'Beliebig', f.min || '') + mins.map((n) => opt(n, CT.fmtUsd(n), f.min)).join(''))}
        ${pill('Sektor', 'sector', f.sector, opt('', 'Alle', f.sector) + sectors.map((s) => opt(s, s, f.sector)).join(''))}
        ${pill('Ausschuss am Handelsdatum', 'committee', f.committee, opt('', 'Alle', f.committee) + comm)}
        <label class="va-pill${f.new ? ' va-on' : ''}"><input type="checkbox" name="new" value="1"${f.new ? ' checked' : ''}><span>Nur neue</span></label>
        <button type="submit" hidden>Filtern</button>
      </div>
      ${chips.length ? `<div class="va-chips" aria-label="Aktive Filter">${chips.join('')}<a class="va-reset" href="${CT.link.trades()}">Alle zurücksetzen</a></div>` : ''}
    </form>`;
  }

  function pageTrades(route) {
    const f = parseFilter(route.params);
    const list = CT.trades.filter((t) => matches(t, f));
    const key = SORT_KEYS[f.sort] || SORT_KEYS.disc;
    const sgn = f.dir === 'asc' ? 1 : -1;
    list.sort((a, b) => { const x = key(a), y = key(b); return sgn * (typeof x === 'string' ? x.localeCompare(y) : x - y); });
    const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    const page = Math.min(f.page, pages);
    const slice = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    const base = baseOf(f);
    const pager = pages > 1 ? `<nav class="va-pager" aria-label="Seiten">
      ${page > 1 ? A(CT.link.trades(qs({ ...base, page: page - 1 })), '‹ Zurück') : '<span class="va-off">‹ Zurück</span>'}
      <span>Seite ${page} von ${pages}</span>
      ${page < pages ? A(CT.link.trades(qs({ ...base, page: page + 1 })), 'Weiter ›') : '<span class="va-off">Weiter ›</span>'}</nav>` : '';
    const nNew = list.filter(CT.isNew).length;
    return `${head('Trades', 'Alle gemeldeten Wertpapiergeschäfte der Abgeordneten im 119. Kongress')}
      ${filterForm(f)}
      <div class="va-resultbar"><span><b style="color:var(--ink)">${list.length}</b> von ${CT.trades.length} Trades${nNew ? ` · ${nNew} neu` : ''}</span>${pager}</div>
      ${tradesTable(slice, { sort: { base: '#/trades', params: { ...base, sort: '', dir: '' }, cur: f }, empty: 'Keine Treffer', hint: 'Zu diesen Filtern gibt es keine Trades.',
        action: A(CT.link.trades(), 'Alle Filter zurücksetzen') })}
      <div class="va-resultbar">${pager}</div>`;
  }

  function dl(rows) {
    return `<div class="va-tablewrap"><table class="va-table va-kv"><tbody>${rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${v}</td></tr>`).join('')}</tbody></table></div>`;
  }

  function membershipRows(list, withMember) {
    return list.map((x) => {
      const c = CT.committeeByCode[x.code];
      return `<tr class="${x.source === 'korrektur' ? 'va-corr' : ''}">
        <td>${withMember ? memberLink(CT.memberById[x.bioguide]) : committeeLink(x.code)}${withMember ? '' : ` <span class="va-muted va-small">${esc(x.code)}</span>`}</td>
        ${withMember ? '' : `<td>${c.level === 'main' ? 'Hauptausschuss' : 'Unterausschuss'}</td>`}
        <td>${esc(roleLabel(x.role))}</td><td class="va-nowrap">${fmtDate(x.from)}</td><td class="va-nowrap">${x.to ? fmtDate(x.to) : '<span class="va-muted">aktuell</span>'}</td>
        <td>${x.source === 'korrektur' ? '<span class="va-tag va-korr">Korrektur</span>' : '<span class="va-tag">Quelle</span>'}${x.note ? `<div class="va-small va-muted">${esc(x.note)}</div>` : ''}</td></tr>`;
    }).join('');
  }
  function membershipTable(list, withMember) {
    const cols = (withMember ? ['Abgeordnete(r)'] : ['Ausschuss', 'Art']).concat(['Rolle', 'Von', 'Bis', 'Herkunft']);
    return `<div class="va-tablewrap"><table class="va-table"><thead><tr>${cols.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${membershipRows(list, withMember)}</tbody></table></div>`;
  }

  function chartBlock(symbol, opts) {
    return `<div class="va-chart">${CT.priceChartSVG({ symbol, width: 760, height: 240, ...opts })}
      <div class="va-legend"><span class="va-line"></span>${esc(symbol)}<span class="va-line va-dash"></span>SPY (beide auf den Start des Ausschnitts normiert)</div></div>`;
  }

  function pageTrade(route) {
    const t = CT.tradeById[route.id];
    if (!t) return notFound('Trade nicht gefunden.');
    const m = memberOf(t);
    const sec = CT.securityBySymbol[t.symbol];
    const filing = CT.filingOf(t);
    const others = filing ? filing.tradeIds.filter((id) => id !== t.id).map((id) => CT.tradeById[id]) : [];
    const fields = [
      ['symbol', t.symbol ? A(CT.link.security(t.symbol), esc(t.symbol)) : '<span class="va-muted">(leer)</span>'],
      ['assetDescription', esc(t.assetDescription)], ['assetType', esc(t.assetType)], ['type', `${typeHtml(t)} <span class="va-muted">${esc(t.type)}</span>`],
      ['amount', esc(t.amount)], ['owner', esc(t.owner || '(leer)')],
      ['transactionDate', fmtDate(t.transactionDate)], ['disclosureDate', `${fmtDate(t.disclosureDate)}${CT.isNew(t) ? '<span class="va-new">neu</span>' : ''}`],
      ['Verzug', `${CT.reportingLag(t)} Tage`],
      ['firstName / lastName', `${esc(t.firstName)} ${esc(t.lastName)}`], ['office', esc(t.office)], ['district', esc(t.district)],
      ['senateID (bioguide)', `${A(CT.link.member(m.bioguide), esc(t.senateID))} ${partyHtml(m)}`],
      ['capitalGainsOver200USD', esc(t.capitalGainsOver200USD)], ['comment', esc(t.comment) || '<span class="va-muted">(leer)</span>'],
      ['link', A(t.link, `Meldung öffnen (${m.chamber === 'house' ? 'PDF' : 'Senate-Seite'}) ↗`, 'target="_blank" rel="noopener noreferrer"')],
      ['Trade-ID', `<code>${esc(t.id)}</code>`],
    ];
    let right;
    const r0 = retToday(t);
    if (noChart(t)) {
      const why = !t.symbol ? 'Der Trade hat kein Symbol.' : /bond/i.test(t.assetType) ? 'Anleihen haben keine Kurse.' : /option/i.test(t.assetType) ? 'Optionen werden nicht über den Kurs der Aktie bewertet.' : 'Für dieses Symbol liegen keine Kurse vor.';
      right = `<h2>Kurs und Rendite</h2>${emptyBox('Kein Kurschart, keine Rendite', `${why}${sec ? '' : ' Die Klassifikation ist unbekannt.'}`)}`;
    } else {
      const ret = CT.returnsFor(t) || [];
      const rows = ret.map((r) => `<tr><th scope="row" style="font-weight:500">${r.h === 'heute' ? 'heute' : r.h + ' Tage'}</th>${r.stock === null
        ? '<td colspan="3" class="va-muted">noch offen</td>'
        : `<td class="va-num ${pctClass(r.stock)}">${fmtPct(r.stock)}</td><td class="va-num">${fmtPct(r.spy)}</td><td class="va-num ${pctClass(r.diff)}"><b>${fmtPct(r.diff)}</b></td>`}</tr>`).join('');
      right = `<h2>Kurs, 60 Tage vor bis 200 Tage nach Handel</h2>
        ${chartBlock(t.symbol, { from: CT.addDays(t.transactionDate, -60), to: CT.addDays(t.transactionDate, 200),
          markers: [{ date: t.transactionDate, label: 'Handel', color: '#166534' }, { date: t.disclosureDate, label: 'Meldung', color: '#9a3412' }] })}
        <h2>Rendite seit Handelsdatum</h2>
        <div class="va-tablewrap"><table class="va-table"><thead><tr><th scope="col">Frist</th><th scope="col" class="va-num">Aktie ${esc(t.symbol)}</th><th scope="col" class="va-num">SPY</th><th scope="col" class="va-num">Differenz</th></tr></thead><tbody>${rows}</tbody></table></div>
        <p class="va-small va-muted">Rendite ab Schlusskurs am Handelsdatum, unabhängig von Kauf oder Verkauf; reine Anzeige, keine Bewertung.</p>`;
    }
    const ms = CT.membershipsAt(t.senateID, t.transactionDate);
    return `${head(`${esc(t.assetDescription)} ${typeHtml(t)}`, `${memberLink(m)} ${partyHtml(m)} · ${chamberLabel(m.chamber)}`, { crumb: `${A(CT.link.trades(), 'Trades')} › Trade` })}
      ${stats([['Handelsdatum', fmtDate(t.transactionDate)], ['Meldedatum', fmtDate(t.disclosureDate)], ['Verzug', `${CT.reportingLag(t)} <small>Tage</small>`], ['Betrag', esc(t.amount)],
        ['Rendite seit Handel', r0 ? `<span class="${pctClass(r0.stock)}">${fmtPct(r0.stock)}</span> <small>SPY ${fmtPct(r0.spy)}</small>` : '<span class="va-muted">–</span>']])}
      <div class="va-cols" style="margin-top:24px"><div><h2>FMP-Felder</h2>${dl(fields)}</div><div>${right}</div></div>
      <h2>Mitgliedschaften von ${esc(m.name)} am Handelsdatum (${fmtDate(t.transactionDate)})</h2>
      ${ms.length ? `<div class="va-tablewrap"><table class="va-table"><thead><tr><th scope="col">Ausschuss</th><th scope="col">Art</th><th scope="col">Rolle</th><th scope="col">Seit</th></tr></thead><tbody>${ms.map((x) => `<tr><td>${committeeLink(x.code)}</td><td>${CT.committeeByCode[x.code].level === 'main' ? 'Hauptausschuss' : 'Unterausschuss'}</td><td>${esc(roleLabel(x.role))}</td><td>${fmtDate(x.from)}</td></tr>`).join('')}</tbody></table></div>` : emptyBox('Keine Mitgliedschaft', 'Am Handelsdatum war die Person in keinem Ausschuss.')}
      <h2>Weitere Trades derselben Meldung<span class="va-count">${others.length}</span></h2>
      ${others.length ? tradesTable(others, { cols: ['tx', 'sym', 'asset', 'type', 'amount', 'owner', 'ret'] }) : emptyBox('Nur dieser Trade', 'Die Meldung enthält keine weiteren Trades.')}`;
  }

  function pageMembers(route) {
    const p = route.params;
    const cur = { sort: p.get('sort') || 'name', dir: p.get('dir') === 'desc' ? 'desc' : 'asc' };
    const lastFiling = (m) => CT.filings.filter((f) => f.bioguide === m.bioguide).map((f) => f.disclosureDate).sort().pop() || '';
    const info = CT.members.map((m) => ({ m, n: CT.tradesOf(m.bioguide).length, nNew: CT.tradesOf(m.bioguide).filter(CT.isNew).length, last: lastFiling(m) }));
    const keys = { name: (x) => x.m.lastName, chamber: (x) => x.m.chamber, party: (x) => x.m.party, district: (x) => x.m.district, n: (x) => x.n, last: (x) => x.last };
    const k = keys[cur.sort] || keys.name; const sgn = cur.dir === 'asc' ? 1 : -1;
    info.sort((a, b) => { const x = k(a), y = k(b); return sgn * (typeof x === 'string' ? x.localeCompare(y) : x - y); });
    const th = (label, key, cls) => sortTh(label, key, '#/members', {}, cur, cls);
    const rows = info.map(({ m, n, nNew, last }) => `<tr><td>${memberLink(m)}</td><td>${chamberLabel(m.chamber)}</td>
      <td><span class="va-party" style="color:${CT.partyColor(m.party)}">${esc(m.party)}</span></td><td>${esc(m.district)}</td><td class="va-num">${n}${nNew ? `<span class="va-new">${nNew} neu</span>` : ''}</td><td class="va-nowrap">${fmtDate(last)}</td></tr>`).join('');
    return `${head('Abgeordnete', `${CT.members.length} Abgeordnete mit PTR-Meldungen im 119. Kongress`)}
      <div class="va-tablewrap"><table class="va-table"><thead><tr>${th('Name', 'name')}${th('Kammer', 'chamber')}${th('Partei', 'party')}${th('Bezirk', 'district')}${th('Trades', 'n', 'va-num')}${th('Letzte Meldung', 'last')}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function pageMember(route) {
    const m = CT.memberById[route.id];
    if (!m) return notFound('Abgeordnete(r) nicht gefunden.');
    const sortKey = (x) => { const c = CT.committeeByCode[x.code]; return (c.parent || c.code) + (c.parent ? '1' : '0') + x.from; };
    const ms = CT.membershipsOf(m.bioguide).slice().sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
    const trades = CT.tradesOf(m.bioguide);
    const bySector = {};
    for (const t of trades) { const s = (CT.securityBySymbol[t.symbol] || {}).sector || 'Ohne Klassifikation'; bySector[s] = (bySector[s] || 0) + 1; }
    const entries = Object.entries(bySector).sort((a, b) => b[1] - a[1]);
    const bars = entries.map(([s, n]) => `<div class="va-bar"><span>${esc(s)}</span><i style="width:${(n / entries[0][1] * 100).toFixed(1)}%"></i><span>${n} · ${Math.round(n / trades.length * 100)} %</span></div>`).join('');
    const last = CT.filings.filter((f) => f.bioguide === m.bioguide).map((f) => f.disclosureDate).sort().pop();
    const nCur = new Set(ms.filter(isCurrent).map((x) => x.code)).size;
    return `${head(`${esc(m.name)} ${partyHtml(m)}`, `${chamberLabel(m.chamber)} · ${esc(m.state)} · im Amt seit ${fmtDate(m.termStart)} · ${esc(m.bioguide)}`, { crumb: `${A(CT.link.members(), 'Abgeordnete')} › Profil`, lead: initials(m) })}
      ${stats([['Trades', trades.length], ['Davon neu', trades.filter(CT.isNew).length], ['Letzte Meldung', fmtDate(last)], ['Aktuelle Ausschüsse', nCur], ['Größter Sektor', entries.length ? esc(entries[0][0]) : '–']])}
      <h2>Mitgliedschaften mit Verlauf<span class="va-count">${ms.length}</span></h2>
      ${ms.length ? membershipTable(ms, false) : emptyBox('Keine Mitgliedschaften', 'Für diese Person sind keine Ausschüsse erfasst.')}
      <p class="va-small va-muted">Gelb hinterlegte Zeilen sind von Hand korrigiert (Herkunft „Korrektur“), alle anderen stammen aus der Quelle.</p>
      <h2>Trades nach Sektor</h2>${trades.length ? bars : emptyBox('Keine Trades')}
      <h2>Trades<span class="va-count">${trades.length}</span></h2>${tradesTable(trades, { cols: ['disc', 'tx', 'lag', 'sym', 'asset', 'type', 'amount', 'owner', 'ret'] })}`;
  }

  function pageCommittees() {
    const memCount = (code) => new Set(CT.membersOfCommittee(code).filter(isCurrent).map((x) => x.bioguide)).size;
    const block = (ch) => {
      const mains = CT.committees.filter((c) => c.chamber === ch && !c.parent);
      if (!mains.length) return '';
      const rows = mains.flatMap((c) => [c, ...CT.subcommitteesOf(c.code)]).map((c) => `<tr><td${c.parent ? ' style="padding-left:32px"' : ' style="font-weight:500"'}>${c.parent ? '<span class="va-muted">↳</span> ' : ''}${committeeLink(c.code)}</td>
        <td><code class="va-muted">${esc(c.code)}</code></td><td>${c.parent ? 'Unterausschuss' : 'Hauptausschuss'}</td><td>${esc(c.type)}</td><td class="va-num">${memCount(c.code)}</td></tr>`).join('');
      return `<h2>${chamberLabel(ch)}<span class="va-count">${mains.length} Hauptausschüsse</span></h2><div class="va-tablewrap"><table class="va-table"><thead><tr><th scope="col">Ausschuss</th><th scope="col">Code</th><th scope="col">Art</th><th scope="col">Typ</th><th scope="col" class="va-num">Aktuelle Mitglieder</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    };
    return `${head('Ausschüsse', '119. Kongress, gruppiert nach Kammer, mit Unterausschüssen')}${['house', 'senate', 'joint'].map(block).join('')}`;
  }

  function pageCommittee(route) {
    const c = CT.committeeByCode[route.id];
    if (!c) return notFound('Ausschuss nicht gefunden.');
    const subs = CT.subcommitteesOf(c.code);
    const ms = CT.membersOfCommittee(c.code).slice().sort((a, b) => (isCurrent(b) - isCurrent(a)) || CT.memberById[a.bioguide].lastName.localeCompare(CT.memberById[b.bioguide].lastName) || a.from.localeCompare(b.from));
    const seen = new Map();
    for (const x of ms) for (const t of CT.tradesOf(x.bioguide)) {
      if (t.transactionDate >= x.from && (x.to === null || t.transactionDate < x.to) && !seen.has(t.id)) seen.set(t.id, { t, role: x.role });
    }
    const trades = [...seen.values()].sort((a, b) => b.t.disclosureDate.localeCompare(a.t.disclosureDate));
    const roleOf = new Map(trades.map((x) => [x.t.id, x.role]));
    const cur = ms.filter(isCurrent).length;
    return `${head(esc(c.name), `<code>${esc(c.code)}</code> · ${chamberLabel(c.chamber)} · ${c.parent ? 'Unterausschuss' : 'Hauptausschuss'} · ${esc(c.type)}`,
      { crumb: `${A(CT.link.committees(), 'Ausschüsse')}${c.parent ? ` › ${committeeLink(c.parent)}` : ''} › ${esc(c.name)}` })}
      ${stats([['Aktuelle Mitglieder', cur], ['Ehemalige', ms.length - cur], ['Unterausschüsse', subs.length], ['Trades während Mitgliedschaft', trades.length]])}
      ${c.parent ? `<h2>Übergeordneter Ausschuss</h2><p style="margin:0">${committeeLink(c.parent)}</p>` : ''}
      ${subs.length ? `<h2>Unterausschüsse<span class="va-count">${subs.length}</span></h2><ul style="margin:0;padding-left:18px">${subs.map((s) => `<li>${committeeLink(s.code)}</li>`).join('')}</ul>` : ''}
      <h2>Mitglieder<span class="va-count">${cur} aktuell, ${ms.length - cur} ehemalig</span></h2>
      ${ms.length ? membershipTable(ms, true) : emptyBox('Keine Mitglieder', 'Für diesen Ausschuss sind keine Mitglieder erfasst.')}
      <h2>Trades der Mitglieder während der Mitgliedschaft<span class="va-count">${trades.length}</span></h2>
      ${tradesTable(trades.map((x) => x.t), { cols: ['disc', 'tx', 'member', 'role', 'sym', 'asset', 'type', 'amount', 'ret'],
        extra: { role: ['Rolle', (t) => esc(roleLabel(roleOf.get(t.id))), ''] }, empty: 'Keine Trades', hint: 'Kein Handelsdatum fällt in einen Mitgliedschaftszeitraum.' })}`;
  }

  function pageSecurity(route) {
    const s = CT.securityBySymbol[route.id];
    if (!s) return notFound(`Wertpapier „${route.id}“ nicht gefunden.`);
    const trades = CT.tradesOfSymbol(s.symbol);
    const changes = s.classificationChanges.length
      ? `<ul style="margin:0;padding-left:18px">${s.classificationChanges.map((c) => `<li>${fmtDate(c.date)}: ${esc(c.field)} „${esc(c.from)}“ → „${esc(c.to)}“</li>`).join('')}</ul>` : '<span class="va-muted">keine</span>';
    const markers = trades.filter((t) => !/option|bond/i.test(t.assetType)).map((t) => ({ date: t.transactionDate, label: t.type === 'Purchase' ? 'K' : 'V', color: t.type === 'Purchase' ? '#166534' : '#9a3412' }));
    return `${head(`${esc(s.symbol)} <span class="va-muted" style="font-weight:400">${esc(s.name)}</span>`, `${esc(s.sector || 'Ohne Sektor')}${s.industry ? ` · ${esc(s.industry)}` : ''} · ${esc(s.assetType)}`, { crumb: `${A(CT.link.trades(), 'Trades')} › Wertpapier` })}
      ${stats([['Trades', trades.length], ['Abgeordnete', new Set(trades.map((t) => t.senateID)).size], ['Käufe / Verkäufe', `${trades.filter((t) => t.type === 'Purchase').length} / ${trades.filter((t) => t.type.startsWith('Sale')).length}`], ['SIC', s.sicCode ? esc(s.sicCode) : '–']])}
      <div class="va-cols" style="margin-top:24px"><div><h2>Klassifikation</h2>${dl([
        ['Sektor', esc(s.sector || '–')], ['Industry', esc(s.industry || '–')],
        ['SIC-Code', s.sicCode ? `${esc(s.sicCode)} – ${esc(s.sicDescription)}` : '–'], ['Asset-Typ', esc(s.assetType)], ['Klassifikationsänderungen', changes]])}</div>
      <div><h2>Kurs seit 2025</h2>${chartBlock(s.symbol, { from: '2025-01-01', to: CT.DATA_UNTIL, markers, withSpy: s.symbol !== 'SPY' })}
        <p class="va-small va-muted">Marker: K = Kauf, V = Verkauf/Teilverkauf (Handelsdatum).</p></div></div>
      <h2>Trades aller Abgeordneten<span class="va-count">${trades.length}</span></h2>
      ${tradesTable(trades, { cols: ['disc', 'tx', 'lag', 'member', 'asset', 'type', 'amount', 'owner', 'ret'], empty: 'Keine Trades', hint: 'Für dieses Wertpapier wurden keine Trades gemeldet.' })}`;
  }

  function pageMeldungen(route) {
    const p = route.params;
    const status = p.get('status') || 'offen', sev = p.get('severity') || '', area = p.get('area') || '';
    const areas = [...new Set(CT.reports.map((r) => r.area))].sort();
    const list = CT.reports.filter((r) => (status === 'alle' || r.status === status) && (!sev || r.severity === sev) && (!area || r.area === area));
    const nOpen = CT.reports.filter((r) => r.status === 'offen').length;
    const sevLabel = { fehler: '✗ Fehler', warnung: '▲ Warnung', info: 'ℹ Info' };
    const rows = list.map((r) => `<tr><td class="va-nowrap">${fmtDate(r.date)}</td><td><span class="va-tag va-sev-${r.severity}">${sevLabel[r.severity]}</span></td><td>${esc(r.area)}</td>
      <td><b style="font-weight:600">${esc(r.title)}</b><div class="va-muted">${esc(r.text)}</div></td><td>${r.status === 'offen' ? '<b>offen</b>' : '<span class="va-muted">erledigt</span>'}</td></tr>`).join('');
    const pill = (label, name, cur, inner) => `<label class="va-pill${(name === 'status' ? cur !== 'offen' : cur) ? ' va-on' : ''}"><span>${label}</span><select name="${name}">${inner}</select></label>`;
    return `${head('Meldungen', `${nOpen} offen · Probleme bei Abruf, Zuordnung und Daten`)}
      <p class="va-info">Eine E-Mail kommt nur, wenn keine Daten mehr ankommen. Alle anderen Probleme erscheinen nur hier.</p>
      <form class="va-filter" data-filter aria-label="Meldungen filtern"><div class="va-toolbar" role="group" aria-label="Filter">
        ${pill('Status', 'status', status, opt('offen', 'Offen', status) + opt('erledigt', 'Erledigt', status) + opt('alle', 'Alle', status))}
        ${pill('Schwere', 'severity', sev, opt('', 'Alle', sev) + opt('fehler', 'Fehler', sev) + opt('warnung', 'Warnung', sev) + opt('info', 'Info', sev))}
        ${pill('Bereich', 'area', area, opt('', 'Alle', area) + areas.map((a) => opt(a, a, area)).join(''))}
        <button type="submit" hidden>Filtern</button></div></form>
      <div class="va-resultbar"><span><b style="color:var(--ink)">${list.length}</b> Meldungen</span></div>
      ${list.length ? `<div class="va-tablewrap"><table class="va-table"><thead><tr><th scope="col">Datum</th><th scope="col">Schwere</th><th scope="col">Bereich</th><th scope="col">Meldung</th><th scope="col">Status</th></tr></thead><tbody>${rows}</tbody></table></div>` : emptyBox('Keine Meldungen', 'Zu diesen Filtern gibt es keine Meldungen.', A(CT.link.meldungen(), 'Auf „offen“ zurücksetzen'))}
      <h2>Abruf-Status</h2>${fetchTable()}`;
  }

  function notFound(text) { return `${head('Nicht gefunden', '')}${emptyBox(text, '', A(CT.link.start(), 'Zur Startseite'))}`; }

  const PAGES = { start: pageStart, trades: pageTrades, trade: pageTrade, members: pageMembers, member: pageMember, committees: pageCommittees,
    committee: pageCommittee, security: pageSecurity, meldungen: pageMeldungen };

  // ---------- Render ----------
  function render(root, route) {
    if (!document.querySelector('style[data-variant="A"]')) {
      const st = document.createElement('style'); st.dataset.variant = 'A'; st.textContent = CSS; document.head.appendChild(st);
    }
    const page = PAGES[route.page] || (() => notFound(`Unbekannte Seite „${route.page}“.`));
    root.innerHTML = shell(route, page(route));

    // Filterformulare: Auswahl wirkt sofort, Freitext per Enter/Button; Ergebnis steht im Hash
    const form = root.querySelector('form[data-filter]');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const obj = Object.fromEntries(new FormData(form));
        const target = route.page === 'trades' ? CT.link.trades(qs(obj)) : `${CT.link.meldungen()}?${qs(obj)}`;
        if (location.hash === target) render(root, CT.parseRoute()); else location.hash = target;
      });
      form.addEventListener('change', (e) => { if (e.target.type !== 'search' && !e.target.closest('.va-pop')) form.requestSubmit(); });
    }
    root.querySelector('form[data-search]').addEventListener('submit', (e) => {
      e.preventDefault();
      const q = new FormData(e.target).get('q');
      location.hash = CT.link.trades(qs({ q }));
    });
    // Zeile → Trade-Detail
    root.querySelectorAll('tr[data-href]').forEach((tr) => tr.addEventListener('click', (e) => {
      if (!e.target.closest('a, button, input, select')) location.hash = tr.dataset.href;
    }));
  }

  window.VARIANTS.A = { name: 'Seitenleiste und Tabellen', render };
})();
