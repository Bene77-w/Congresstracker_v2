// PROTOTYP, Wegwerf-Code. Variante D „Mischung“ (#6, Seiten des Dashboards).
// Posteingang aus B (Neu, Alle Meldungen, Meldungen: Liste + Lesebereich), dazu ganze Seiten:
// Trades-Tabelle und Profil aus C, Trade-Detail, Abgeordnete, Ausschüsse und Wertpapier im Aufbau von A.
// Gestaltung: größere Schrift, warme Neutraltöne, blauer Akzent aus C. Keine Abhängigkeit zu A, B oder C.
// Routen: #/start (Neu), #/filings (Alle Meldungen), #/meldungen, #/trades?…, #/trade/<id>, #/members,
// #/member/<id>[?r=trades|mitgliedschaften], #/committees, #/committee/<code>, #/security/<symbol>.
// Mit ?f=neu|alle|meldungen öffnen trade/member/committee/security im Lesebereich des Posteingangs (wie in B).
(function () {
  'use strict';
  const CT = window.CT;
  const esc = CT.esc, fd = CT.fmtDate;
  window.VARIANTS = window.VARIANTS || {};

  // ---------- Zustand ----------
  const S = { folder: 'neu', sel: null, stack: [], read: new Set(), F: {}, filterOpen: false, scroll: 0, pendingFocus: false };
  const E = {}; // DOM-Referenzen der aktuellen Ansicht
  const FKEYS = ['chamber', 'party', 'type', 'min', 'sector', 'committee', 'q'];
  const INBOX = ['neu', 'alle', 'meldungen']; // Ordner mit Liste und Lesebereich
  const UI = { openFacet: null, groupOpen: new Map(), pendingFocus: null, back: null, globalsBound: false, root: null, lastKey: null };
  const CTYPE = { standing: 'Ständiger Ausschuss', select: 'Sonderausschuss', joint: 'Gemeinsamer Ausschuss' };
  const ROLE_RANK = { chair: 0, vice_chair: 1, ranking_member: 2, ex_officio: 3, member: 4 };
  const AMOUNT_CLASSES = ['bis $15k', '$15k – 100k', '$100k – 500k', 'über $500k'];
  const FILING_INDEX = new Map(CT.filings.map((f, i) => [f.link, i]));
  const CHAMBER = { house: 'House', senate: 'Senate', joint: 'Joint' };
  const PARTY = { D: 'Demokraten', R: 'Republikaner', I: 'Unabhängig' };
  const SEV = { fehler: ['Fehler', 'vd-sev-err', '✖'], warnung: ['Warnung', 'vd-sev-warn', '◆'], info: ['Info', 'vd-sev-info', '●'] };
  const SECTORS = [...new Set(CT.securities.map((s) => s.sector).filter(Boolean))].sort();
  const MIN_OPTIONS = [[15000, '15k'], [50000, '50k'], [100000, '100k'], [250000, '250k'], [500000, '500k'], [1000000, '1 Mio.']];

  // ---------- kleine Helfer ----------
  const isUnread = (f) => f.disclosureDate > CT.LAST_VISIT && !S.read.has(f.link);
  const unreadCount = () => CT.filings.filter(isUnread).length;
  const openReports = () => CT.reports.filter((r) => r.status === 'offen');
  const tradesOfFiling = (f) => f.tradeIds.map((id) => CT.tradeById[id]);
  const isBuy = (t) => t.type === 'Purchase';
  const hasMarket = (t) => !!t.symbol && t.assetType === 'Stock' && !!CT.prices[t.symbol];
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const shortMoney = (n) => n >= 1e6 ? (Math.round(n / 1e5) / 10).toFixed(n >= 1e7 ? 0 : 1).replace('.0', '') + ' Mio.' : Math.round(n / 1000) + 'k';
  const amountShort = (a) => { const r = CT.amountRange(a); return `$${shortMoney(r.low)}–${shortMoney(r.high)}`; };
  const sumRange = (trades) => trades.reduce((a, t) => { const r = CT.amountRange(t.amount); return { low: a.low + r.low, high: a.high + r.high }; }, { low: 0, high: 0 });
  const codeShort = (c) => c.replace(/^\d+:/, '');
  const pctClass = (x) => x === null || x === undefined ? '' : x >= 0 ? 'vd-pos' : 'vd-neg';

  const partyTag = (m) => `<span class="vd-party" style="--pc:${CT.partyColor(m.party)}"><b>${m.party}</b>-${esc(m.district)}</span>`;
  const typeTag = (t) => `<span class="vd-type ${isBuy(t) ? 'vd-buy' : 'vd-sell'}"><span aria-hidden="true">${isBuy(t) ? '▲' : '▼'}</span> ${esc(CT.typeLabel(t.type))}</span>`;
  const tickLabel = (t) => t.symbol || (t.assetDescription.length > 14 ? t.assetDescription.slice(0, 13) + '…' : t.assetDescription);
  const tickChip = (t) => `<span class="vd-tk ${isBuy(t) ? 'vd-buy' : 'vd-sell'}"><span aria-hidden="true">${isBuy(t) ? '▲' : '▼'}</span><span class="vd-sr">${isBuy(t) ? 'Kauf' : 'Verkauf'} </span>${esc(tickLabel(t))}</span>`;
  const extLink = (url, label) => `<a class="vd-ext" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label} <span aria-hidden="true">↗</span></a>`;
  const lnk = (kind, id, label) => `<a class="vd-link" href="${hrefFor(kind, id)}" data-open="${kind}:${esc(id)}">${label}</a>`;
  const roleLabel = (r) => CT.ROLE_LABEL[r] || r;
  const levelLabel = (c) => c.level === 'main' ? 'Hauptausschuss' : 'Unterausschuss';
  const wdateGroup = (d) => d === CT.TODAY ? `Heute · ${CT.fmtDate(d)}` : d === CT.addDays(CT.TODAY, -1) ? `Gestern · ${CT.fmtDate(d)}` : CT.fmtDate(d);

  // ---------- Routen des Posteingangs ----------
  // Im Lesebereich geöffnete Einträge tragen ?f=<Ordner>; ohne f sind trade/member/committee/security ganze Seiten.
  function filterParams(p) { FKEYS.forEach((k) => { if (S.F[k]) p.set(k, S.F[k]); }); }
  function hrefFor(kind, id, folder = S.folder) {
    const p = new URLSearchParams(); let path;
    switch (kind) {
      case 'filing': path = folder === 'neu' ? 'start' : 'filings'; p.set('filing', id); break;
      case 'trade': path = 'trade/' + id; p.set('f', folder); break;
      case 'member': path = 'member/' + id; p.set('f', folder); break;
      case 'committee': path = 'committee/' + encodeURIComponent(id); p.set('f', folder); break;
      case 'security': path = 'security/' + encodeURIComponent(id); p.set('f', folder); break;
      default: path = 'meldungen'; p.set('r', id);
    }
    filterParams(p);
    const q = p.toString();
    return '#/' + path + (q ? '?' + q : '');
  }
  function currentHash() {
    if (S.sel) return hrefFor(S.sel.kind, S.sel.id);
    const p = new URLSearchParams(); filterParams(p); const q = p.toString();
    return '#/' + { neu: 'start', alle: 'filings', meldungen: 'meldungen' }[S.folder] + (q ? '?' + q : '');
  }
  const syncHash = () => history.replaceState(null, '', currentHash());
  function folderOfRoute(route) {
    switch (route.page) {
      case 'start': return 'neu';
      case 'filings': return 'alle';
      case 'meldungen': return 'meldungen';
      case 'trade': case 'member': case 'committee': case 'security': { const f = route.params.get('f'); return INBOX.includes(f) ? f : null; }
      default: return null;
    }
  }

  // ---------- Listen-Daten ----------
  function tradeMatches(t) {
    const F = S.F; const m = CT.memberById[t.senateID];
    if (F.chamber && t.chamber !== F.chamber) return false;
    if (F.party && m.party !== F.party) return false;
    if (F.type === 'buy' && t.type !== 'Purchase') return false;
    if (F.type === 'sell' && !t.type.startsWith('Sale')) return false;
    if (F.min && CT.amountRange(t.amount).low < +F.min) return false;
    if (F.sector) { const s = CT.securityBySymbol[t.symbol]; if (!s || s.sector !== F.sector) return false; }
    if (F.committee && !CT.membershipsAt(t.senateID, t.transactionDate).some((x) => x.code === F.committee)) return false;
    if (F.q && !`${m.name} ${t.symbol} ${t.assetDescription}`.toLowerCase().includes(F.q.toLowerCase())) return false;
    return true;
  }
  function filteredFilings(folder) {
    return CT.filings.map((f, i) => ({ f, i, trades: tradesOfFiling(f).filter(tradeMatches) }))
      .filter((x) => x.trades.length && (folder !== 'neu' || x.f.disclosureDate > CT.LAST_VISIT));
  }
  const committeeOrder = () => {
    const out = [];
    for (const ch of ['house', 'senate', 'joint']) for (const c of CT.committees.filter((x) => x.chamber === ch && !x.parent)) out.push(c, ...CT.subcommitteesOf(c.code));
    return out;
  };
  const sortedReports = () => CT.reports.slice().sort((a, b) => (a.status === 'offen' ? 0 : 1) - (b.status === 'offen' ? 0 : 1) || b.date.localeCompare(a.date));
  function firstOf(folder) {
    if (folder === 'neu' || folder === 'alle') { const r = filteredFilings(folder)[0]; return r ? { kind: 'filing', id: r.i } : null; }
    return { kind: 'report', id: sortedReports()[0].id };
  }
  function selKey() {
    const s = S.sel; if (!s) return null;
    if (s.kind === 'trade') {
      const t = CT.tradeById[s.id]; const f = t && CT.filingOf(t);
      return f && (S.folder === 'neu' || S.folder === 'alle') ? 'filing:' + FILING_INDEX.get(f.link) : null;
    }
    return s.kind + ':' + s.id;
  }
  function markReadSel() {
    const s = S.sel; if (!s) return;
    if (s.kind === 'filing' && CT.filings[s.id]) S.read.add(CT.filings[s.id].link);
    if (s.kind === 'trade' && CT.tradeById[s.id]) S.read.add(CT.tradeById[s.id].link);
  }

  function applyRoute(route) {
    const { page, id, params } = route;
    if (page === 'start' || page === 'filings' || FKEYS.some((k) => params.has(k))) {
      S.F = {}; FKEYS.forEach((k) => { if (params.get(k)) S.F[k] = params.get(k); });
    }
    const prev = S.folder, folder = folderOfRoute(route); let sel = null, explicit = false;
    switch (page) {
      case 'trade': case 'member': case 'committee': case 'security': sel = { kind: page, id }; explicit = page === 'trade'; break;
      case 'meldungen': if (params.has('r')) sel = { kind: 'report', id: params.get('r') }; break;
      default: if (params.has('filing')) { sel = { kind: 'filing', id: +params.get('filing') }; explicit = true; }
    }
    S.folder = folder;
    S.sel = sel || firstOf(folder);
    S.stack = S.sel ? [S.sel] : [];
    if (folder !== prev) S.scroll = 0;
    if (explicit) markReadSel();
  }

  // ---------- Zeichnen: Gerüst ----------
  function ensureStyle() {
    if (document.querySelector('style[data-variant="D"]')) return;
    const st = document.createElement('style'); st.dataset.variant = 'D'; st.textContent = CSS;
    document.head.appendChild(st);
  }
  function buildInboxShell(app) {
    app.insertAdjacentHTML('beforeend', `<section class="vd-list" aria-labelledby="vd-list-h">
        <header class="vd-list-head"></header>
        <div class="vd-filterbar"></div>
        <div class="vd-chips"></div>
        <div class="vd-items"></div>
      </section>
      <main class="vd-pane" aria-label="Lesebereich"></main>`);
    E.head = app.querySelector('.vd-list-head'); E.fb = app.querySelector('.vd-filterbar');
    E.chips = app.querySelector('.vd-chips'); E.items = app.querySelector('.vd-items'); E.pane = app.querySelector('.vd-pane');
    E.items.addEventListener('scroll', () => { S.scroll = E.items.scrollTop; }, { passive: true });
    E.items.addEventListener('click', (e) => { if (e.target.closest('a.vd-card')) S.pendingFocus = true; });
    E.items.addEventListener('keydown', onListKey);
    app.addEventListener('click', onClick);
    app.addEventListener('change', (e) => { const k = e.target.dataset.f; if (k) setFilter(k, e.target.value); });
    app.addEventListener('input', (e) => { if (e.target.dataset.f === 'q') setFilter('q', e.target.value.trim()); });
  }
  function drawAll() {
    drawNav(S.folder); drawFilterbar(); drawList(); drawPane();
    E.items.scrollTop = S.scroll;
    const cur = E.items.querySelector('a.vd-sel');
    if (cur) reveal(cur);
    if (S.pendingFocus && cur) cur.focus({ preventScroll: true });
    S.pendingFocus = false;
  }
  function reveal(el) {
    const top = el.offsetTop - 34, bottom = el.offsetTop + el.offsetHeight + 8;
    if (top < E.items.scrollTop) E.items.scrollTop = Math.max(0, top);
    else if (bottom > E.items.scrollTop + E.items.clientHeight) E.items.scrollTop = bottom - E.items.clientHeight;
    S.scroll = E.items.scrollTop;
  }

  // ---------- Zeichnen: Ordner ----------
  // Gespeicherte Filter öffnen die Trade-Tabelle mit Facetten im Query (neu=0: nicht nur neue Trades)
  const SAVED = [
    ['Armed Services', 'ausschuss=119:HSAS|119:SSAS&neu=0'],
    ['Käufe ab 100k', 'typ=Kauf&betrag=$100k – 500k|über $500k&neu=0'],
    ['Verkäufe im Senat', 'kammer=senate&typ=Verkauf|Teilverkauf&neu=0'],
  ].map(([label, q]) => ({ label, q: new URLSearchParams(q) }));
  const savedActive = (sv) => { const r = CT.parseRoute(); return r.page === 'trades' && [...sv.q].every(([k, v]) => r.params.get(k) === v); };
  function drawNav(active = S.folder) {
    const item = (id, href, label, badge, extra = '') => `<li><a class="vd-folder" href="${href}" ${active === id ? 'aria-current="page"' : ''}>
      <span>${label}</span>${badge ? `<span class="vd-badge ${extra}"><span class="vd-sr">${badge} ${extra ? 'offen' : 'ungelesen'}: </span>${badge}</span>` : ''}</a></li>`;
    const un = unreadCount(), open = openReports().length;
    if (active === 'trades' && SAVED.some(savedActive)) active = null;
    E.nav.innerHTML = `<div class="vd-brand">Congresstracker<small>Daten bis ${fd(CT.DATA_UNTIL)}</small></div>
      <h2 class="vd-nav-h">Ordner</h2>
      <ul class="vd-folders">
        ${item('neu', '#/start', 'Neu', un)}
        ${item('alle', '#/filings', 'Alle Meldungen', 0)}
        ${item('trades', '#/trades', 'Trades', 0)}
        ${item('abgeordnete', '#/members', 'Abgeordnete', 0)}
        ${item('ausschuesse', '#/committees', 'Ausschüsse', 0)}
        ${item('meldungen', '#/meldungen', 'Meldungen', open, 'vd-badge-warn')}
      </ul>
      <h2 class="vd-nav-h">Gespeicherte Filter</h2>
      <ul class="vd-folders vd-saved">${SAVED.map((sv) => `<li><a class="vd-folder" href="#/trades?${esc(sv.q.toString())}" ${savedActive(sv) ? 'aria-current="page"' : ''}><span>${sv.label}</span></a></li>`).join('')}</ul>
      <p class="vd-nav-note">Beispiele, Speichern ist im Prototyp nicht möglich.</p>`;
  }

  // ---------- Zeichnen: Filterkopf ----------
  function filterChipLabel(k, v) {
    switch (k) {
      case 'chamber': return 'Kammer: ' + CHAMBER[v];
      case 'party': return 'Partei: ' + PARTY[v];
      case 'type': return 'Typ: ' + (v === 'buy' ? 'Kauf' : 'Verkauf');
      case 'min': return 'Betrag ab ' + shortMoney(+v);
      case 'sector': return 'Sektor: ' + v;
      case 'committee': return 'Ausschuss am Handelsdatum: ' + (CT.committeeByCode[v] ? CT.committeeByCode[v].name : v);
      default: return 'Text: „' + v + '“';
    }
  }
  function drawFilterbar() {
    const show = S.folder === 'neu' || S.folder === 'alle';
    E.fb.hidden = !show; E.chips.hidden = !show;
    if (!show) { E.fb.innerHTML = ''; return; }
    const F = S.F; const n = FKEYS.filter((k) => k !== 'q' && F[k]).length;
    const select = (k, label, opts) => `<label class="vd-fld"><span>${label}</span><select data-f="${k}"><option value="">alle</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(F[k]) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
    const comms = [];
    for (const c of committeeOrder()) comms.push([c.code, `${c.parent ? '– ' : ''}${c.name} (${CHAMBER[c.chamber]})`]);
    E.fb.innerHTML = `<div class="vd-fb-row">
        <label class="vd-sr" for="vd-q">Freitext: Name, Symbol oder Papier</label>
        <input id="vd-q" class="vd-input" type="search" data-f="q" placeholder="Suche: Name, Symbol, Papier" value="${esc(F.q || '')}" autocomplete="off">
        <button type="button" class="vd-btn" data-act="toggle-filter" aria-expanded="${S.filterOpen}" aria-controls="vd-fp">Filter${n ? ` (${n})` : ''} <span aria-hidden="true">${S.filterOpen ? '▴' : '▾'}</span></button>
      </div>
      <div id="vd-fp" class="vd-fp" ${S.filterOpen ? '' : 'hidden'}>
        ${select('chamber', 'Kammer', [['house', 'House'], ['senate', 'Senate']])}
        ${select('party', 'Partei', Object.entries(PARTY))}
        ${select('type', 'Typ', [['buy', 'Kauf'], ['sell', 'Verkauf (auch Teilverkauf)']])}
        ${select('min', 'Betrag ab', MIN_OPTIONS)}
        ${select('sector', 'Sektor', SECTORS.map((s) => [s, s]))}
        ${select('committee', 'Ausschuss am Handelsdatum', comms)}
        <button type="button" class="vd-btn vd-fp-reset" data-act="reset-filters">Zurücksetzen</button>
      </div>`;
  }
  function setFilter(k, v) {
    if (v) S.F[k] = v; else delete S.F[k];
    syncHash(); drawList();
    const t = E.fb.querySelector('[data-act="toggle-filter"]');
    const n = FKEYS.filter((x) => x !== 'q' && S.F[x]).length;
    if (t) t.firstChild.textContent = 'Filter' + (n ? ` (${n})` : '') + ' ';
  }

  // ---------- Zeichnen: Liste ----------
  function buildList() {
    const f = S.folder; const key = selKey();
    const card = (k, href, inner, cls = '') => `<li><a class="vd-card ${cls} ${key === k ? 'vd-sel' : ''}" href="${href}" data-key="${k}" ${key === k ? 'aria-current="true"' : ''}>${inner}</a></li>`;
    if (f === 'neu' || f === 'alle') {
      const rows = filteredFilings(f);
      const total = f === 'neu' ? CT.filings.filter((x) => x.disclosureDate > CT.LAST_VISIT).length : CT.filings.length;
      let html = '', last = null;
      for (const { f: fl, i, trades } of rows) {
        if (fl.disclosureDate !== last) { html += `<li class="vd-group"><h3>${wdateGroup(fl.disclosureDate)}</h3></li>`; last = fl.disclosureDate; }
        const m = CT.memberById[fl.bioguide]; const un = isUnread(fl); const r = sumRange(trades);
        html += card('filing:' + i, hrefFor('filing', i), `
          <span class="vd-dot ${un ? 'vd-dot-on' : ''}" aria-hidden="true"></span>${un ? '<span class="vd-sr">Ungelesen. </span>' : ''}
          <span class="vd-c-top"><span class="vd-name">${esc(m.name)}</span>${partyTag(m)}<span class="vd-chamber">${CHAMBER[m.chamber]}</span></span>
          <span class="vd-c-mid">${plural(trades.length, 'Trade', 'Trades')}${trades.length < fl.tradeIds.length ? ` (von ${fl.tradeIds.length})` : ''} · $${shortMoney(r.low)}–${shortMoney(r.high)}</span>
          <span class="vd-ticks">${trades.slice(0, 5).map(tickChip).join('')}${trades.length > 5 ? `<span class="vd-more">+${trades.length - 5}</span>` : ''}</span>`, un ? 'vd-unread' : '');
      }
      if (!rows.length) {
        const filtered = FKEYS.some((k) => S.F[k]);
        html = `<li class="vd-empty"><span class="vd-empty-ic" aria-hidden="true">${filtered ? '⌕' : '✓'}</span><p><b>${f === 'neu' && !filtered ? 'Alles gesichtet' : 'Nichts gefunden'}</b><br>${f === 'neu' && !filtered ? `Keine neuen Meldungen seit dem letzten Besuch (${CT.fmtDate(CT.LAST_VISIT)}).` : 'Keine Meldung passt zu den Filtern.'}</p>
          ${filtered ? '<button type="button" class="vd-btn" data-act="reset-filters">Filter zurücksetzen</button>' : '<a class="vd-link" href="#/filings">Alle Meldungen ansehen</a>'}</li>`;
      }
      return { count: rows.length, total, html };
    }
    const reps = sortedReports(); let html = '', lastOpen = null;
    for (const r of reps) {
      if (r.status !== lastOpen) { html += `<li class="vd-group"><h3>${r.status === 'offen' ? 'Offen' : 'Erledigt'}</h3></li>`; lastOpen = r.status; }
      const sv = SEV[r.severity];
      html += card('report:' + r.id, hrefFor('report', r.id),
        `<span class="vd-c-top"><span class="vd-sev ${sv[1]}"><span aria-hidden="true">${sv[2]}</span> ${sv[0]}</span><span class="vd-name">${esc(r.title)}</span></span>
         <span class="vd-c-mid">${esc(r.area)} · ${CT.fmtDate(r.date)}</span>`, r.status === 'offen' ? 'vd-unread' : '');
    }
    return { count: reps.length, total: reps.length, html };
  }
  function drawList() {
    const L = buildList(); const f = S.folder;
    const titles = {
      neu: ['Neu', `seit dem letzten Besuch am ${CT.fmtDate(CT.LAST_VISIT)}: ${L.count} von ${L.total} Meldungen`],
      alle: ['Alle Meldungen', `${L.count} von ${L.total} Meldungen`],
      meldungen: ['Meldungen', `${openReports().length} offen, ${L.count} insgesamt`],
    }[f];
    const un = unreadCount();
    E.head.innerHTML = `<h2 id="vd-list-h">${titles[0]}</h2><div class="vd-hrow"><p class="vd-muted">${titles[1]}</p>
      ${f === 'neu' || f === 'alle' ? `<button type="button" class="vd-text-btn" data-act="markall" ${un ? '' : 'disabled'}>Alle als gelesen markieren</button>` : ''}</div>`;
    E.chips.innerHTML = FKEYS.filter((k) => S.F[k]).map((k) =>
      `<span class="vd-chip">${esc(filterChipLabel(k, S.F[k]))}<button type="button" data-act="chip-x" data-k="${k}" aria-label="Filter entfernen: ${esc(filterChipLabel(k, S.F[k]))}">×</button></span>`).join('');
    E.items.innerHTML = `<ul class="vd-ul">${L.html}</ul><p class="vd-kbd-hint">↑ ↓ wechseln die Auswahl</p>`;
    // Roving tabindex: nur ein Eintrag ist Tab-Ziel
    const cards = [...E.items.querySelectorAll('a.vd-card')];
    const cur = cards.find((c) => c.classList.contains('vd-sel')) || cards[0];
    cards.forEach((c) => { c.tabIndex = c === cur ? 0 : -1; });
  }

  // ---------- Ereignisse ----------
  function onListKey(e) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const cards = [...E.items.querySelectorAll('a.vd-card')]; if (!cards.length) return;
    let i = cards.indexOf(document.activeElement); if (i < 0) i = cards.findIndex((c) => c.classList.contains('vd-sel'));
    const n = e.key === 'ArrowDown' ? Math.min(i + 1, cards.length - 1) : e.key === 'ArrowUp' ? Math.max(i - 1, 0) : e.key === 'Home' ? 0 : cards.length - 1;
    e.preventDefault(); S.pendingFocus = true;
    const href = cards[n].getAttribute('href');
    if (location.hash === href) { S.pendingFocus = false; return; }
    location.hash = href;
  }
  function onClick(e) {
    const a = e.target.closest('[data-open]');
    if (a && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault(); const [k, ...r] = a.dataset.open.split(':'); openInPane(k, r.join(':')); return;
    }
    const b = e.target.closest('[data-act]'); if (!b) return;
    switch (b.dataset.act) {
      case 'markall': CT.filings.forEach((f) => { if (f.disclosureDate > CT.LAST_VISIT) S.read.add(f.link); }); drawNav(); drawList(); break;
      case 'toggle-filter': {
        S.filterOpen = !S.filterOpen; b.setAttribute('aria-expanded', S.filterOpen);
        E.fb.querySelector('.vd-fp').hidden = !S.filterOpen; b.lastElementChild.textContent = S.filterOpen ? '▴' : '▾'; break;
      }
      case 'reset-filters': S.F = {}; syncHash(); drawFilterbar(); drawList(); break;
      case 'chip-x': delete S.F[b.dataset.k]; syncHash(); drawFilterbar(); drawList(); break;
      case 'back': S.stack.pop(); setSel(S.stack[S.stack.length - 1]); break;
      case 'crumb': S.stack.length = +b.dataset.i + 1; setSel(S.stack[S.stack.length - 1]); break;
    }
  }
  function openInPane(kind, id) {
    const entry = { kind, id: kind === 'filing' ? +id : id };
    S.stack.push(entry); setSel(entry);
  }
  function setSel(entry) {
    S.sel = entry; markReadSel(); syncHash();
    drawNav(); drawList(); drawPane();
    const cur = E.items.querySelector('a.vd-sel'); if (cur) reveal(cur);
  }

  // ---------- Lesebereich ----------
  function labelOf(s) {
    switch (s.kind) {
      case 'filing': { const f = CT.filings[s.id]; return f ? `Meldung ${CT.memberById[f.bioguide].lastName}, ${CT.fmtDate(f.disclosureDate)}` : 'Meldung'; }
      case 'trade': { const t = CT.tradeById[s.id]; return t ? `${CT.typeLabel(t.type)} ${tickLabel(t)}` : 'Trade'; }
      case 'member': return CT.memberById[s.id] ? CT.memberById[s.id].name : s.id;
      case 'committee': return CT.committeeByCode[s.id] ? CT.committeeByCode[s.id].name : s.id;
      case 'security': return s.id;
      default: { const r = CT.reports.find((x) => x.id === s.id); return r ? r.title : 'Meldung'; }
    }
  }
  function crumbs() {
    if (S.stack.length < 2) return '';
    return `<nav class="vd-crumbs" aria-label="Verlauf im Lesebereich"><button type="button" class="vd-btn" data-act="back">← Zurück</button>
      <ol>${S.stack.map((s, i) => `<li>${i === S.stack.length - 1 ? `<span aria-current="location">${esc(labelOf(s))}</span>` : `<button type="button" class="vd-crumb" data-act="crumb" data-i="${i}">${esc(labelOf(s))}</button>`}</li>`).join('')}</ol></nav>`;
  }
  function drawPane() {
    const s = S.sel; const P = { filing: paneFiling, trade: paneTrade, member: paneMember, committee: paneCommittee, security: paneSecurity, report: paneReport };
    const body = s ? P[s.kind](s.id) : `<div class="vd-pane-empty"><span class="vd-empty-ic" aria-hidden="true">✉</span><h1>Nichts ausgewählt</h1><p class="vd-muted">Wähle in der Liste einen Eintrag aus oder lockere die Filter.</p></div>`;
    E.pane.innerHTML = crumbs() + `<article class="vd-article">${body}</article>`;
    E.pane.scrollTop = 0;
  }
  const notFound = (what, id) => `<h1>${what} nicht gefunden</h1><p class="vd-muted">Zu „${esc(id)}“ gibt es keinen Eintrag in den Beispieldaten.</p>`;
  const head = (kicker, title, sub, actions = '', lead = '') => `<header class="vd-ph ${lead ? 'vd-ph-lead' : ''}">${lead}<div><p class="vd-kicker">${kicker}</p><h1>${title}</h1><p class="vd-sub">${sub}</p>${actions ? `<p class="vd-actions">${actions}</p>` : ''}</div></header>`;
  const facts = (items) => `<dl class="vd-facts">${items.map(([l, v, h]) => `<div><dt>${l}</dt><dd>${v}</dd>${h ? `<small>${h}</small>` : ''}</div>`).join('')}</dl>`;
  const avatar = (m) => `<span class="vd-avatar" style="--pc:${CT.partyColor(m.party)}" aria-hidden="true">${esc(m.firstName[0] + m.lastName[0])}</span>`;
  const buySell = (trades) => { const b = trades.filter(isBuy).length; return `<span class="vd-buy">▲ ${b}</span> <span class="vd-sell">▼ ${trades.length - b}</span>`; };
  const section = (title, inner) => `<section class="vd-sec"><h2>${title}</h2>${inner}</section>`;
  const memberLine = (m) => `${lnk('member', m.bioguide, esc(m.name))} ${partyTag(m)} <span class="vd-chamber">${CHAMBER[m.chamber]}</span>`;

  function membershipList(list) {
    if (!list.length) return '<p class="vd-muted">Keine Ausschussmitgliedschaft zu diesem Datum.</p>';
    return `<ul class="vd-plain">${list.map((x) => { const c = CT.committeeByCode[x.code];
      return `<li>${lnk('committee', c.code, esc(c.name))} <span class="vd-muted">${codeShort(c.code)} · ${levelLabel(c)}</span> <span class="vd-role">${esc(roleLabel(x.role))}</span></li>`; }).join('')}</ul>`;
  }
  function returnsTable(t) {
    if (!hasMarket(t)) return '';
    const r = CT.returnsFor(t); if (!r) return '<p class="vd-muted">Keine Kurse für dieses Handelsdatum.</p>';
    const line = (l, x, cls = '') => `<div class="${cls}"><span>${l}</span>${x === null ? '<span class="vd-muted">noch offen</span>' : `<b class="vd-num ${pctClass(x)}">${CT.fmtPct(x)}</b>`}</div>`;
    return `<div class="vd-ret">${r.map((x) => `<div class="vd-rt ${x.stock === null ? 'vd-rt-open' : ''}"><h3>${x.h === 'heute' ? 'Heute' : x.h + ' Tage'}<small>${x.h === 'heute' ? CT.fmtDate(CT.DATA_UNTIL) : CT.fmtDate(CT.addDays(t.transactionDate, x.h))}</small></h3>
      ${x.stock === null ? '<p class="vd-muted vd-open">noch offen</p>' : `${line(esc(t.symbol), x.stock)}${line('SPY', x.spy)}${line('Differenz', x.diff, 'vd-diff')}`}</div>`).join('')}</div>
      <p class="vd-muted vd-note">Rendite ab Schlusskurs am Handelstag (oder dem nächsten Handelstag). Reine Anzeige, keine Bewertung.</p>`;
  }
  function specialNote(t) {
    if (!t.symbol) return 'Kein Symbol: Es gibt weder Kurs noch Klassifikation. Der Fall steht unter „Meldungen“.';
    if (t.assetType === 'Government Bond') return 'Anleihe: Es gibt keine EOD-Kurse, daher weder Chart noch Rendite.';
    if (t.assetType !== 'Stock') return `Option („${esc(t.assetType)}“): Der Kurs der Aktie sagt nichts über den Optionspreis. Daher weder Chart noch Rendite.`;
    return '';
  }

  function paneTrade(id) {
    const t = CT.tradeById[id]; if (!t) return notFound('Trade', id);
    const m = CT.memberById[t.senateID]; const f = CT.filingOf(t); const fi = FILING_INDEX.get(f.link);
    const sym = t.symbol ? lnk('security', t.symbol, esc(t.symbol)) : '<span class="vd-muted">ohne Symbol</span>';
    const row = (field, label, v) => `<dt>${label} <code>${field}</code></dt><dd>${v}</dd>`;
    const fields = [
      row('symbol', 'Symbol', t.symbol ? sym : '<span class="vd-muted">leer</span>'),
      row('senateID', 'Abgeordnete/r (Bioguide)', `${lnk('member', m.bioguide, esc(t.senateID))}`),
      row('firstName / lastName', 'Name', `${esc(t.firstName)} ${esc(t.lastName)}`),
      row('office', 'Büro', esc(t.office)), row('district', 'Bezirk', esc(t.district)),
      row('disclosureDate', 'Meldedatum', CT.fmtDate(t.disclosureDate)), row('transactionDate', 'Handelsdatum', CT.fmtDate(t.transactionDate)),
      row('owner', 'Eigentümer', t.owner ? esc(t.owner) : '<span class="vd-muted">leer</span>'),
      row('assetDescription', 'Beschreibung', esc(t.assetDescription)), row('assetType', 'Asset-Typ', esc(t.assetType)),
      row('type', 'Art', `${typeTag(t)} <span class="vd-muted">(${esc(t.type)})</span>`), row('amount', 'Betrag', esc(t.amount)),
      row('capitalGainsOver200USD', 'Kursgewinn über 200 $', esc(t.capitalGainsOver200USD)),
      row('comment', 'Kommentar', t.comment ? esc(t.comment) : '<span class="vd-muted">leer</span>'),
      row('link', 'Quelle', extLink(t.link, 'Originalmeldung öffnen')),
      row('id', 'Trade-ID (abgeleitet)', `<code class="vd-id">${esc(t.id)}</code>`),
    ].join('');
    let market;
    const note = specialNote(t);
    if (note) market = `<p class="vd-callout">${note}</p>`;
    else {
      const svg = chart({ symbol: t.symbol, from: CT.addDays(t.transactionDate, -60), to: CT.addDays(t.transactionDate, 200), width: 680, height: 270,
        markers: [{ date: t.transactionDate, label: 'Handel', color: '#b45309' }, { date: t.disclosureDate, label: 'Meldung', color: '#1d4ed8' }] });
      market = `${section('Kursverlauf', `<div class="vd-chart">${svg}</div>
        <p class="vd-legend"><span><i class="vd-ln"></i> ${esc(t.symbol)}</span><span><i class="vd-ln vd-ln-dash"></i> SPY</span><span style="color:#b45309">| Handel ${CT.fmtDate(t.transactionDate)}</span><span style="color:#1d4ed8">| Meldung ${CT.fmtDate(t.disclosureDate)}</span>
        <span class="vd-muted">60 Tage vor bis 200 Tage nach Handel, ab Beginn normiert</span></p>`)}
        ${section('Rendite ab Handelsdatum', returnsTable(t))}`;
    }
    return head(`Trade${CT.isNew(t) ? ' · <span class="vd-newtag">neu seit letztem Besuch</span>' : ''}`,
      `${typeTag(t)} ${esc(t.assetDescription)}`,
      `${memberLine(m)}${t.symbol ? ` · ${sym}` : ''}`,
      `<a class="vd-btn" href="${hrefFor('filing', fi)}" data-open="filing:${fi}">Zur Meldung (${plural(f.tradeIds.length, 'Trade', 'Trades')}) →</a>`, avatar(m))
      + facts([['Betrag', amountShort(t.amount), esc(t.amount)], ['Handel', CT.fmtDate(t.transactionDate)], ['Gemeldet', CT.fmtDate(t.disclosureDate)], ['Verzug', `${CT.reportingLag(t)} Tage`, 'Handel bis Meldung']])
      + market
      + section(`Ausschüsse von ${esc(m.name)} am Handelsdatum`, membershipList(CT.membershipsAt(t.senateID, t.transactionDate)))
      + `<details class="vd-sec vd-details" open><summary><h2>Alle Felder der Quelle (FMP)</h2></summary><dl class="vd-dl">${fields}</dl></details>`;
  }

  function paneFiling(i) {
    const f = CT.filings[i]; if (!f) return notFound('Meldung', i);
    const m = CT.memberById[f.bioguide]; const trades = tradesOfFiling(f);
    const lags = trades.map(CT.reportingLag);
    const rows = trades.map((t) => {
      const r = hasMarket(t) ? CT.returnsFor(t) : null; const now = r && r[r.length - 1];
      const comms = CT.membershipsAt(t.senateID, t.transactionDate).map((x) => `<span class="vd-cm" title="${esc(CT.committeeByCode[x.code].name)}">${codeShort(x.code)}${x.role !== 'member' ? ` <i>${esc(roleLabel(x.role))}</i>` : ''}</span>`).join('');
      const lag = CT.reportingLag(t);
      return `<tr data-open="trade:${esc(t.id)}"><td>${CT.fmtDate(t.transactionDate)}</td><td>${typeTag(t)}</td>
        <td><a class="vd-link" href="${hrefFor('trade', t.id)}" data-open="trade:${esc(t.id)}"><b>${esc(tickLabel(t))}</b></a><br><span class="vd-muted vd-small">${esc(t.assetDescription)}</span>${comms ? `<div class="vd-cms"><span class="vd-sr">Ausschüsse am Handelstag: </span>${comms}</div>` : ''}</td>
        <td title="${esc(t.amount)}" class="vd-nowrap">${amountShort(t.amount)}</td><td class="vd-num">${lag} Tage</td>
        <td class="vd-num">${now ? `<span class="${pctClass(now.stock)}">${CT.fmtPct(now.stock)}</span><br><span class="vd-muted vd-small">Δ SPY <span class="${pctClass(now.diff)}">${CT.fmtPct(now.diff)}</span></span>` : '<span class="vd-muted">–</span>'}</td></tr>`;
    }).join('');
    const pdf = m.chamber === 'house' ? 'PDF der Meldung (House Clerk)' : 'Meldung im Senate-Portal (eFD)';
    return head(`PTR-Meldung${isUnread(f) ? ' · <span class="vd-newtag">neu</span>' : f.disclosureDate > CT.LAST_VISIT ? ' · neu seit letztem Besuch' : ''}`,
      `Meldung von ${esc(m.name)}`,
      `${memberLine(m)} · gemeldet am ${CT.fmtDate(f.disclosureDate)}`, extLink(f.link, pdf), avatar(m))
      + facts([['Trades', trades.length, buySell(trades)], ['Volumen', `$${shortMoney(sumRange(trades).low)}–${shortMoney(sumRange(trades).high)}`, 'Summe der Betragsspannen'], ['Verzug', `${Math.min(...lags)}–${Math.max(...lags)} Tage`, 'Handel bis Meldung'], ['Gemeldet', CT.fmtDate(f.disclosureDate)]])
      + section('Trades dieser Meldung', `<div class="vd-scroll"><table class="vd-table vd-rows"><thead><tr><th scope="col">Handel</th><th scope="col">Art</th><th scope="col">Papier</th><th scope="col">Betrag</th><th scope="col" class="vd-num">Verzug</th><th scope="col" class="vd-num">Rendite seit Handel</th></tr></thead><tbody>${rows}</tbody></table></div>
        <p class="vd-muted vd-note">Chips unter dem Papier: Ausschüsse am Handelstag. Rendite bis ${CT.fmtDate(CT.DATA_UNTIL)}, nur für Aktien. Ein Klick auf eine Zeile öffnet den Trade.</p>`);
  }

  function sectorBars(trades) {
    const map = new Map();
    for (const t of trades) {
      const s = CT.securityBySymbol[t.symbol]; const k = (s && s.sector) || 'Ohne Klassifikation';
      const e = map.get(k) || { n: 0, buy: 0, sell: 0 }; e.n++; isBuy(t) ? e.buy++ : e.sell++; map.set(k, e);
    }
    const arr = [...map.entries()].sort((a, b) => b[1].n - a[1].n); const max = arr.length ? arr[0][1].n : 1;
    if (!arr.length) return '<p class="vd-muted">Noch keine Trades.</p>';
    return `<ul class="vd-bars">${arr.map(([k, e]) => `<li><span class="vd-bl">${esc(k)}</span><span class="vd-bar" aria-hidden="true"><i style="width:${Math.round(e.n / max * 100)}%"></i></span><span class="vd-bn">${e.n} <span class="vd-muted">(▲ ${e.buy} Kauf, ▼ ${e.sell} Verkauf)</span></span></li>`).join('')}</ul>`;
  }
  function membershipHistory(list, withPerson) {
    if (!list.length) return '<p class="vd-muted">Keine Mitgliedschaften.</p>';
    const sorted = list.slice().sort((a, b) => (a.to === null ? 0 : 1) - (b.to === null ? 0 : 1) || a.code.localeCompare(b.code) || a.from.localeCompare(b.from));
    return `<div class="vd-scroll"><table class="vd-table"><thead><tr><th scope="col">${withPerson ? 'Abgeordnete/r' : 'Ausschuss'}</th><th scope="col">Rolle</th><th scope="col">Von</th><th scope="col">Bis</th><th scope="col">Herkunft</th></tr></thead><tbody>
      ${sorted.map((x) => { const c = CT.committeeByCode[x.code]; const m = CT.memberById[x.bioguide];
        return `<tr class="${x.to ? 'vd-ended' : ''}"><td>${withPerson ? `${lnk('member', m.bioguide, esc(m.name))} ${partyTag(m)}` : `${lnk('committee', c.code, esc(c.name))}<br><span class="vd-muted vd-small">${codeShort(c.code)} · ${levelLabel(c)}</span>`}</td>
          <td>${esc(roleLabel(x.role))}</td><td>${CT.fmtDate(x.from)}</td><td>${x.to ? CT.fmtDate(x.to) : 'laufend'}</td>
          <td>${x.source === 'korrektur' ? `<span class="vd-src vd-src-k">Korrektur</span>` : '<span class="vd-src">Quelle</span>'}${x.note ? `<br><span class="vd-muted vd-small">${esc(x.note)}</span>` : ''}</td></tr>`; }).join('')}</tbody></table></div>`;
  }
  function paneMember(id) {
    const m = CT.memberById[id]; if (!m) return notFound('Abgeordnete/r', id);
    const trades = CT.tradesOf(id); const fils = CT.filings.map((f, i) => ({ f, i })).filter((x) => x.f.bioguide === id);
        const filRows = fils.map(({ f, i }) => `<li><a class="vd-mrow" href="${hrefFor('filing', i)}" data-open="filing:${i}"><span class="vd-md">${CT.fmtDate(f.disclosureDate)}${isUnread(f) ? ' <span class="vd-newtag">neu</span>' : ''}</span>
      <span>${plural(f.tradeIds.length, 'Trade', 'Trades')}</span><span class="vd-ticks">${tradesOfFiling(f).slice(0, 6).map(tickChip).join('')}</span></a></li>`).join('');
    return head(`${CHAMBER[m.chamber]} · ${esc(m.bioguide)}`, esc(m.name),
      `${partyTag(m)} ${PARTY[m.party]} · ${m.chamber === 'house' ? 'Bezirk' : 'Bundesstaat'} ${esc(m.district)} · im Amt seit ${CT.fmtDate(m.termStart)}`, '', avatar(m))
      + facts([['Trades', trades.length, buySell(trades)], ['Meldungen', fils.length, `${fils.filter((x) => x.f.disclosureDate > CT.LAST_VISIT).length} neu seit letztem Besuch`], ['Ausschüsse aktuell', CT.membershipsOf(id).filter((x) => x.to === null).length, `${CT.membershipsOf(id).filter((x) => x.to !== null).length} beendet`]])
      + section('Ausschussmitgliedschaften mit Verlauf', membershipHistory(CT.membershipsOf(id), false))
      + section('Meldungen', fils.length ? `<ul class="vd-plain vd-mlist">${filRows}</ul>` : '<p class="vd-muted">Keine Meldungen.</p>')
      + section('Aufteilung nach Sektor', sectorBars(trades));
  }

  function paneTradeTable(list, withPerson, limit = 40) {
    if (!list.length) return '<p class="vd-muted">Keine Trades.</p>';
    const shown = list.slice(0, limit);
    return `<div class="vd-scroll"><table class="vd-table vd-rows"><thead><tr><th scope="col">Handel</th>${withPerson ? '<th scope="col">Abgeordnete/r</th>' : ''}<th scope="col">Art</th><th scope="col">Papier</th><th scope="col">Betrag</th><th scope="col" class="vd-num">Verzug</th></tr></thead><tbody>
      ${shown.map((t) => { const m = CT.memberById[t.senateID];
        return `<tr data-open="trade:${esc(t.id)}"><td><a class="vd-link" href="${hrefFor('trade', t.id)}" data-open="trade:${esc(t.id)}">${CT.fmtDate(t.transactionDate)}</a></td>${withPerson ? `<td>${esc(m.name)} ${partyTag(m)}</td>` : ''}<td>${typeTag(t)}</td><td><b>${esc(tickLabel(t))}</b></td><td class="vd-nowrap" title="${esc(t.amount)}">${amountShort(t.amount)}</td><td class="vd-num">${CT.reportingLag(t)} Tage</td></tr>`; }).join('')}</tbody></table></div>
      ${list.length > limit ? `<p class="vd-muted vd-note">${list.length - limit} weitere Trades nicht angezeigt.</p>` : ''}`;
  }
  function paneCommittee(code) {
    const c = CT.committeeByCode[code]; if (!c) return notFound('Ausschuss', code);
    const subs = CT.subcommitteesOf(code); const mem = CT.membersOfCommittee(code);
    const seen = new Set(); const trades = [];
    for (const x of mem) for (const t of CT.tradesOf(x.bioguide)) {
      if (t.transactionDate >= x.from && (x.to === null || t.transactionDate < x.to) && !seen.has(t.id)) { seen.add(t.id); trades.push(t); }
    }
    trades.sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));
    const rel = [c.parent ? `<li>Übergeordnet: ${lnk('committee', c.parent, esc(CT.committeeByCode[c.parent].name))}</li>` : '',
      subs.length ? `<li>Unterausschüsse: ${subs.map((s) => lnk('committee', s.code, esc(s.name))).join(' · ')}</li>` : ''].join('');
    return head(`${levelLabel(c)} · ${CHAMBER[c.chamber]} · ${c.type === 'standing' ? 'ständig' : c.type === 'select' ? 'Select' : 'gemeinsam'}`, esc(c.name),
      `Code ${esc(c.code)}`)
      + facts([['Mitglieder aktuell', mem.filter((x) => x.to === null).length], ['Ehemalig', mem.filter((x) => x.to !== null).length], ['Trades in Amtszeit', trades.length, buySell(trades)], ['Unterausschüsse', subs.length]])
      + (rel.trim() ? `<ul class="vd-plain vd-rel">${rel}</ul>` : '')
      + section('Mitglieder mit Rolle und Zeitraum', membershipHistory(mem, true))
      + section(`Trades der Mitglieder während der Mitgliedschaft (${trades.length})`, paneTradeTable(trades, true));
  }

  function paneSecurity(sym) {
    const s = CT.securityBySymbol[sym]; if (!s) return notFound('Wertpapier', sym);
    const trades = CT.tradesOfSymbol(sym);
    const dl = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
    const svg = chart({ symbol: sym, from: '2025-01-01', width: 680, height: 280, withSpy: sym !== 'SPY',
      markers: trades.map((t) => ({ date: t.transactionDate, label: isBuy(t) ? '▲' : '▼', color: isBuy(t) ? '#13693a' : '#b03a1e' })) });
    return head(esc(s.assetType), `${esc(s.symbol)} · ${esc(s.name)}`, s.sector ? `${esc(s.sector)} · ${esc(s.industry)}` : 'Ohne Sektor-Klassifikation (ETF)')
      + facts([['Trades', trades.length, buySell(trades)], ['Abgeordnete', new Set(trades.map((t) => t.senateID)).size], ['Sektor', s.sector ? esc(s.sector) : '–', s.industry ? esc(s.industry) : ''], ['SIC', s.sicCode ? esc(s.sicCode) : '–']])
      + section('Klassifikation', `<dl class="vd-dl">${dl('Sektor', s.sector ? esc(s.sector) : '–')}${dl('Industry', s.industry ? esc(s.industry) : '–')}
          ${dl('SIC', s.sicCode ? `${esc(s.sicCode)} · ${esc(s.sicDescription)}` : '–')}${dl('Asset-Typ', esc(s.assetType))}
          ${dl('Änderungen', s.classificationChanges.length ? `<ul class="vd-plain">${s.classificationChanges.map((c) => `<li>${CT.fmtDate(c.date)}: ${esc(c.field)} „${esc(c.from)}“ → „${esc(c.to)}“</li>`).join('')}</ul>` : '<span class="vd-muted">keine</span>')}</dl>`)
      + section('Kursverlauf seit 2025 mit Trades', `<div class="vd-chart">${svg}</div><p class="vd-legend"><span><i class="vd-ln"></i> ${esc(sym)}</span>${sym !== 'SPY' ? '<span><i class="vd-ln vd-ln-dash"></i> SPY</span>' : ''}<span style="color:#13693a">| ▲ Kauf</span><span style="color:#b03a1e">| ▼ Verkauf</span><span class="vd-muted">Marker am Handelsdatum, ab 01.01.2025 normiert</span></p>`)
      + section(`Trades aller Abgeordneten (${trades.length})`, paneTradeTable(trades.slice().sort((a, b) => b.transactionDate.localeCompare(a.transactionDate)), true));
  }

  function paneReport(id) {
    const r = CT.reports.find((x) => x.id === id); if (!r) return notFound('Meldung', id);
    const sv = SEV[r.severity];
    return head(`Meldung · ${esc(r.area)}`, esc(r.title),
      `<span class="vd-sev ${sv[1]}"><span aria-hidden="true">${sv[2]}</span> ${sv[0]}</span> · ${CT.fmtDate(r.date)} · Status: <b>${esc(r.status)}</b>`)
      + `<p class="vd-text">${esc(r.text)}</p>`
      + `<p class="vd-callout">Eine E-Mail gibt es nur, wenn gar keine Daten mehr ankommen. Alles andere sammelt sich hier.</p>`
      + section('Abruf-Status', `<div class="vd-scroll"><table class="vd-table"><thead><tr><th scope="col">Quelle</th><th scope="col">Letzter Abruf</th><th scope="col">Nächster Abruf</th><th scope="col">Status</th></tr></thead><tbody>
        ${CT.fetchStatus.map((x) => `<tr><td>${esc(x.source)}</td><td>${esc(x.last)}</td><td>${esc(x.next)}</td><td>${x.ok ? '<span class="vd-ok">✓ OK</span>' : '<span class="vd-sev-err vd-sev">✖ Fehler</span>'}</td></tr>`).join('')}</tbody></table></div>`);
  }

  // =====================================================================
  // Ganze Seiten: Trades und Profil (aus C), Trade-Detail, Abgeordnete, Ausschüsse, Wertpapier (Aufbau aus A)
  // =====================================================================
  const A = (href, label, cls = 'vd-link') => `<a class="${cls}" href="${esc(href)}">${label}</a>`;
  const M = (id) => CT.memberById[id];
  const CM = (code) => CT.committeeByCode[code];
  const shortCommittee = (c) => c.name.replace(/^(House|Senate) /, '');
  const money = (n) => '$' + shortMoney(n);
  const isCurrent = (x) => x.to === null || x.to > CT.TODAY;
  const emptyBox = (title, text, action = '') => `<div class="vd-emptybox" role="status"><span class="vd-empty-ic" aria-hidden="true">∅</span><h3>${esc(title)}</h3><p>${text}</p>${action}</div>`;
  const notFoundPage = (kind, id) => head('Fehler', `${kind} nicht gefunden`, `„${esc(id)}“ gibt es in den Beispieldaten nicht.`, '<a class="vd-btn" href="#/start">Zum Posteingang</a>');
  const backLink = () => { const b = UI.back || { hash: '#/trades', label: 'Trades' }; return `<p class="vd-back"><a class="vd-link" href="${esc(b.hash)}">← Zurück zu ${esc(b.label)}</a></p>`; };
  const subtabs = (base, cur, items) => `<nav class="vd-subtabs" aria-label="Unterreiter"><ul>${items.map(([k, t, n]) => `<li><a href="${base}${k ? '?r=' + k : ''}"${k === cur ? ' aria-current="page"' : ''}>${t}${n != null ? ` <span class="vd-n">${n}</span>` : ''}</a></li>`).join('')}</ul></nav>`;
  const subOf = (P, valid) => { const r = P.get('r') || ''; return valid.includes(r) ? r : ''; };
  const canChart = (t) => !!t.symbol && !!CT.prices[t.symbol] && !/option|bond/i.test(t.assetType);
  const memberCell = (m) => `${A(CT.link.member(m.bioguide), esc(m.name), 'vd-ent')} ${partyTag(m)}`;

  // Kurschart: gemeinsames SVG aus data.js, nachträglich größere Schrift und warme Farben
  function chart(opts) {
    return CT.priceChartSVG(Object.assign({ color: '#1f5fd1' }, opts))
      .replace(/font-size="10"/g, 'font-size="13.5"').replace(/#e2e8f0/g, '#e8e1d5').replace(/#64748b/g, '#756d63')
      .replace(/#cbd5e1/g, '#d6cdbf').replace(/#94a3b8/g, '#a89e90').replace(/#888/g, '#756d63');
  }

  // ---------- Abgeleitete Werte je Trade (einmal berechnet) ----------
  const memo = new Map();
  const hasPrices = (t) => !!t.symbol && (t.assetType === 'Stock' || t.assetType === 'ETF') && !!CT.prices[t.symbol];
  const amountClass = (t) => {
    const lo = CT.amountRange(t.amount).low;
    return lo < 15000 ? AMOUNT_CLASSES[0] : lo < 100000 ? AMOUNT_CLASSES[1] : lo < 500000 ? AMOUNT_CLASSES[2] : AMOUNT_CLASSES[3];
  };
  function info(t) {
    let i = memo.get(t.id);
    if (i) return i;
    const sec = t.symbol ? CT.securityBySymbol[t.symbol] : null;
    i = { m: M(t.senateID), sec, sector: (sec && sec.sector) || 'Ohne Klassifikation',
      cmtCodes: [...new Set(CT.membershipsAt(t.senateID, t.transactionDate).map((x) => x.code))],
      ret: hasPrices(t) ? CT.returnsFor(t) : null, cls: amountClass(t), isNew: CT.isNew(t) };
    memo.set(t.id, i);
    return i;
  }
  function sums(list) {
    const s = { n: list.length, buy: 0, sell: 0, lo: 0, hi: 0, members: new Set(), filings: new Set() };
    for (const t of list) {
      if (t.type === 'Purchase') s.buy++; else if (/^Sale/.test(t.type)) s.sell++;
      const r = CT.amountRange(t.amount); s.lo += r.low; s.hi += r.high;
      s.members.add(t.senateID); s.filings.add(t.link);
    }
    return s;
  }
  const buySellOf = (s) => `<span class="vd-buy">▲ ${s.buy}</span> <span class="vd-sell">▼ ${s.sell}</span>`;

  // ---------- Hash-Query als Zustand der Seiten ----------
  function hashWith(patch) {
    const p = CT.parseRoute().params;
    for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, v); }
    const base = location.hash.replace(/\?.*$/, '') || '#/start';
    const q = p.toString();
    return base + (q ? '?' + q : '');
  }
  function setParams(patch) {
    const a = document.activeElement;
    UI.pendingFocus = a && a.dataset ? a.dataset.fk || null : null;
    const y = window.scrollY;
    history.replaceState(null, '', location.search + hashWith(patch));
    render(UI.root, CT.parseRoute());
    window.scrollTo(0, y);
  }

  // ---------- Facetten (Trades) ----------
  const FACETS = [
    { key: 'kammer', label: 'Kammer', vals: (t) => [t.chamber], name: (v) => CHAMBER[v] },
    { key: 'partei', label: 'Partei', vals: (t, i) => [i.m.party], name: (v) => PARTY[v] },
    { key: 'typ', label: 'Art', vals: (t) => [CT.typeLabel(t.type)], name: (v) => v },
    { key: 'betrag', label: 'Betrag', vals: (t, i) => [i.cls], name: (v) => v, order: AMOUNT_CLASSES },
    { key: 'sektor', label: 'Sektor', vals: (t, i) => [i.sector], name: (v) => v },
    { key: 'ausschuss', label: 'Ausschuss am Handelsdatum', vals: (t, i) => i.cmtCodes.length ? i.cmtCodes : ['~'],
      name: (v) => v === '~' ? 'Ohne Ausschuss' : CM(v).name },
  ];
  const FACET_KEYS = FACETS.map((f) => f.key).concat(['zt', 'von', 'bis']);
  const selOf = (P, key) => (P.get(key) || '').split('|').filter(Boolean);
  const onlyNew = (P) => P.get('neu') !== '0'; // Standard: nur neue Trades seit dem letzten Besuch
  function applyFilters(all, P, skip) {
    const sel = FACETS.map((f) => [f, selOf(P, f.key)]).filter(([f, s]) => f.key !== skip && s.length);
    const df = P.get('zt') === 'handel' ? 'transactionDate' : 'disclosureDate';
    const von = P.get('von'), bis = P.get('bis');
    return all.filter((t) => {
      const i = info(t);
      for (const [f, s] of sel) if (!f.vals(t, i).some((v) => s.includes(v))) return false;
      if (skip !== 'zeit') { if (von && t[df] < von) return false; if (bis && t[df] > bis) return false; }
      if (skip !== 'neu' && onlyNew(P) && !i.isNew) return false;
      return true;
    });
  }
  function facetHTML(f, all, P) {
    const sel = selOf(P, f.key), counts = new Map();
    for (const t of all) for (const v of f.vals(t, info(t))) if (!counts.has(v)) counts.set(v, 0);
    for (const t of applyFilters(all, P, f.key)) for (const v of new Set(f.vals(t, info(t)))) counts.set(v, counts.get(v) + 1);
    const vs = [...counts.keys()].sort(f.order ? (a, b) => f.order.indexOf(a) - f.order.indexOf(b) : (a, b) => counts.get(b) - counts.get(a) || f.name(a).localeCompare(f.name(b)));
    return `<details class="vd-facet" data-facet="${f.key}"${UI.openFacet === f.key ? ' open' : ''}>
      <summary data-fk="sum-${f.key}"${sel.length ? ' data-on="1"' : ''}>${f.label}${sel.length ? ` <b>${sel.length}</b>` : ''}</summary>
      <fieldset class="vd-fpanel"><legend class="vd-sr">${f.label}</legend>${vs.map((v, n) => `
        <label class="vd-opt${counts.get(v) ? '' : ' vd-zero'}"><input type="checkbox" data-fk="cb-${f.key}-${n}" data-facet-cb="${f.key}" value="${esc(v)}"${sel.includes(v) ? ' checked' : ''}><span>${esc(f.name(v))}</span><span class="vd-n">${counts.get(v)}</span></label>`).join('')}
      </fieldset></details>`;
  }
  function periodFacetHTML(P) {
    const von = P.get('von') || '', bis = P.get('bis') || '', zt = P.get('zt') === 'handel' ? 'handel' : 'melde', on = von || bis;
    const lbl = on ? `${zt === 'handel' ? 'Handel' : 'Meldung'} ${von ? fd(von).slice(0, 5) + '.' : '…'}–${bis ? fd(bis).slice(0, 5) + '.' : '…'}` : 'Zeitraum';
    const pre = (days, t) => `<button type="button" class="vd-btn vd-btn-s" data-set="von=${CT.addDays(CT.TODAY, -days)}&bis=">${t}</button>`;
    return `<details class="vd-facet" data-facet="zeit"${UI.openFacet === 'zeit' ? ' open' : ''}>
      <summary data-fk="sum-zeit"${on ? ' data-on="1"' : ''}>${lbl}</summary>
      <div class="vd-fpanel vd-period">
        <label>Datum nach<select data-fk="zt" data-param="zt"><option value="melde"${zt === 'melde' ? ' selected' : ''}>Meldedatum</option><option value="handel"${zt === 'handel' ? ' selected' : ''}>Handelsdatum</option></select></label>
        <div class="vd-period-row"><label>von<input type="date" data-fk="von" data-param="von" value="${esc(von)}"></label><label>bis<input type="date" data-fk="bis" data-param="bis" value="${esc(bis)}"></label></div>
        <div class="vd-period-row">${pre(7, '7 Tage')}${pre(30, '30 Tage')}${pre(90, '90 Tage')}<button type="button" class="vd-btn vd-btn-s" data-set="von=${CT.LAST_VISIT}&bis=">seit Besuch</button><button type="button" class="vd-btn vd-btn-s" data-set="von=&bis=">alle</button></div>
      </div></details>`;
  }

  // ---------- Gruppierung ----------
  const GROUPS = {
    member: { label: 'Abgeordnete(r)', omit: 'member', keys: (t, i) => [{ k: t.senateID, label: i.m.name, party: i.m.party, href: CT.link.member(t.senateID) }] },
    security: { label: 'Wertpapier', omit: 'wp', keys: (t, i) => t.symbol
      ? [{ k: t.symbol, label: `${t.symbol} · ${i.sec ? i.sec.name : t.assetDescription}`, href: CT.link.security(t.symbol) }]
      : [{ k: '~' + t.assetDescription, label: `${t.assetDescription} (ohne Symbol)` }] },
    sector: { label: 'Sektor', keys: (t, i) => [{ k: i.sector, label: i.sector }] },
    committee: { label: 'Ausschuss am Handelsdatum', short: 'Ausschuss', keys: (t, i) => i.cmtCodes.length
      ? i.cmtCodes.map((c) => ({ k: c, label: CM(c).name, href: CT.link.committee(c) })) : [{ k: '~', label: 'Ohne Ausschuss' }] },
    filing: { label: 'PTR-Meldung', keys: (t, i) => [{ k: t.link, label: `${i.m.name} · ${fd(t.disclosureDate)}`, href: t.link, ext: true, sort: t.disclosureDate }] },
  };
  const GROUP_KEYS = Object.keys(GROUPS);
  const groupOf = (P, def) => { const g = P.get('group'); return g === 'flat' || GROUPS[g] ? g : def; };
  function seg(label, options, current, param) {
    return `<div class="vd-seg-ctl" role="group" aria-label="${esc(label)}"><span class="vd-seg-l">${esc(label)}</span>${options.map(([v, t]) =>
      `<button type="button" data-fk="seg-${param}-${v}" data-set="${param}=${v}" aria-pressed="${v === current}">${esc(t)}</button>`).join('')}</div>`;
  }
  const groupCtl = (cur) => seg('Flach oder gruppiert nach', [['flat', 'Flach']].concat(GROUP_KEYS.map((k) => [k, GROUPS[k].short || GROUPS[k].label])), cur, 'group');

  // ---------- Trade-Tabelle ----------
  const wpCell = (t) => {
    const tag = t.assetType !== 'Stock' && t.assetType !== 'ETF' ? ` <span class="vd-tag">${t.assetType === 'Stock Option' ? 'Option' : t.assetType === 'Government Bond' ? 'Anleihe' : esc(t.assetType)}</span>` : '';
    return (t.symbol ? A(CT.link.security(t.symbol), esc(t.symbol), 'vd-sym') : '<span class="vd-sym vd-nosym">kein Symbol</span>')
      + ` <span class="vd-muted vd-cut" title="${esc(t.assetDescription)}">${esc(t.assetDescription)}</span>${tag}`;
  };
  const retCell = (t, i) => {
    if (!i.ret) return '<span class="vd-muted" title="Kein Kurs verfügbar">–</span>';
    const r = i.ret[i.ret.length - 1];
    return `<b class="${pctClass(r.stock)}" title="Differenz zu SPY ${CT.fmtPct(r.diff)}">${CT.fmtPct(r.stock)}</b><br><span class="vd-muted vd-small">SPY ${CT.fmtPct(r.spy)}</span>`;
  };
  const COLS = {
    melde: ['Gemeldet', (t, i) => `${A(CT.link.trade(t.id), fd(t.disclosureDate), 'vd-datelink')}${i.isNew ? ' <span class="vd-newtag">neu</span>' : ''}`, 'vd-nowrap'],
    handel: ['Handel', (t) => fd(t.transactionDate), 'vd-nowrap'],
    verzug: ['Verzug', (t) => `${CT.reportingLag(t)} Tage`, 'vd-r vd-nowrap'],
    member: ['Abgeordnete(r)', (t, i) => memberCell(i.m)],
    wp: ['Wertpapier', wpCell],
    typ: ['Art', typeTag, 'vd-nowrap'],
    betrag: ['Betrag', (t) => `<span title="${esc(t.amount)}">${amountShort(t.amount)}</span>`, 'vd-r vd-nowrap'],
    rendite: ['Rendite seit Handel', retCell, 'vd-r vd-nowrap'],
  };
  const DEFAULT_COLS = ['melde', 'handel', 'member', 'wp', 'typ', 'betrag', 'rendite'];
  // opts: cols (Schlüssel), extra {key: [Label, fn, 'r']}, current (Trade-ID der hervorgehobenen Zeile)
  function tradeTable(list, opts = {}) {
    const defs = Object.assign({}, COLS, opts.extra), cols = opts.cols || DEFAULT_COLS;
    return `<div class="vd-scroll"><table class="vd-table vd-rows"><thead><tr>${cols.map((c) => `<th scope="col"${defs[c][2] ? ` class="${defs[c][2]}"` : ''}>${defs[c][0]}</th>`).join('')}</tr></thead><tbody>${list.map((t) => {
      const i = info(t);
      return `<tr data-href="${esc(CT.link.trade(t.id))}"${t.id === opts.current ? ' aria-current="true" class="vd-cur"' : ''}>${cols.map((c) => `<td${defs[c][2] ? ` class="${defs[c][2]}"` : ''}>${defs[c][1](t, i)}</td>`).join('')}</tr>`;
    }).join('')}</tbody></table></div>`;
  }
  function groupedHTML(list, gkey, ctx, cols = DEFAULT_COLS) {
    if (gkey === 'flat') return tradeTable(list, { cols });
    const G = GROUPS[gkey], map = new Map();
    for (const t of list) for (const g of G.keys(t, info(t))) { if (!map.has(g.k)) map.set(g.k, { ...g, list: [] }); map.get(g.k).list.push(t); }
    const groups = [...map.values()].sort(gkey === 'filing' ? (a, b) => b.sort.localeCompare(a.sort) : (a, b) => b.list.length - a.list.length || a.label.localeCompare(b.label));
    const body = groups.map((g, n) => {
      const key = `${ctx}|${gkey}|${g.k}`, s = sums(g.list);
      const open = UI.groupOpen.has(key) ? UI.groupOpen.get(key) : n < 3;
      return `<details class="vd-grp" data-gk="${esc(key)}"${open ? ' open' : ''}><summary data-fk="grp-${n}">
        <span class="vd-chev" aria-hidden="true">›</span>
        <span class="vd-g-title">${g.party ? `<span class="vd-party" style="--pc:${CT.partyColor(g.party)}"><b>${g.party}</b></span>` : ''}<span>${esc(g.label)}</span></span>
        <span class="vd-g-sum"><b>${s.n}</b> ${s.n === 1 ? 'Trade' : 'Trades'}</span>
        <span class="vd-g-sum">${buySellOf(s)}<span class="vd-sr"> Käufe und Verkäufe</span></span>
        <span class="vd-g-sum vd-muted">${money(s.lo)} – ${money(s.hi)}</span>
        ${g.href ? `<a class="vd-g-open" href="${esc(g.href)}"${g.ext ? ' target="_blank" rel="noopener noreferrer"' : ''} aria-label="${g.ext ? 'Meldung im Original öffnen' : 'Öffnen'}: ${esc(g.label)}">${g.ext ? 'PDF ↗' : 'Öffnen →'}</a>` : ''}
      </summary>${tradeTable(g.list, { cols: cols.filter((c) => c !== G.omit) })}</details>`;
    }).join('');
    return `<div class="vd-group-tools"><span class="vd-muted">${plural(groups.length, 'Gruppe', 'Gruppen')}${gkey === 'committee' ? ' (ein Trade zählt in jedem Ausschuss, dem der Abgeordnete am Handelsdatum angehörte)' : ''}</span>
      <button type="button" class="vd-text-btn" data-all="open">alle aufklappen</button><button type="button" class="vd-text-btn" data-all="close">alle zuklappen</button></div>${body}`;
  }
  function tradesBlock(list, P, def, ctx, cols, emptyText) {
    const g = groupOf(P, def);
    if (!list.length) return emptyBox('Keine Trades', emptyText || 'Für diese Auswahl liegen keine Trades vor.');
    return `<div class="vd-toolbar">${groupCtl(g)}</div>${groupedHTML(list, g, ctx, cols)}`;
  }

  // ---------- Seite: Trades ----------
  function tradesPage(route) {
    const P = route.params, all = CT.trades, list = applyFilters(all, P, null), g = groupOf(P, 'flat');
    const facetsOn = FACET_KEYS.some((k) => k !== 'zt' && P.get(k)), nOnly = onlyNew(P);
    const newCount = applyFilters(all, P, 'neu').filter((t) => info(t).isNew).length;
    const reset = FACET_KEYS.map((k) => k + '=').join('&') + '&neu=0';
    return head('Übersicht · 119. Kongress', 'Trades', `${plural(all.length, 'Trade', 'Trades')} aus ${plural(CT.filings.length, 'Meldung', 'Meldungen')}. Zeile anklicken für die Detailseite.`)
      + `<section class="vd-box vd-fbar" aria-label="Filter">
        <div class="vd-facets">${FACETS.map((f) => facetHTML(f, all, P)).join('')}${periodFacetHTML(P)}
          <button type="button" class="vd-toggle" data-fk="neu" data-set="neu=${nOnly ? '0' : '1'}" aria-pressed="${nOnly}">Nur neue <span class="vd-n">${newCount}</span></button></div>
        <div class="vd-filter-foot"><span><b>${list.length}</b> von ${all.length} Trades <span class="vd-muted">· neu = gemeldet seit dem ${fd(CT.LAST_VISIT)}</span></span>${facetsOn || nOnly ? `<button type="button" class="vd-text-btn" data-set="${reset}">Filter zurücksetzen</button>` : ''}</div>
      </section>`
      + (list.length ? `<div class="vd-toolbar">${groupCtl(g)}</div>${groupedHTML(list, g, 'trades')}`
        : emptyBox('Keine Trades für diese Auswahl', 'Die Facetten schließen sich gegenseitig aus. Lockere einen Filter oder setze alle zurück.', `<button type="button" class="vd-btn" data-set="${reset}">Filter zurücksetzen</button>`));
  }

  // ---------- Seite: Trade-Detail (Aufbau aus A) ----------
  function returnsTablePage(t) {
    const r = CT.returnsFor(t); if (!r) return '<p class="vd-muted">Keine Kurse für dieses Handelsdatum.</p>';
    return `<div class="vd-scroll"><table class="vd-table"><thead><tr><th scope="col">Frist ab Handel</th><th scope="col" class="vd-r">Aktie ${esc(t.symbol)}</th><th scope="col" class="vd-r">SPY</th><th scope="col" class="vd-r">Differenz</th></tr></thead><tbody>${r.map((x) => x.stock === null
      ? `<tr><th scope="row">${x.h} Tage</th><td colspan="3" class="vd-muted">noch offen (Frist endet nach dem letzten Kurs)</td></tr>`
      : `<tr><th scope="row">${x.h === 'heute' ? 'bis heute' : x.h + ' Tage'}</th><td class="vd-r ${pctClass(x.stock)}">${CT.fmtPct(x.stock)}</td><td class="vd-r">${CT.fmtPct(x.spy)}</td><td class="vd-r ${pctClass(x.diff)}"><b>${CT.fmtPct(x.diff)}</b></td></tr>`).join('')}</tbody></table></div>
      <p class="vd-muted vd-note">Rendite ab Schlusskurs am Handelstag (oder dem nächsten Handelstag), unabhängig von Kauf oder Verkauf. Reine Anzeige, keine Bewertung.</p>`;
  }
  function tradePage(route) {
    const t = CT.tradeById[route.id];
    if (!t) return notFoundPage('Trade', route.id);
    const m = M(t.senateID), f = CT.filingOf(t), i = info(t), lag = CT.reportingLag(t);
    const others = f.tradeIds.filter((x) => x !== t.id).map((x) => CT.tradeById[x]);
    const ms = CT.membershipsAt(t.senateID, t.transactionDate);
    const res = i.ret && i.ret[i.ret.length - 1];
    const row = (field, label, v) => `<dt>${label} <code>${field}</code></dt><dd>${v}</dd>`;
    const fields = [
      row('symbol', 'Symbol', t.symbol ? A(CT.link.security(t.symbol), esc(t.symbol)) : '<span class="vd-muted">leer</span>'),
      row('assetDescription', 'Beschreibung', esc(t.assetDescription)), row('assetType', 'Asset-Typ', esc(t.assetType)),
      row('type', 'Art', `${typeTag(t)} <span class="vd-muted">(${esc(t.type)})</span>`), row('amount', 'Betrag', esc(t.amount)),
      row('owner', 'Eigentümer', t.owner ? esc(t.owner) : '<span class="vd-muted">leer</span>'),
      row('transactionDate', 'Handelsdatum', fd(t.transactionDate)), row('disclosureDate', 'Meldedatum', `${fd(t.disclosureDate)} <span class="vd-muted">(${lag} Tage später)</span>`),
      row('firstName / lastName', 'Name', `${esc(t.firstName)} ${esc(t.lastName)}`), row('office', 'Büro', esc(t.office)), row('district', 'Bezirk', esc(t.district)),
      row('senateID', 'Abgeordnete/r (Bioguide)', A(CT.link.member(m.bioguide), esc(t.senateID))),
      row('capitalGainsOver200USD', 'Kursgewinn über 200 $', esc(t.capitalGainsOver200USD)),
      row('comment', 'Kommentar', t.comment ? esc(t.comment) : '<span class="vd-muted">leer</span>'),
      row('link', 'Quelle', extLink(t.link, m.chamber === 'house' ? 'PDF der Meldung (House Clerk)' : 'Meldung im Senate-Portal (eFD)')),
      row('id', 'Trade-ID (abgeleitet)', `<code class="vd-id">${esc(t.id)}</code>`),
    ].join('');
    const note = canChart(t) ? '' : (specialNote(t) || 'Für dieses Symbol liegen keine Kurse vor.');
    const market = note ? section('Kurs und Rendite', `<p class="vd-callout">${note}</p>`)
      : section('Kursverlauf, 60 Tage vor bis 200 Tage nach Handel', `<div class="vd-chart">${chart({ symbol: t.symbol, from: CT.addDays(t.transactionDate, -60), to: CT.addDays(t.transactionDate, 200), width: 520, height: 300, withSpy: t.symbol !== 'SPY',
          markers: [{ date: t.transactionDate, label: 'Handel', color: '#b45309' }, { date: t.disclosureDate, label: 'Meldung', color: '#1d4ed8' }] })}</div>
        <p class="vd-legend"><span><i class="vd-ln"></i> ${esc(t.symbol)}</span><span><i class="vd-ln vd-ln-dash"></i> SPY</span><span style="color:#b45309">| Handel ${fd(t.transactionDate)}</span><span style="color:#1d4ed8">| Meldung ${fd(t.disclosureDate)}</span><span class="vd-muted">beide Linien ab Beginn normiert</span></p>`)
        + section('Rendite ab Handelsdatum', returnsTablePage(t));
    const msTable = ms.length ? `<div class="vd-scroll"><table class="vd-table"><thead><tr><th scope="col">Ausschuss</th><th scope="col">Ebene</th><th scope="col">Rolle</th><th scope="col">Seit</th></tr></thead><tbody>${ms.map((x) => `<tr><td>${A(CT.link.committee(x.code), esc(CM(x.code).name))}</td><td>${levelLabel(CM(x.code))}</td><td>${esc(roleLabel(x.role))}</td><td>${fd(x.from)}</td></tr>`).join('')}</tbody></table></div>`
      : emptyBox('Keine Mitgliedschaft', 'Am Handelsdatum war die Person in keinem Ausschuss.');
    return backLink()
      + head(`Trade${i.isNew ? ' · <span class="vd-newtag">neu seit letztem Besuch</span>' : ''}`, `${typeTag(t)} ${esc(t.assetDescription)}`,
        `${memberCell(m)} <span class="vd-chamber">${CHAMBER[m.chamber]}</span>${t.symbol ? ` · ${A(CT.link.security(t.symbol), esc(t.symbol))}` : ''}`,
        extLink(t.link, m.chamber === 'house' ? 'PDF der Meldung öffnen' : 'Meldung im Senate-Portal öffnen'), avatar(m))
      + facts([['Betrag', amountShort(t.amount), esc(t.amount)], ['Handel', fd(t.transactionDate)], ['Gemeldet', fd(t.disclosureDate), `${lag} Tage Verzug`],
        ['Rendite bis heute', res ? `<span class="${pctClass(res.stock)}">${CT.fmtPct(res.stock)}</span>` : '–', res ? `SPY ${CT.fmtPct(res.spy)}` : 'kein Kurs']])
      + `<div class="vd-cols"><div>${section('Alle Felder der Quelle (FMP)', `<dl class="vd-dl">${fields}</dl>`)}</div><div>${market}</div></div>`
      + section(`Mitgliedschaften von ${esc(m.name)} am Handelsdatum (${fd(t.transactionDate)})`, msTable)
      + section(`Weitere Trades derselben Meldung (${others.length})`, others.length ? tradeTable(others, { cols: ['handel', 'wp', 'typ', 'betrag', 'rendite'] }) : emptyBox('Nur dieser Trade', 'Die Meldung enthält keine weiteren Trades.'));
  }

  // ---------- Zeitstrahl der Mitgliedschaften ----------
  const AX0 = '2025-01-01', AX1 = '2026-12-31';
  const axPct = (d) => Math.max(0, Math.min(100, CT.daysBetween(AX0, d) / CT.daysBetween(AX0, AX1) * 100));
  const SHORT_ROLE = { chair: 'Chair', vice_chair: 'Vice Chair', ranking_member: 'Ranking', ex_officio: 'Ex officio', member: 'Mitglied' };
  function timeline(rows) {
    const MON = { 1: 'Jan', 4: 'Apr', 7: 'Jul', 10: 'Okt' }, ticks = [];
    for (const y of [2025, 2026]) for (const mo of [1, 4, 7, 10]) ticks.push([`${y}-${String(mo).padStart(2, '0')}-01`, `${MON[mo]} ${String(y).slice(2)}`]);
    const segHTML = (r, s) => {
      const l = axPct(s.from), w = Math.max(axPct(s.to || AX1) - l, 0.6), corr = s.source === 'korrektur', narrow = w < 7;
      const txt = `${r.plain}: ${roleLabel(s.role)}, ${fd(s.from)} bis ${s.to ? fd(s.to) : 'offen'}${corr ? ', Korrektur: ' + (s.note || '') : ''}`;
      return `<span class="vd-s vd-rl-${s.role}${corr ? ' vd-corr' : ''}${s.to ? '' : ' vd-open'}" style="left:${l}%;width:${w}%" title="${esc(txt)}"><span class="vd-s-t" aria-hidden="true">${corr ? '⚑' : ''}${narrow ? '' : (corr ? ' ' : '') + esc(SHORT_ROLE[s.role])}</span><span class="vd-sr">${esc(txt)}</span></span>`;
    };
    return `<div class="vd-surface vd-tl-wrap"><div class="vd-tl" role="group" aria-label="Zeitstrahl der Mitgliedschaften, Januar 2025 bis Dezember 2026">
      <div class="vd-tl-axis" aria-hidden="true">${ticks.map(([d, t]) => `<span style="left:${axPct(d)}%">${t}</span>`).join('')}</div>
      <div class="vd-tl-rows">
        <div class="vd-tl-grid" aria-hidden="true">${ticks.map(([d]) => `<i style="left:${axPct(d)}%"></i>`).join('')}<u style="left:${axPct(CT.TODAY)}%"><b>heute</b></u></div>
        ${rows.map((r) => `<div class="vd-tl-row"><div class="vd-tl-label">${r.label}</div><div class="vd-tl-track">${r.segs.map((s) => segHTML(r, s)).join('')}</div></div>`).join('')}
      </div>
      <div class="vd-tl-legend"><span><i class="vd-rl-chair"></i>Chair</span><span><i class="vd-rl-vice_chair"></i>Vice Chair</span><span><i class="vd-rl-ranking_member"></i>Ranking Member</span><span><i class="vd-rl-ex_officio"></i>Ex officio</span><span><i class="vd-rl-member"></i>Mitglied</span><span><i class="vd-corr-key"></i>⚑ Korrektur (Handeintrag)</span><span>▸ läuft weiter</span></div>${rows.some((r) => r.segs.some((x) => x.source === 'korrektur')) ? `<ul class="vd-tl-notes">${rows.flatMap((r) => r.segs.filter((x) => x.source === 'korrektur').map((x) => `<li><b>⚑ Korrektur</b> ${esc(r.plain)}, ${esc(roleLabel(x.role))} ${fd(x.from)} bis ${x.to ? fd(x.to) : 'offen'}: ${esc(x.note || '')}</li>`)).join('')}</ul>` : ''}</div></div>`;
  }
  function memberTimeline(id) {
    const ms = CT.membershipsOf(id), codes = [...new Set(ms.map((x) => x.code))].sort((a, b) => CT.committees.indexOf(CM(a)) - CT.committees.indexOf(CM(b)));
    if (!ms.length) return emptyBox('Keine Mitgliedschaften', 'Für diese Person sind in den Politikerprofilen keine Ausschüsse erfasst.');
    return timeline(codes.map((c) => ({ plain: CM(c).name, segs: ms.filter((x) => x.code === c),
      label: `<a class="vd-tl-a${CM(c).level === 'sub' ? ' vd-tl-sub' : ''}" href="${CT.link.committee(c)}" title="${esc(CM(c).name)}">${CM(c).level === 'sub' ? '<span class="vd-muted" aria-hidden="true">↳ </span>' : ''}${esc(shortCommittee(CM(c)))}</a>` })));
  }

  // ---------- Mitgliedschaften als Tabelle (Profil, Ausschuss) ----------
  function membershipTable(list, withPerson) {
    if (!list.length) return emptyBox('Keine Mitgliedschaften', 'Dazu liegen keine Einträge vor.');
    const sorted = list.slice().sort((a, b) => (isCurrent(a) ? 0 : 1) - (isCurrent(b) ? 0 : 1) || ROLE_RANK[a.role] - ROLE_RANK[b.role]
      || (withPerson ? M(a.bioguide).lastName.localeCompare(M(b.bioguide).lastName) : CT.committees.indexOf(CM(a.code)) - CT.committees.indexOf(CM(b.code))) || a.from.localeCompare(b.from));
    return `<div class="vd-scroll"><table class="vd-table"><thead><tr><th scope="col">${withPerson ? 'Abgeordnete(r)' : 'Ausschuss'}</th><th scope="col">Rolle</th><th scope="col">Von</th><th scope="col">Bis</th><th scope="col">Herkunft</th></tr></thead><tbody>
      ${sorted.map((x) => { const c = CM(x.code);
        return `<tr class="${x.source === 'korrektur' ? 'vd-corrrow' : x.to ? 'vd-ended' : ''}"><td>${withPerson ? memberCell(M(x.bioguide)) : `${A(CT.link.committee(c.code), esc(c.name))}<br><span class="vd-muted vd-small">${codeShort(c.code)} · ${levelLabel(c)}</span>`}</td>
          <td><span class="vd-rolechip vd-rl-${x.role}">${esc(roleLabel(x.role))}</span></td><td class="vd-nowrap">${fd(x.from)}</td><td class="vd-nowrap">${x.to ? fd(x.to) : '<span class="vd-muted">laufend</span>'}</td>
          <td>${x.source === 'korrektur' ? '<span class="vd-src vd-src-k">⚑ Korrektur</span>' : '<span class="vd-src">Quelle</span>'}${x.note ? `<br><span class="vd-muted vd-small">${esc(x.note)}</span>` : ''}</td></tr>`; }).join('')}</tbody></table></div>`;
  }

  // ---------- Seite: Abgeordnete (Tabelle aus A) ----------
  function sortTh(label, key, cur, cls = '') {
    const active = cur.sort === key, dir = active && cur.dir === 'asc' ? 'desc' : 'asc';
    return `<th scope="col" class="${cls}" aria-sort="${active ? (cur.dir === 'asc' ? 'ascending' : 'descending') : 'none'}"><a class="vd-sortlink" href="#/members?sort=${key}&amp;dir=${dir}">${esc(label)}${active ? (cur.dir === 'asc' ? ' ▲' : ' ▼') : ''}</a></th>`;
  }
  function membersPage(route) {
    const p = route.params, cur = { sort: p.get('sort') || 'name', dir: p.get('dir') === 'desc' ? 'desc' : 'asc' };
    const rows = CT.members.map((m) => {
      const l = CT.tradesOf(m.bioguide);
      return { m, n: l.length, nNew: l.filter(CT.isNew).length, last: CT.filings.filter((f) => f.bioguide === m.bioguide).map((f) => f.disclosureDate).sort().pop() || '' };
    });
    const keys = { name: (x) => x.m.lastName, chamber: (x) => x.m.chamber, party: (x) => x.m.party, district: (x) => x.m.district, n: (x) => x.n, last: (x) => x.last };
    const k = keys[cur.sort] || keys.name, sgn = cur.dir === 'asc' ? 1 : -1;
    rows.sort((a, b) => { const x = k(a), y = k(b); return sgn * (typeof x === 'string' ? x.localeCompare(y) : x - y); });
    const th = (label, key, cls) => sortTh(label, key, cur, cls);
    return head('Übersicht · 119. Kongress', 'Abgeordnete', `${CT.members.length} Abgeordnete mit PTR-Meldungen. Zeile anklicken für das Profil.`)
      + `<div class="vd-scroll"><table class="vd-table vd-rows"><thead><tr>${th('Name', 'name')}${th('Kammer', 'chamber')}${th('Partei', 'party')}${th('Bezirk', 'district')}${th('Trades', 'n', 'vd-r')}${th('Letzte Meldung', 'last')}</tr></thead><tbody>
        ${rows.map(({ m, n, nNew, last }) => `<tr data-href="${CT.link.member(m.bioguide)}"><td>${A(CT.link.member(m.bioguide), esc(m.name), 'vd-ent')}</td><td>${CHAMBER[m.chamber]}</td>
          <td><span class="vd-party" style="--pc:${CT.partyColor(m.party)}"><b>${m.party}</b></span> ${PARTY[m.party]}</td><td>${esc(m.district)}</td>
          <td class="vd-r">${n}${nNew ? ` <span class="vd-newtag">${nNew} neu</span>` : ''}</td><td class="vd-nowrap">${fd(last)}</td></tr>`).join('')}</tbody></table></div>`;
  }

  // ---------- Seite: Profil (Steckbrief aus C) ----------
  function sectorBarsPage(list) {
    const map = new Map();
    for (const t of list) { const k = info(t).sector, e = map.get(k) || { n: 0, buy: 0, sell: 0 }; e.n++; isBuy(t) ? e.buy++ : e.sell++; map.set(k, e); }
    const arr = [...map.entries()].sort((a, b) => b[1].n - a[1].n), max = arr[0][1].n;
    return `<ul class="vd-bars vd-bars-c">${arr.map(([k, e]) => `<li><span class="vd-bl">${esc(k)}</span><span class="vd-bar" aria-hidden="true"><i style="width:${Math.round(e.n / max * 100)}%"></i></span><span class="vd-bn"><b>${e.n}</b> <span class="vd-buy">▲ ${e.buy}</span> <span class="vd-sell">▼ ${e.sell}</span></span></li>`).join('')}</ul>`;
  }
  function memberPage(route) {
    const m = M(route.id);
    if (!m) return notFoundPage('Abgeordnete/r', route.id);
    const P = route.params, r = subOf(P, ['trades', 'mitgliedschaften']), list = CT.tradesOf(m.bioguide), s = sums(list), now = CT.membershipsAt(m.bioguide, CT.TODAY);
    const mships = CT.membershipsOf(m.bioguide), nNew = list.filter((t) => info(t).isNew).length;
    let body;
    if (r === 'trades') body = tradesBlock(list, P, 'flat', 'm' + m.bioguide, DEFAULT_COLS.filter((c) => c !== 'member'), 'Von dieser Person liegt noch keine Meldung vor.');
    else if (r === 'mitgliedschaften') body = section('Zeitstrahl', memberTimeline(m.bioguide)) + section('Einträge', membershipTable(mships, false));
    else body = section('Mitgliedschaften im Verlauf', memberTimeline(m.bioguide))
      + `<div class="vd-cols vd-cols-prof">${section('Trades nach Sektor', list.length ? `<div class="vd-surface">${sectorBarsPage(list)}</div>` : emptyBox('Noch keine Trades', 'Es liegt keine Meldung vor.'))}
        ${section('Zuletzt gemeldet', list.length ? tradeTable(list.slice(0, 5), { cols: ['melde', 'wp', 'typ', 'rendite'] }) + `<p class="vd-more-link">${A(CT.link.member(m.bioguide) + '?r=trades', `Alle ${list.length} Trades →`)}</p>` : emptyBox('Noch keine Trades', 'Es liegt keine Meldung vor.'))}</div>`;
    return head(`Profil · ${CHAMBER[m.chamber]} · ${esc(m.bioguide)}`, esc(m.name),
        `${partyTag(m)} ${PARTY[m.party]} · ${m.chamber === 'house' ? 'Bezirk' : 'Bundesstaat'} ${esc(m.district)} · im Amt seit ${fd(m.termStart)}`, '', avatar(m))
      + facts([['Trades', s.n, `${nNew} neu seit letztem Besuch`], ['Käufe / Verkäufe', buySellOf(s)], ['Betragsspanne', s.n ? `${money(s.lo)}–${money(s.hi)}` : '–', 'Summe der Spannen'],
        ['Ausschüsse heute', now.length, now.some((x) => x.role === 'chair') ? 'mit Vorsitz' : `${mships.length} Einträge insgesamt`]])
      + subtabs(CT.link.member(m.bioguide), r, [['', 'Übersicht'], ['trades', 'Trades', s.n], ['mitgliedschaften', 'Mitgliedschaften', mships.length]])
      + `<div class="vd-subbody">${body}</div>`;
  }

  // ---------- Seiten: Ausschüsse (Aufbau aus A) ----------
  function committeesPage() {
    const cnt = (code) => new Set(CT.membersOfCommittee(code).filter(isCurrent).map((x) => x.bioguide)).size;
    const block = (ch, title) => {
      const mains = CT.committees.filter((c) => c.chamber === ch && !c.parent);
      if (!mains.length) return '';
      const rows = mains.flatMap((c) => [c, ...CT.subcommitteesOf(c.code)]).map((c) => `<tr data-href="${CT.link.committee(c.code)}"><td${c.parent ? ' class="vd-sub-cell"' : ''}>${c.parent ? '<span class="vd-muted" aria-hidden="true">↳</span> ' : ''}${A(CT.link.committee(c.code), esc(c.name), c.parent ? 'vd-link' : 'vd-ent')}</td>
        <td><code>${esc(c.code)}</code></td><td>${levelLabel(c)}</td><td>${CTYPE[c.type]}</td><td class="vd-r">${cnt(c.code)}</td></tr>`).join('');
      return section(`${title} <span class="vd-count">${plural(mains.length, 'Hauptausschuss', 'Hauptausschüsse')}</span>`,
        `<div class="vd-scroll"><table class="vd-table vd-rows"><thead><tr><th scope="col">Ausschuss</th><th scope="col">Code</th><th scope="col">Ebene</th><th scope="col">Art</th><th scope="col" class="vd-r">Aktuelle Mitglieder</th></tr></thead><tbody>${rows}</tbody></table></div>`);
    };
    return head('Übersicht · 119. Kongress', 'Ausschüsse', 'Gruppiert nach Kammer, Unterausschüsse unter ihrem Hauptausschuss. Zeile anklicken für die Ausschuss-Seite.')
      + block('house', 'House') + block('senate', 'Senate') + block('joint', 'Gemeinsam (Joint)');
  }
  function committeePage(route) {
    const c = CM(route.id);
    if (!c) return notFoundPage('Ausschuss', route.id);
    const subs = CT.subcommitteesOf(c.code), parent = c.parent ? CM(c.parent) : null, ms = CT.membersOfCommittee(c.code);
    const seen = new Map();
    for (const x of ms) for (const t of CT.tradesOf(x.bioguide)) if (t.transactionDate >= x.from && (x.to === null || t.transactionDate < x.to) && !seen.has(t.id)) seen.set(t.id, { t, role: x.role });
    const trades = [...seen.values()].sort((a, b) => b.t.disclosureDate.localeCompare(a.t.disclosureDate));
    const roleOf = new Map(trades.map((x) => [x.t.id, x.role]));
    const cur = ms.filter(isCurrent).length, s = sums(trades.map((x) => x.t));
    const structure = parent || subs.length
      ? `<div class="vd-surface"><dl class="vd-struct">${parent ? `<dt>Übergeordnet</dt><dd>${A(CT.link.committee(parent.code), esc(parent.name))}</dd>` : ''}
          ${subs.length ? `<dt>Unterausschüsse</dt><dd><ul class="vd-plain">${subs.map((x) => `<li>${A(CT.link.committee(x.code), esc(x.name))} <span class="vd-muted">${codeShort(x.code)} · ${plural(CT.membersOfCommittee(x.code).filter(isCurrent).length, 'aktuelles Mitglied', 'aktuelle Mitglieder')}</span></li>`).join('')}</ul></dd>` : ''}</dl></div>` : '';
    return `<p class="vd-back">${A(CT.link.committees(), '← Ausschüsse')}${parent ? ` <span class="vd-muted">›</span> ${A(CT.link.committee(parent.code), esc(parent.name))}` : ''}</p>`
      + head(`${levelLabel(c)} · ${CHAMBER[c.chamber]} · ${CTYPE[c.type]}`, esc(c.name), `Code <code>${esc(c.code)}</code>`)
      + facts([['Mitglieder aktuell', cur], ['Ehemalige', ms.length - cur], ['Unterausschüsse', subs.length], ['Trades in der Mitgliedschaft', trades.length, `${s.members.size} Abgeordnete`]])
      + (structure ? section('Aufbau', structure) : '')
      + section(`Mitglieder mit Rolle und Zeitraum <span class="vd-count">${cur} aktuell, ${ms.length - cur} ehemalig</span>`, membershipTable(ms, true))
      + section(`Trades der Mitglieder während der Mitgliedschaft <span class="vd-count">${trades.length}</span>`, trades.length
        ? `<p class="vd-muted vd-note vd-note-top">Handelsdatum liegt im Zeitraum der Mitgliedschaft in diesem Ausschuss. Keine Wertung, nur Zuordnung.</p>` + tradeTable(trades.map((x) => x.t), { cols: ['melde', 'handel', 'member', 'rolle', 'wp', 'typ', 'betrag', 'rendite'], extra: { rolle: ['Rolle', (t) => esc(roleLabel(roleOf.get(t.id))), 'vd-nowrap'] } })
        : emptyBox('Keine Trades', 'Kein Handelsdatum fällt in einen Mitgliedschaftszeitraum.'));
  }

  // ---------- Seite: Wertpapier (im Stil der Trade-Detailseite) ----------
  function securityPage(route) {
    const sec = CT.securityBySymbol[route.id];
    if (!sec) return notFoundPage('Wertpapier', route.id);
    const list = CT.tradesOfSymbol(sec.symbol), s = sums(list), last = CT.prices[sec.symbol].slice(-1)[0], first = CT.prices[sec.symbol][0][1];
    const dl = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
    const markers = list.filter((t) => !/option|bond/i.test(t.assetType)).map((t) => ({ date: t.transactionDate, label: isBuy(t) ? 'K' : 'V', color: isBuy(t) ? '#13693a' : '#b03a1e' }));
    const changes = sec.classificationChanges.length ? `<ul class="vd-plain">${sec.classificationChanges.map((c) => `<li>${fd(c.date)}: ${esc(c.field)} „${esc(c.from)}“ → „${esc(c.to)}“</li>`).join('')}</ul>` : '<span class="vd-muted">keine seit Beginn der Aufzeichnung</span>';
    return backLink()
      + head(esc(sec.assetType), `${esc(sec.symbol)} <span class="vd-title-sub">${esc(sec.name)}</span>`, sec.sector ? `${esc(sec.sector)} · ${esc(sec.industry)}` : 'Ohne Sektor-Klassifikation (ETF)')
      + facts([['Schlusskurs', '$' + last[1].toFixed(2), fd(last[0])], ['Seit Jan. 2025', CT.fmtPct(last[1] / first - 1)], ['Trades', s.n, `${s.members.size} Abgeordnete`], ['Käufe / Verkäufe', buySellOf(s)]])
      + `<div class="vd-cols"><div>${section('Klassifikation', `<dl class="vd-dl">${dl('Sektor', sec.sector ? esc(sec.sector) : '–')}${dl('Industry', sec.industry ? esc(sec.industry) : '–')}
          ${dl('SIC', sec.sicCode ? `${esc(sec.sicCode)} · ${esc(sec.sicDescription)}` : '–')}${dl('Asset-Typ', esc(sec.assetType))}${dl('Änderungen', changes)}</dl>`)}</div>
        <div>${section('Kurs seit 2025 mit Trades', `<div class="vd-chart">${chart({ symbol: sec.symbol, from: CT.CONGRESS_START, to: CT.DATA_UNTIL, width: 520, height: 320, withSpy: sec.symbol !== 'SPY', markers })}</div>
          <p class="vd-legend"><span><i class="vd-ln"></i> ${esc(sec.symbol)}</span>${sec.symbol !== 'SPY' ? '<span><i class="vd-ln vd-ln-dash"></i> SPY</span>' : ''}<span class="vd-buy">| K = Kauf</span><span class="vd-sell">| V = Verkauf</span><span class="vd-muted">Marker am Handelsdatum, beide Linien ab Beginn normiert</span></p>`)}</div></div>`
      + section(`Trades aller Abgeordneten <span class="vd-count">${list.length}</span>`, list.length ? tradeTable(list, { cols: ['melde', 'handel', 'member', 'typ', 'betrag', 'rendite'] }) : emptyBox('Keine Trades', 'Für dieses Wertpapier wurde keine Meldung erfasst.'));
  }

  // ---------- Rahmen der ganzen Seiten ----------
  const PAGES = { trades: tradesPage, trade: tradePage, members: membersPage, member: memberPage, committees: committeesPage, committee: committeePage, security: securityPage };
  const NAV_OF = { trades: 'trades', trade: 'trades', security: 'trades', members: 'abgeordnete', member: 'abgeordnete', committees: 'ausschuesse', committee: 'ausschuesse' };
  function backLabel(route) {
    const id = route.id;
    switch (route.page) {
      case 'member': return M(id) ? 'Profil ' + M(id).name : 'Profil';
      case 'committee': return CM(id) ? shortCommittee(CM(id)) : 'Ausschuss';
      case 'security': return 'Wertpapier ' + id;
      case 'members': return 'Abgeordnete';
      case 'committees': return 'Ausschüsse';
      default: return 'Trades';
    }
  }
  function onPageClick(e) {
    const s = e.target.closest('[data-set]');
    if (s) { e.preventDefault(); const patch = {}; new URLSearchParams(s.dataset.set).forEach((v, k) => { patch[k] = v; }); setParams(patch); return; }
    const a = e.target.closest('[data-all]');
    if (a) { E.app.querySelectorAll('details.vd-grp').forEach((d) => { d.open = a.dataset.all === 'open'; }); return; }
    const row = e.target.closest('tr[data-href]');
    if (row && !e.target.closest('a, button, input')) location.hash = row.dataset.href;
  }
  function onPageChange(e) {
    const cb = e.target.closest('[data-facet-cb]');
    if (cb) { const fs = cb.closest('fieldset'); setParams({ [cb.dataset.facetCb]: [...fs.querySelectorAll('input:checked')].map((x) => x.value).join('|') }); return; }
    const p = e.target.closest('[data-param]');
    if (p) setParams({ [p.dataset.param]: p.value });
  }
  function onPageToggle(e) {
    const d = e.target;
    if (!d.matches) return;
    if (d.matches('.vd-facet')) { if (d.open) UI.openFacet = d.dataset.facet; else if (UI.openFacet === d.dataset.facet) UI.openFacet = null; }
    else if (d.matches('.vd-grp')) UI.groupOpen.set(d.dataset.gk, d.open);
  }
  function bindGlobals() {
    if (UI.globalsBound) return;
    UI.globalsBound = true;
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const d = document.querySelector('.vd-facet[open]');
      if (d) { d.open = false; d.querySelector('summary').focus(); }
    });
    document.addEventListener('click', (e) => {
      document.querySelectorAll('.vd-facet[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; });
    });
  }

  function render(root, route) {
    UI.root = root; ensureStyle(); bindGlobals();
    root.replaceChildren();
    const folder = folderOfRoute(route), key = route.page + '/' + (route.id || '');
    const scrollTop = key !== UI.lastKey; UI.lastKey = key;
    const app = document.createElement('div');
    app.className = 'vd-app ' + (folder ? 'vd-inbox' : 'vd-paged');
    app.innerHTML = '<nav class="vd-nav" aria-label="Bereiche"></nav>';
    root.appendChild(app);
    E.app = app; E.nav = app.firstElementChild;
    if (folder) {
      applyRoute(route); buildInboxShell(app); drawAll();
      document.title = 'Congresstracker · Posteingang';
    } else {
      drawNav(NAV_OF[route.page]);
      const page = PAGES[route.page];
      const html = page ? page(route) : notFoundPage('Seite', route.page || '');
      if (route.page !== 'trade') UI.back = { hash: location.hash || '#/start', label: backLabel(route) };
      app.insertAdjacentHTML('beforeend', `<main class="vd-page" id="vd-main"><div class="vd-doc vd-pagein">${html}</div></main>`);
      app.addEventListener('click', onPageClick);
      app.addEventListener('change', onPageChange);
      app.addEventListener('toggle', onPageToggle, true);
      if (UI.pendingFocus) { const el = app.querySelector(`[data-fk="${UI.pendingFocus}"]`); if (el) el.focus(); UI.pendingFocus = null; }
      const h1 = app.querySelector('h1'); document.title = 'Congresstracker · ' + (h1 ? h1.textContent.trim() : 'Seite');
      if (scrollTop) window.scrollTo(0, 0);
    }
  }

  // ---------- Styles ----------
  const CSS = `
html, body { margin: 0; background: #f4efe8; }
body { font: 15.5px/1.55 ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #2b2622; -webkit-font-smoothing: antialiased; font-variant-numeric: tabular-nums; }
.vd-app, .vd-app * { box-sizing: border-box; }
.vd-app { --bg: #f4efe8; --surf: #fffdf9; --surf2: #f9f5ee; --line: #e3dacb; --line2: #eee7db; --ink: #2b2622; --ink2: #524b43; --ink3: #6b6359;
  --acc: #1f5fd1; --acc-d: #174aa6; --acc-bg: #e8effc; --acc-bg2: #d4e2f8; --buy: #13693a; --sell: #b03a1e; --buy-bg: #e3f1e8; --sell-bg: #fbe8e0;
  --r: 10px; --rs: 8px; --sh: 0 1px 2px rgba(80, 58, 28, .08), 0 1px 3px rgba(80, 58, 28, .05);
  display: grid; color: var(--ink); }
.vd-paged { grid-template-columns: 236px minmax(0, 1fr); min-height: 100vh; }
.vd-inbox { grid-template-columns: 236px minmax(340px, 380px) minmax(0, 1fr); height: calc(100vh - 70px); min-width: 1000px; overflow: hidden; }
.vd-app a { color: inherit; }
.vd-app :focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; border-radius: 4px; }
.vd-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.vd-muted { color: var(--ink3); }
.vd-small { font-size: 13.5px; }
.vd-nowrap { white-space: nowrap; }
.vd-num { text-align: right !important; white-space: nowrap; }
.vd-bl { overflow-wrap: anywhere; }
.vd-r { text-align: right !important; }
.vd-app code { font: 13px ui-monospace, SFMono-Regular, Menlo, monospace; background: #eee6d9; padding: 1px 6px; border-radius: 5px; color: var(--ink2); }
/* Navigation (linke Spalte aus B, warm) */
.vd-nav { background: #ece4d6; border-right: 1px solid var(--line); padding: 20px 12px 90px; overflow-y: auto; min-height: 0; }
.vd-paged .vd-nav { position: sticky; top: 0; height: 100vh; align-self: start; }
.vd-brand { font-weight: 700; font-size: 18px; letter-spacing: -.01em; padding: 2px 12px 18px; color: var(--ink); }
.vd-brand small { display: block; font-weight: 400; font-size: 13.5px; color: var(--ink3); margin-top: 2px; letter-spacing: 0; }
.vd-nav-h { font-size: 12.5px; text-transform: uppercase; letter-spacing: .08em; color: var(--ink3); margin: 22px 12px 8px; font-weight: 650; }
.vd-folders { list-style: none; margin: 0; padding: 0; }
.vd-folder { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 9px 12px; margin-bottom: 2px; border-radius: var(--rs); text-decoration: none; color: var(--ink2); font-weight: 500; transition: background .12s; }
.vd-folder:hover { background: #e3d9c8; color: var(--ink); }
.vd-folder[aria-current] { background: var(--surf); color: var(--acc-d); font-weight: 650; box-shadow: var(--sh), inset 3px 0 0 var(--acc); }
.vd-saved .vd-folder { padding: 7px 12px; font-size: 15px; }
.vd-badge { background: var(--acc-bg2); color: var(--acc-d); border-radius: 999px; min-width: 24px; padding: 0 8px; font-size: 13.5px; font-weight: 650; text-align: center; }
.vd-badge-warn { background: #f4dfae; color: #6a4300; }
.vd-nav-note { font-size: 13px; color: var(--ink3); margin: 10px 12px; }
/* Posteingang: Liste */
.vd-nav, .vd-list, .vd-pane { min-height: 0; }
.vd-pane, .vd-items { scrollbar-width: thin; scrollbar-color: #cfc4b2 transparent; }
.vd-list { display: flex; flex-direction: column; overflow: hidden; border-right: 1px solid var(--line); background: var(--surf); }
.vd-list-head { padding: 20px 20px 8px; }
.vd-list-head h2 { margin: 0; font-size: 22px; letter-spacing: -.015em; }
.vd-hrow { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 2px 12px; margin-top: 2px; }
.vd-hrow p { margin: 0; font-size: 14px; }
.vd-text-btn { all: unset; cursor: pointer; font-size: 14px; font-weight: 600; color: var(--acc); white-space: nowrap; padding: 2px 6px; border-radius: 6px; }
.vd-text-btn:hover:not(:disabled) { background: var(--acc-bg); }
.vd-text-btn:disabled { color: #9a9288; cursor: default; font-weight: 400; }
.vd-text-btn:focus-visible { outline: 2px solid var(--acc); }
.vd-btn { font: inherit; font-size: 14.5px; font-weight: 550; padding: 7px 14px; border: 1px solid #cfc5b5; border-radius: var(--rs); background: var(--surf); color: var(--ink); cursor: pointer; text-decoration: none; display: inline-block; white-space: nowrap; box-shadow: var(--sh); transition: background .12s, border-color .12s; }
.vd-btn:hover { background: #f3eee5; border-color: #b9ad9a; }
.vd-btn-s { font-size: 13.5px; padding: 3px 10px; box-shadow: none; }
.vd-filterbar { padding: 6px 20px 10px; }
.vd-fb-row { display: flex; gap: 8px; }
.vd-input { flex: 1; min-width: 0; font: inherit; font-size: 15px; padding: 8px 12px; border: 1px solid #cfc5b5; border-radius: var(--rs); background: var(--surf2); color: var(--ink); }
.vd-input:focus { background: #fff; outline: 2px solid var(--acc); outline-offset: -1px; }
.vd-fp { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 10px; padding: 14px; background: var(--surf2); border: 1px solid var(--line); border-radius: var(--r); }
.vd-fp[hidden] { display: none; }
.vd-fld { display: flex; flex-direction: column; gap: 3px; font-size: 13.5px; color: var(--ink3); min-width: 0; }
.vd-fld select { font: inherit; font-size: 15px; padding: 6px 6px; border: 1px solid #cfc5b5; border-radius: 6px; background: #fff; color: var(--ink); min-width: 0; width: 100%; }
.vd-fld:nth-child(6) { grid-column: 1 / -1; }
.vd-fp-reset { grid-column: 1 / -1; justify-self: start; }
.vd-chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 20px; }
.vd-chips:not(:empty) { padding-bottom: 10px; }
.vd-chips[hidden], .vd-filterbar[hidden] { display: none; }
.vd-chip { display: inline-flex; align-items: center; gap: 2px; background: var(--acc-bg); color: var(--acc-d); border-radius: 999px; padding: 2px 5px 2px 12px; font-size: 13.5px; font-weight: 550; }
.vd-chip button { all: unset; cursor: pointer; padding: 0 7px; font-size: 17px; line-height: 1.2; border-radius: 999px; }
.vd-chip button:hover { background: var(--acc-bg2); }
.vd-chip button:focus-visible { outline: 2px solid var(--acc); }
.vd-items { flex: 1; min-height: 0; overflow-y: auto; position: relative; border-top: 1px solid var(--line); }
.vd-ul { list-style: none; margin: 0; padding: 0; }
.vd-group { position: sticky; top: 0; z-index: 1; background: rgba(255, 253, 249, .96); backdrop-filter: blur(4px); border-bottom: 1px solid var(--line2); }
.vd-group h3 { margin: 0; padding: 9px 20px 7px; font-size: 12.5px; text-transform: uppercase; letter-spacing: .07em; color: var(--ink3); font-weight: 650; }
.vd-card { display: block; position: relative; margin: 3px 8px; padding: 12px 14px 12px 30px; border-radius: var(--rs); text-decoration: none; transition: background .1s; }
.vd-card:hover { background: #f6f1e8; }
.vd-card.vd-sel { background: var(--acc-bg); box-shadow: inset 3px 0 0 var(--acc); }
.vd-dot { position: absolute; left: 12px; top: 19px; width: 9px; height: 9px; border-radius: 50%; }
.vd-dot-on { background: var(--acc); }
.vd-c-top { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.vd-name { font-weight: 550; font-size: 16px; letter-spacing: -.005em; }
.vd-unread .vd-name { font-weight: 700; }
.vd-c-mid { display: block; font-size: 14px; color: var(--ink2); margin-top: 2px; }
.vd-ticks { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
.vd-tk { font-size: 13.5px; font-weight: 600; padding: 1px 8px; border-radius: 6px; white-space: nowrap; letter-spacing: .01em; }
.vd-tk.vd-buy { background: var(--buy-bg); color: var(--buy); } .vd-tk.vd-sell { background: var(--sell-bg); color: var(--sell); }
.vd-more { font-size: 13.5px; color: var(--ink3); padding: 0 3px; }
.vd-buy { color: var(--buy); } .vd-sell { color: var(--sell); }
.vd-party { color: var(--pc); font-size: 14px; font-weight: 650; white-space: nowrap; }
.vd-chamber { font-size: 12.5px; color: var(--ink3); background: #efe8db; border-radius: 6px; padding: 1px 7px; white-space: nowrap; font-weight: 550; }
.vd-empty { padding: 40px 24px; text-align: center; color: var(--ink2); }
.vd-empty p { margin: 8px 0 14px; }
.vd-empty-ic { display: inline-grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; background: var(--acc-bg); color: var(--acc); font-size: 22px; }
.vd-kbd-hint { margin: 0; padding: 16px 20px 22px; font-size: 13.5px; color: #8b8378; text-align: center; }
.vd-sev { font-size: 13.5px; font-weight: 700; white-space: nowrap; }
.vd-sev-err { color: #b42318; } .vd-sev-warn { color: #8a5200; } .vd-sev-info { color: var(--acc-d); }
/* Lesebereich und ganze Seiten: gemeinsame Dokument-Typografie */
.vd-pane { background: var(--bg); overflow-y: auto; }
.vd-crumbs { display: flex; align-items: center; gap: 12px; padding: 10px 32px; background: rgba(244, 239, 232, .96); backdrop-filter: blur(4px); border-bottom: 1px solid var(--line); position: sticky; top: 0; z-index: 2; font-size: 14.5px; }
.vd-crumbs ol { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 4px; min-width: 0; }
.vd-crumbs li + li::before { content: '›'; margin-right: 6px; color: #8b8378; }
.vd-crumb { all: unset; cursor: pointer; color: var(--acc); border-radius: 3px; }
.vd-crumb:hover { text-decoration: underline; }
.vd-crumb:focus-visible { outline: 2px solid var(--acc); }
.vd-article { padding: 32px 32px 64px; max-width: 980px; }
.vd-article .vd-table th, .vd-article .vd-table td { padding: 10px 9px; }
.vd-article .vd-table thead th { white-space: normal; vertical-align: bottom; }
.vd-article .vd-facts dd { font-size: 22px; }
.vd-page { min-width: 0; padding: 36px 40px 120px; }
.vd-pagein { max-width: 1360px; }
.vd-back { margin: 0 0 16px; font-size: 14.5px; }
.vd-ph { margin-bottom: 24px; }
.vd-ph-lead { display: flex; gap: 18px; align-items: flex-start; }
.vd-avatar { flex: none; display: inline-grid; place-items: center; width: 56px; height: 56px; border-radius: 50%; font-weight: 700; font-size: 18px; color: var(--pc); background: color-mix(in srgb, var(--pc) 11%, var(--surf)); border: 1.5px solid color-mix(in srgb, var(--pc) 40%, var(--surf)); letter-spacing: .02em; }
.vd-kicker { margin: 0; font-size: 13px; text-transform: uppercase; letter-spacing: .07em; color: var(--ink3); font-weight: 650; }
.vd-doc h1 { margin: 4px 0 8px; font-size: 30px; line-height: 1.2; letter-spacing: -.02em; font-weight: 700; }
.vd-title-sub { font-size: 19px; font-weight: 500; color: var(--ink2); letter-spacing: 0; }
.vd-sub { margin: 0; color: var(--ink2); font-size: 16px; }
.vd-actions { margin: 16px 0 0; display: flex; gap: 8px; flex-wrap: wrap; }
.vd-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 1px; margin: 0; background: var(--line); border: 1px solid var(--line); border-radius: var(--r); overflow: hidden; box-shadow: var(--sh); }
.vd-facts > div { background: var(--surf); padding: 14px 18px; }
.vd-facts dt { font-size: 14px; color: var(--ink3); font-weight: 500; }
.vd-facts dd { margin: 2px 0 0; font-size: 24px; font-weight: 650; letter-spacing: -.015em; line-height: 1.25; }
.vd-facts small { display: block; font-size: 13.5px; color: var(--ink3); margin-top: 2px; }
.vd-sec { margin-top: 36px; }
.vd-sec h2 { font-size: 20px; color: var(--ink); margin: 0 0 12px; font-weight: 650; letter-spacing: -.01em; }
.vd-count { font-size: 15px; font-weight: 400; color: var(--ink3); margin-left: 8px; letter-spacing: 0; }
.vd-link, .vd-ext, .vd-datelink { color: var(--acc); text-decoration: underline; text-decoration-color: #a9c1ee; text-underline-offset: 3px; }
.vd-link:hover, .vd-ext:hover, .vd-datelink:hover { color: var(--acc-d); text-decoration-color: currentColor; }
.vd-ext { display: inline-block; font-weight: 500; }
.vd-actions .vd-ext { padding: 7px 14px; border: 1px solid #cfc5b5; border-radius: var(--rs); text-decoration: none; color: var(--ink); background: var(--surf); box-shadow: var(--sh); font-weight: 550; font-size: 14.5px; }
.vd-actions .vd-ext:hover { background: #f3eee5; }
.vd-actions .vd-btn { color: var(--ink); }
.vd-app a.vd-ent { color: var(--ink); font-weight: 600; text-decoration: none; }
.vd-app a.vd-ent:hover { color: var(--acc); text-decoration: underline; text-underline-offset: 3px; }
.vd-app a.vd-datelink { text-decoration: none; color: var(--ink); font-weight: 550; }
.vd-app a.vd-datelink:hover { color: var(--acc); text-decoration: underline; }
.vd-newtag { background: var(--acc); color: #fff; border-radius: 6px; padding: 1px 7px; font-size: 12.5px; font-weight: 650; letter-spacing: 0; text-transform: none; white-space: nowrap; }
.vd-type { font-weight: 650; white-space: nowrap; }
.vd-plain { list-style: none; margin: 0; padding: 0; }
.vd-plain li { padding: 7px 0; border-bottom: 1px solid var(--line2); }
.vd-plain li:last-child { border-bottom: 0; }
.vd-role { font-size: 13.5px; background: #efe8db; border-radius: 6px; padding: 1px 8px; margin-left: 4px; font-weight: 550; }
.vd-rel { margin: 0 0 4px; }
.vd-rel li { border: 0; }
.vd-details > summary { list-style: none; cursor: pointer; border-radius: 4px; }
.vd-details > summary::-webkit-details-marker { display: none; }
.vd-details > summary h2 { display: inline-block; margin: 0 0 12px; font-size: 20px; }
.vd-details > summary h2::before { content: '▾'; margin-right: 8px; color: var(--ink3); }
.vd-details:not([open]) > summary h2::before { content: '▸'; }
.vd-dl, .vd-surface, .vd-chart { background: var(--surf); border: 1px solid var(--line); border-radius: var(--r); box-shadow: var(--sh); }
.vd-surface { padding: 20px 24px; }
.vd-dl { display: grid; grid-template-columns: minmax(180px, 270px) 1fr; margin: 0; padding: 6px 22px; }
.vd-dl dt, .vd-dl dd { margin: 0; padding: 9px 0; border-bottom: 1px solid var(--line2); overflow-wrap: anywhere; }
.vd-dl dt:nth-last-of-type(1), .vd-dl dd:nth-last-of-type(1) { border-bottom: 0; }
.vd-dl dt { color: var(--ink2); padding-right: 14px; }
.vd-dl code { font-size: 12.5px; margin-left: 2px; }
.vd-id { font-size: 13px; }
.vd-struct { display: grid; grid-template-columns: 170px 1fr; gap: 6px 16px; margin: 0; }
.vd-struct dt { color: var(--ink3); padding-top: 7px; } .vd-struct dd { margin: 0; } .vd-struct .vd-plain li:first-child { padding-top: 7px; }
/* Tabellen: ein Stil für alle Bereiche */
.vd-scroll { overflow-x: auto; background: var(--surf); border: 1px solid var(--line); border-radius: var(--r); box-shadow: var(--sh); }
.vd-table { width: 100%; border-collapse: collapse; font-size: 15px; }
.vd-table th, .vd-table td { text-align: left; padding: 11px 14px; border-bottom: 1px solid var(--line2); vertical-align: middle; line-height: 1.4; }
.vd-table thead th { font-size: 13.5px; color: var(--ink3); font-weight: 650; background: var(--surf2); border-bottom: 1px solid var(--line); white-space: nowrap; padding-top: 10px; padding-bottom: 10px; }
.vd-table tbody th { font-weight: 500; }
.vd-table tbody tr:last-child td, .vd-table tbody tr:last-child th { border-bottom: 0; }
.vd-table th.vd-r, .vd-table td.vd-r { text-align: right; }
.vd-rows tbody tr[data-href], .vd-rows tbody tr[data-open] { cursor: pointer; }
.vd-rows tbody tr:hover { background: #f8f3ea; }
.vd-rows tbody tr[data-href]:hover td:first-child, .vd-rows tbody tr[data-open]:hover td:first-child { box-shadow: inset 3px 0 0 var(--acc); }
.vd-table tr.vd-cur { background: var(--acc-bg); }
.vd-sortlink { color: var(--ink3); text-decoration: none; }
.vd-table thead th[aria-sort="ascending"] .vd-sortlink, .vd-table thead th[aria-sort="descending"] .vd-sortlink { color: var(--acc-d); }
.vd-sortlink:hover { color: var(--ink); text-decoration: underline; }
.vd-pos { color: var(--buy); } .vd-neg { color: var(--sell); }
.vd-ended td { color: var(--ink3); }
.vd-corrrow { background: #fff6dc; }
.vd-sub-cell { padding-left: 40px !important; }
.vd-src { font-size: 13px; background: #efe8db; border-radius: 6px; padding: 1px 8px; font-weight: 550; white-space: nowrap; }
.vd-src-k { background: #fbe7b0; color: #5e3d00; font-weight: 650; }
.vd-tag { display: inline-block; margin-left: 6px; padding: 0 7px; border-radius: 6px; background: #efe8db; color: var(--ink2); font-size: 12.5px; font-weight: 600; }
.vd-sym { font-weight: 700; color: var(--ink); margin-right: 4px; }
.vd-app a.vd-sym { text-decoration: none; } .vd-app a.vd-sym:hover { color: var(--acc); text-decoration: underline; }
.vd-nosym { color: var(--sell); font-weight: 600; }
.vd-cut { display: inline-block; max-width: 10em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; vertical-align: bottom; }
.vd-cms { margin-top: 4px; }
.vd-cm { display: inline-block; font-size: 12.5px; background: #efe8db; color: var(--ink2); border-radius: 6px; padding: 0 6px; margin: 0 4px 3px 0; white-space: nowrap; }
.vd-cm i { color: var(--ink3); font-style: normal; font-weight: 650; }
.vd-note { margin: 10px 0 0; font-size: 13.5px; }
.vd-note-top { margin: 0 0 10px; }
.vd-more-link { margin: 10px 4px 0; font-size: 14.5px; }
.vd-chart { padding: 14px 16px 10px; }
.vd-chart svg { display: block; width: 100%; max-width: 100% !important; height: auto; overflow: visible; }
.vd-legend { display: flex; flex-wrap: wrap; gap: 4px 18px; font-size: 13.5px; margin: 10px 2px 0; color: var(--ink2); }
.vd-ln { display: inline-block; width: 22px; height: 0; border-top: 2.5px solid var(--acc); vertical-align: middle; }
.vd-ln-dash { border-top: 2px dashed #a89e90; }
.vd-ret { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.vd-rt { border: 1px solid var(--line); border-radius: var(--r); padding: 12px 14px; background: var(--surf); box-shadow: var(--sh); }
.vd-rt h3 { margin: 0 0 8px; font-size: 15px; font-weight: 650; display: flex; flex-direction: column; }
.vd-rt h3 small { font-weight: 400; color: var(--ink3); font-size: 13px; }
.vd-rt > div { display: flex; justify-content: space-between; align-items: baseline; font-size: 14.5px; padding: 2px 0; color: var(--ink2); }
.vd-rt .vd-diff { margin-top: 6px; padding-top: 7px; border-top: 1px solid var(--line); color: var(--ink); }
.vd-rt .vd-diff b { font-size: 17px; }
.vd-rt-open { border-style: dashed; background: var(--surf2); box-shadow: none; }
.vd-open { margin: 10px 0 14px; text-align: center; }
.vd-callout { margin: 0; padding: 14px 18px; background: #f7edd8; border: 1px solid #ecdcb8; border-radius: var(--rs); color: #4f3b12; }
.vd-text { font-size: 16px; margin: 18px 0 0; max-width: 64ch; }
.vd-ok { color: var(--buy); font-weight: 600; }
.vd-bars { list-style: none; margin: 0; padding: 0; }
.vd-bars li { display: grid; grid-template-columns: minmax(120px, 170px) 1fr minmax(120px, auto); gap: 14px; align-items: center; padding: 6px 0; }
.vd-bar { background: #eee6d9; border-radius: 5px; height: 10px; }
.vd-bar i { display: block; height: 100%; background: var(--acc); border-radius: 5px; }
.vd-bn { text-align: right; white-space: nowrap; }
.vd-bars-c li { grid-template-columns: minmax(110px, 150px) 1fr 108px; }
.vd-mrow { display: grid; grid-template-columns: 120px 90px 1fr; gap: 12px; align-items: center; text-decoration: none; padding: 9px 12px; margin: 0 -12px; border-radius: var(--rs); }
.vd-mrow:hover { background: #f1ebe0; }
.vd-md { font-weight: 600; }
.vd-mlist li { border: 0; padding: 0; }
.vd-pane-empty { text-align: center; padding: 90px 20px; }
.vd-pane-empty h1 { font-size: 20px; margin: 14px 0 4px; }
.vd-cols { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); gap: 32px; align-items: start; }
.vd-cols-prof { grid-template-columns: minmax(0, .85fr) minmax(0, 1.15fr); }
.vd-cols > div > .vd-sec:first-child, .vd-cols > .vd-sec { margin-top: 36px; }
.vd-emptybox { text-align: center; padding: 40px 24px; background: var(--surf); border: 1px dashed #cfc5b5; border-radius: var(--r); }
.vd-emptybox h3 { font-size: 17px; margin: 10px 0 4px; }
.vd-emptybox p { margin: 0 auto 14px; max-width: 54ch; color: var(--ink2); }
/* Unterreiter */
.vd-subtabs { border-bottom: 1px solid var(--line); margin: 28px 0 0; }
.vd-subtabs ul { display: flex; gap: 4px; margin: 0; padding: 0; list-style: none; }
.vd-subtabs a { display: flex; gap: 8px; align-items: center; padding: 11px 16px; color: var(--ink2); font-weight: 550; font-size: 16px; border-bottom: 3px solid transparent; margin-bottom: -1px; text-decoration: none; }
.vd-subtabs a:hover { color: var(--ink); background: rgba(255, 253, 249, .7); border-radius: 6px 6px 0 0; }
.vd-subtabs a[aria-current="page"] { color: var(--acc-d); border-bottom-color: var(--acc); font-weight: 700; }
.vd-n { font-variant-numeric: tabular-nums; color: var(--ink3); font-size: 13.5px; font-weight: 650; }
.vd-subtabs a[aria-current="page"] .vd-n { color: var(--acc); }
.vd-subbody > .vd-sec:first-child, .vd-subbody > .vd-toolbar:first-child { margin-top: 24px; }
/* Trades: Filterleiste, Gruppen */
.vd-box { background: var(--surf); border: 1px solid var(--line); border-radius: var(--r); box-shadow: var(--sh); }
.vd-fbar { padding: 16px 20px; margin-bottom: 8px; }
.vd-facets { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.vd-facet { position: relative; }
.vd-facet > summary, .vd-toggle { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; gap: 7px; padding: 7px 14px; border: 1px solid #cfc5b5; border-radius: 999px; background: var(--surf); color: var(--ink); font-size: 15px; font-weight: 550; white-space: nowrap; }
.vd-facet > summary::after { content: '▾'; font-size: 11px; color: var(--ink3); }
.vd-facet > summary::-webkit-details-marker { display: none; }
.vd-facet > summary:hover, .vd-toggle:hover { background: #f3eee5; border-color: #b9ad9a; }
.vd-facet > summary[data-on], .vd-toggle[aria-pressed=true] { background: var(--acc); color: #fff; border-color: var(--acc); }
.vd-facet > summary[data-on]:hover, .vd-toggle[aria-pressed=true]:hover { background: var(--acc-d); }
.vd-facet > summary[data-on]::after { color: #d5e3fb; }
.vd-facet > summary[data-on] b { background: #fff; color: var(--acc-d); border-radius: 999px; padding: 0 7px; font-size: 13px; }
.vd-facet > summary:focus-visible, .vd-toggle:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
.vd-toggle[aria-pressed=true] .vd-n { color: #d5e3fb; }
.vd-fpanel { position: absolute; z-index: 30; top: calc(100% + 8px); left: 0; min-width: 290px; max-width: 440px; max-height: 360px; overflow: auto; margin: 0; border: 1px solid #cfc5b5; border-radius: var(--r); background: var(--surf); padding: 8px; box-shadow: 0 16px 40px rgba(70, 48, 20, .22); }
.vd-opt { display: flex; align-items: center; gap: 12px; padding: 8px 12px; border-radius: 6px; cursor: pointer; }
.vd-opt:hover { background: #f3eee5; }
.vd-opt input { accent-color: var(--acc); margin: 0; width: 17px; height: 17px; }
.vd-opt span:nth-child(2) { flex: 1; }
.vd-opt:has(input:focus-visible) { outline: 2px solid var(--acc); }
.vd-zero { color: var(--ink3); }
.vd-period { display: flex; flex-direction: column; gap: 14px; padding: 16px; min-width: 340px; }
.vd-period label { display: flex; flex-direction: column; gap: 4px; font-size: 13.5px; color: var(--ink2); font-weight: 600; flex: 1; }
.vd-period-row { display: flex; gap: 10px; flex-wrap: wrap; }
.vd-period select, .vd-period input { font: inherit; font-size: 15px; padding: 7px 9px; border: 1px solid #cfc5b5; border-radius: 6px; background: #fff; color: var(--ink); }
.vd-filter-foot { display: flex; justify-content: space-between; align-items: center; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--line2); color: var(--ink2); }
.vd-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; margin: 16px 0; }
.vd-seg-ctl { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 2px; padding: 4px; background: #e9e1d3; border-radius: 10px; }
.vd-seg-l { padding: 0 10px 0 8px; font-size: 13.5px; color: var(--ink2); font-weight: 650; }
.vd-seg-ctl button { all: unset; cursor: pointer; padding: 6px 14px; border-radius: 7px; font-size: 14.5px; color: var(--ink2); font-weight: 550; }
.vd-seg-ctl button:hover { background: rgba(255, 253, 249, .6); }
.vd-seg-ctl button[aria-pressed=true] { background: var(--surf); color: var(--acc-d); box-shadow: var(--sh); font-weight: 700; }
.vd-seg-ctl button:focus-visible { outline: 2px solid var(--acc); }
.vd-grp { background: var(--surf); border: 1px solid var(--line); border-radius: var(--r); margin-bottom: 10px; overflow: hidden; box-shadow: var(--sh); }
.vd-grp > summary { list-style: none; cursor: pointer; display: grid; grid-template-columns: 20px minmax(240px, 1.6fr) 110px 120px 190px auto; align-items: center; gap: 14px; padding: 13px 20px; }
.vd-grp > summary::-webkit-details-marker { display: none; }
.vd-grp > summary:hover { background: #f8f3ea; }
.vd-grp[open] > summary { border-bottom: 1px solid var(--line); background: var(--surf2); }
.vd-grp .vd-scroll { border: 0; border-radius: 0; box-shadow: none; }
.vd-chev { display: grid; place-items: center; width: 20px; height: 20px; color: var(--ink3); font-size: 20px; line-height: 1; transition: transform .12s; }
.vd-grp[open] .vd-chev { transform: rotate(90deg); }
.vd-g-title { display: flex; align-items: center; gap: 10px; font-weight: 650; min-width: 0; }
.vd-g-title > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vd-g-open { justify-self: end; font-size: 14px; font-weight: 600; color: var(--acc); text-decoration: none; }
.vd-g-open:hover { text-decoration: underline; }
.vd-group-tools { display: flex; justify-content: flex-end; align-items: center; gap: 12px; margin: -4px 0 10px; font-size: 14px; }
.vd-group-tools .vd-muted { margin-right: auto; }
/* Zeitstrahl der Mitgliedschaften */
.vd-tl-wrap { padding: 20px 24px 22px; }
.vd-tl { --lab: 270px; font-variant-numeric: tabular-nums; }
.vd-tl-axis { position: relative; height: 26px; margin-left: var(--lab); }
.vd-tl-axis span { position: absolute; bottom: 2px; padding-left: 6px; font-size: 13px; color: var(--ink3); white-space: nowrap; }
.vd-tl-rows { position: relative; padding-bottom: 34px; border-top: 1px solid var(--line); }
.vd-tl-grid { position: absolute; left: var(--lab); right: 0; top: 0; bottom: 0; pointer-events: none; }
.vd-tl-grid i { position: absolute; top: 0; bottom: 34px; width: 1px; background: var(--line2); }
.vd-tl-grid u { position: absolute; top: 0; bottom: 34px; width: 0; border-left: 2px dashed #9a8f80; z-index: 2; text-decoration: none; }
.vd-tl-grid u b { position: absolute; bottom: -28px; left: 0; transform: translateX(-50%); font-size: 13px; font-weight: 650; color: var(--ink2); background: var(--surf); padding: 0 6px; white-space: nowrap; }
.vd-tl-row { display: grid; grid-template-columns: var(--lab) minmax(0, 1fr); align-items: center; min-height: 44px; border-bottom: 1px solid var(--line2); }
.vd-tl-row:last-of-type { border-bottom: 0; }
.vd-tl-label { padding-right: 16px; min-width: 0; font-weight: 550; }
.vd-tl-a { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ink); text-decoration: none; }
.vd-tl-a:hover { color: var(--acc); text-decoration: underline; }
.vd-tl-sub { padding-left: 14px; font-weight: 450; }
.vd-tl-track { position: relative; height: 30px; }
.vd-s { position: absolute; top: 2px; height: 26px; min-width: 6px; border-radius: 6px; display: flex; align-items: center; padding: 0 8px; font-size: 13px; font-weight: 650; overflow: hidden; white-space: nowrap; z-index: 1; box-shadow: 0 0 0 1px var(--surf); }
.vd-s-t { overflow: hidden; text-overflow: ellipsis; }
.vd-s.vd-open::after { content: '▸'; margin-left: auto; padding-left: 8px; opacity: .75; }
.vd-corr { background-image: repeating-linear-gradient(135deg, rgba(255, 255, 255, .16) 0 4px, transparent 4px 8px) !important; outline: 2px dashed #f2b84b; outline-offset: -3px; z-index: 2; }
.vd-tl-legend { display: flex; flex-wrap: wrap; gap: 8px 22px; margin: 16px 0 0; font-size: 13.5px; color: var(--ink2); }
.vd-tl-legend span { display: flex; align-items: center; gap: 7px; }
.vd-tl-legend i { display: inline-block; width: 20px; height: 13px; border-radius: 4px; }
.vd-tl-notes { list-style: none; margin: 14px 0 0; padding: 12px 16px; background: #fbf1d8; border-radius: var(--rs); font-size: 14.5px; color: #4f3b12; }
.vd-tl-notes li + li { margin-top: 4px; }
.vd-corr-key { border: 2px dashed #e29a1a; }
.vd-rl-chair { background: #0f2a5c; color: #fff; } .vd-rl-vice_chair { background: #0b5f5a; color: #fff; } .vd-rl-ranking_member { background: #8a3c05; color: #fff; }
.vd-rl-ex_officio { background: #57534e; color: #fff; } .vd-rl-member { background: #d5def0; color: var(--ink); }
.vd-rolechip { display: inline-block; padding: 2px 10px; border-radius: 6px; font-size: 13.5px; font-weight: 650; white-space: nowrap; }
@media (max-width: 1399px) {
  .vd-paged { grid-template-columns: 220px minmax(0, 1fr); } .vd-inbox { grid-template-columns: 220px 340px minmax(0, 1fr); }
  .vd-page { padding: 32px 32px 120px; } .vd-article { padding: 28px 28px 56px; } .vd-crumbs { padding: 10px 28px; }
  .vd-table th, .vd-table td { padding: 10px 11px; } .vd-cut { max-width: 7em; }
}
@media (max-width: 1279px) {
  .vd-dl { grid-template-columns: 190px 1fr; } .vd-ret { grid-template-columns: repeat(2, 1fr); } .vd-article { padding: 24px 24px 48px; }
  .vd-cols { grid-template-columns: 1fr; gap: 0; } .vd-grp > summary { grid-template-columns: 20px 1fr auto; } .vd-g-sum:nth-of-type(n+2) { display: none; }
}
@media (prefers-reduced-motion: reduce) { .vd-chev { transition: none; } }
`;

  window.VARIANTS.D = { name: 'Mischung', render };
})();
