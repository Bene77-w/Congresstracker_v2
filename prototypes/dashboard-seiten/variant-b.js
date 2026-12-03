// PROTOTYP, Wegwerf-Code. Variante B „Posteingang“ (#6, Seiten des Dashboards).
// Mail-Client mit drei Spalten (Ordner | Liste | Lesebereich). Einheit ist die PTR-Meldung.
// Links im Lesebereich öffnen das Ziel im Lesebereich (Brotkrumen/Zurück-Stapel), die Liste bleibt stehen.
// Zustand: Modulvariable S (gelesen, Filter, Stapel); Auswahl und Filter zusätzlich im Hash-Query.
(function () {
  'use strict';
  const CT = window.CT;
  const esc = CT.esc;
  window.VARIANTS = window.VARIANTS || {};

  // ---------- Zustand ----------
  const S = { folder: 'neu', sel: null, stack: [], read: new Set(), F: {}, filterOpen: false, scroll: 0, pendingFocus: false };
  const E = {}; // DOM-Referenzen der aktuellen Ansicht
  const FKEYS = ['chamber', 'party', 'type', 'min', 'sector', 'committee', 'q'];
  const FOLDERS = ['neu', 'alle', 'abgeordnete', 'ausschuesse', 'meldungen'];
  const FILING_INDEX = new Map(CT.filings.map((f, i) => [f.link, i]));
  const CHAMBER = { house: 'House', senate: 'Senate', joint: 'Joint' };
  const PARTY = { D: 'Demokraten', R: 'Republikaner', I: 'Unabhängig' };
  const SEV = { fehler: ['Fehler', 'vb-sev-err', '✖'], warnung: ['Warnung', 'vb-sev-warn', '◆'], info: ['Info', 'vb-sev-info', '●'] };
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
  const pctClass = (x) => x === null || x === undefined ? '' : x >= 0 ? 'vb-pos' : 'vb-neg';

  const partyTag = (m) => `<span class="vb-party" style="--pc:${CT.partyColor(m.party)}"><b>${m.party}</b>-${esc(m.district)}</span>`;
  const typeTag = (t) => `<span class="vb-type ${isBuy(t) ? 'vb-buy' : 'vb-sell'}"><span aria-hidden="true">${isBuy(t) ? '▲' : '▼'}</span> ${esc(CT.typeLabel(t.type))}</span>`;
  const tickLabel = (t) => t.symbol || (t.assetDescription.length > 14 ? t.assetDescription.slice(0, 13) + '…' : t.assetDescription);
  const tickChip = (t) => `<span class="vb-tk ${isBuy(t) ? 'vb-buy' : 'vb-sell'}"><span aria-hidden="true">${isBuy(t) ? '▲' : '▼'}</span><span class="vb-sr">${isBuy(t) ? 'Kauf' : 'Verkauf'} </span>${esc(tickLabel(t))}</span>`;
  const extLink = (url, label) => `<a class="vb-ext" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label} <span aria-hidden="true">↗</span></a>`;
  const lnk = (kind, id, label) => `<a class="vb-link" href="${hrefFor(kind, id)}" data-open="${kind}:${esc(id)}">${label}</a>`;
  const roleLabel = (r) => CT.ROLE_LABEL[r] || r;
  const levelLabel = (c) => c.level === 'main' ? 'Hauptausschuss' : 'Unterausschuss';
  const wdateGroup = (d) => d === CT.TODAY ? `Heute · ${CT.fmtDate(d)}` : d === CT.addDays(CT.TODAY, -1) ? `Gestern · ${CT.fmtDate(d)}` : CT.fmtDate(d);

  // ---------- Routen ----------
  function filterParams(p) { FKEYS.forEach((k) => { if (S.F[k]) p.set(k, S.F[k]); }); }
  function hrefFor(kind, id, folder = S.folder) {
    const p = new URLSearchParams(); let path;
    const natural = { filing: folder === 'neu' ? 'neu' : 'alle', trade: 'alle', member: 'abgeordnete', committee: 'ausschuesse', security: 'alle', report: 'meldungen' }[kind];
    switch (kind) {
      case 'filing': path = folder === 'neu' ? 'start' : 'trades'; p.set('filing', id); break;
      case 'trade': path = 'trade/' + id; break;
      case 'member': path = 'member/' + id; break;
      case 'committee': path = 'committee/' + encodeURIComponent(id); break;
      case 'security': path = 'security/' + encodeURIComponent(id); break;
      default: path = 'meldungen'; p.set('r', id);
    }
    if (folder !== natural) p.set('f', folder);
    filterParams(p);
    const q = p.toString();
    return '#/' + path + (q ? '?' + q : '');
  }
  function currentHash() {
    if (S.sel) return hrefFor(S.sel.kind, S.sel.id);
    const p = new URLSearchParams(); filterParams(p); const q = p.toString();
    return '#/' + { neu: 'start', alle: 'trades', abgeordnete: 'members', ausschuesse: 'committees', meldungen: 'meldungen' }[S.folder] + (q ? '?' + q : '');
  }
  const syncHash = () => history.replaceState(null, '', currentHash());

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
  const sortedMembers = () => CT.members.slice().sort((a, b) => a.lastName.localeCompare(b.lastName));
  const committeeOrder = () => {
    const out = [];
    for (const ch of ['house', 'senate', 'joint']) for (const c of CT.committees.filter((x) => x.chamber === ch && !x.parent)) out.push(c, ...CT.subcommitteesOf(c.code));
    return out;
  };
  const sortedReports = () => CT.reports.slice().sort((a, b) => (a.status === 'offen' ? 0 : 1) - (b.status === 'offen' ? 0 : 1) || b.date.localeCompare(a.date));
  function firstOf(folder) {
    if (folder === 'neu' || folder === 'alle') { const r = filteredFilings(folder)[0]; return r ? { kind: 'filing', id: r.i } : null; }
    if (folder === 'abgeordnete') return { kind: 'member', id: sortedMembers()[0].bioguide };
    if (folder === 'ausschuesse') return { kind: 'committee', id: committeeOrder()[0].code };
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
    if (page === 'start' || page === 'trades' || FKEYS.some((k) => params.has(k))) {
      S.F = {}; FKEYS.forEach((k) => { if (params.get(k)) S.F[k] = params.get(k); });
    }
    const fp = FOLDERS.includes(params.get('f')) ? params.get('f') : null;
    const prev = S.folder; let folder, sel = null, explicit = false;
    switch (page) {
      case 'trade': folder = fp || 'alle'; sel = { kind: 'trade', id }; explicit = true; break;
      case 'members': folder = 'abgeordnete'; break;
      case 'member': folder = fp || 'abgeordnete'; sel = { kind: 'member', id }; break;
      case 'committees': folder = 'ausschuesse'; break;
      case 'committee': folder = fp || 'ausschuesse'; sel = { kind: 'committee', id }; break;
      case 'security': folder = fp || 'alle'; sel = { kind: 'security', id }; break;
      case 'meldungen': folder = 'meldungen'; if (params.has('r')) sel = { kind: 'report', id: params.get('r') }; break;
      case 'trades': folder = fp || 'alle'; if (params.has('filing')) { sel = { kind: 'filing', id: +params.get('filing') }; explicit = true; } break;
      default: folder = 'neu'; if (params.has('filing')) { sel = { kind: 'filing', id: +params.get('filing') }; explicit = true; }
    }
    S.folder = folder;
    S.sel = sel || firstOf(folder);
    S.stack = S.sel ? [S.sel] : [];
    if (folder !== prev) S.scroll = 0;
    if (explicit) markReadSel();
  }

  // ---------- Zeichnen: Gerüst ----------
  function ensureStyle() {
    if (document.querySelector('style[data-variant="B"]')) return;
    const st = document.createElement('style'); st.dataset.variant = 'B'; st.textContent = CSS;
    document.head.appendChild(st);
  }
  function buildShell(root) {
    const app = document.createElement('div'); app.className = 'vb-app';
    app.innerHTML = `<nav class="vb-nav" aria-label="Ordner"></nav>
      <section class="vb-list" aria-labelledby="vb-list-h">
        <header class="vb-list-head"></header>
        <div class="vb-filterbar"></div>
        <div class="vb-chips"></div>
        <div class="vb-items"></div>
      </section>
      <main class="vb-pane" aria-label="Lesebereich"></main>`;
    root.appendChild(app);
    E.app = app; E.nav = app.querySelector('.vb-nav'); E.head = app.querySelector('.vb-list-head'); E.fb = app.querySelector('.vb-filterbar');
    E.chips = app.querySelector('.vb-chips'); E.items = app.querySelector('.vb-items'); E.pane = app.querySelector('.vb-pane');
    E.items.addEventListener('scroll', () => { S.scroll = E.items.scrollTop; }, { passive: true });
    E.items.addEventListener('click', (e) => { if (e.target.closest('a.vb-card')) S.pendingFocus = true; });
    E.items.addEventListener('keydown', onListKey);
    app.addEventListener('click', onClick);
    app.addEventListener('change', (e) => { const k = e.target.dataset.f; if (k) setFilter(k, e.target.value); });
    app.addEventListener('input', (e) => { if (e.target.dataset.f === 'q') setFilter('q', e.target.value.trim()); });
  }
  function drawAll() {
    drawNav(); drawFilterbar(); drawList(); drawPane();
    E.items.scrollTop = S.scroll;
    const cur = E.items.querySelector('a.vb-sel');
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
  function drawNav() {
    const item = (id, href, label, badge, extra = '') => `<li><a class="vb-folder" href="${href}" ${S.folder === id ? 'aria-current="page"' : ''}>
      <span>${label}</span>${badge ? `<span class="vb-badge ${extra}"><span class="vb-sr">${badge} ${extra ? 'offen' : 'ungelesen'}: </span>${badge}</span>` : ''}</a></li>`;
    const un = unreadCount(), open = openReports().length;
    const saved = [['Armed Services', 'committee=' + encodeURIComponent('119:HSAS')], ['Käufe ab 100k', 'type=buy&min=100000'], ['Verkäufe im Senat', 'chamber=senate&type=sell']];
    E.nav.innerHTML = `<div class="vb-brand">Congresstracker<small>Daten bis ${CT.fmtDate(CT.DATA_UNTIL)}</small></div>
      <h2 class="vb-nav-h">Ordner</h2>
      <ul class="vb-folders">
        ${item('neu', '#/start', 'Neu', un)}
        ${item('alle', '#/trades', 'Alle Meldungen', 0)}
        ${item('abgeordnete', '#/members', 'Abgeordnete', 0)}
        ${item('ausschuesse', '#/committees', 'Ausschüsse', 0)}
        ${item('meldungen', '#/meldungen', 'Meldungen', open, 'vb-badge-warn')}
      </ul>
      <h2 class="vb-nav-h">Gespeicherte Filter</h2>
      <ul class="vb-folders vb-saved">${saved.map(([l, q]) => `<li><a class="vb-folder" href="#/trades?${q}"><span>${l}</span></a></li>`).join('')}</ul>
      <p class="vb-nav-note">Beispiele, Speichern ist im Prototyp nicht möglich.</p>`;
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
    const select = (k, label, opts) => `<label class="vb-fld"><span>${label}</span><select data-f="${k}"><option value="">alle</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(F[k]) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
    const comms = [];
    for (const c of committeeOrder()) comms.push([c.code, `${c.parent ? '– ' : ''}${c.name} (${CHAMBER[c.chamber]})`]);
    E.fb.innerHTML = `<div class="vb-fb-row">
        <label class="vb-sr" for="vb-q">Freitext: Name, Symbol oder Papier</label>
        <input id="vb-q" class="vb-input" type="search" data-f="q" placeholder="Suche: Name, Symbol, Papier" value="${esc(F.q || '')}" autocomplete="off">
        <button type="button" class="vb-btn" data-act="toggle-filter" aria-expanded="${S.filterOpen}" aria-controls="vb-fp">Filter${n ? ` (${n})` : ''} <span aria-hidden="true">${S.filterOpen ? '▴' : '▾'}</span></button>
      </div>
      <div id="vb-fp" class="vb-fp" ${S.filterOpen ? '' : 'hidden'}>
        ${select('chamber', 'Kammer', [['house', 'House'], ['senate', 'Senate']])}
        ${select('party', 'Partei', Object.entries(PARTY))}
        ${select('type', 'Typ', [['buy', 'Kauf'], ['sell', 'Verkauf (auch Teilverkauf)']])}
        ${select('min', 'Betrag ab', MIN_OPTIONS)}
        ${select('sector', 'Sektor', SECTORS.map((s) => [s, s]))}
        ${select('committee', 'Ausschuss am Handelsdatum', comms)}
        <button type="button" class="vb-btn vb-fp-reset" data-act="reset-filters">Zurücksetzen</button>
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
    const card = (k, href, inner, cls = '') => `<li><a class="vb-card ${cls} ${key === k ? 'vb-sel' : ''}" href="${href}" data-key="${k}" ${key === k ? 'aria-current="true"' : ''}>${inner}</a></li>`;
    if (f === 'neu' || f === 'alle') {
      const rows = filteredFilings(f);
      const total = f === 'neu' ? CT.filings.filter((x) => x.disclosureDate > CT.LAST_VISIT).length : CT.filings.length;
      let html = '', last = null;
      for (const { f: fl, i, trades } of rows) {
        if (fl.disclosureDate !== last) { html += `<li class="vb-group"><h3>${wdateGroup(fl.disclosureDate)}</h3></li>`; last = fl.disclosureDate; }
        const m = CT.memberById[fl.bioguide]; const un = isUnread(fl); const r = sumRange(trades);
        html += card('filing:' + i, hrefFor('filing', i), `
          <span class="vb-dot ${un ? 'vb-dot-on' : ''}" aria-hidden="true"></span>${un ? '<span class="vb-sr">Ungelesen. </span>' : ''}
          <span class="vb-c-top"><span class="vb-name">${esc(m.name)}</span>${partyTag(m)}<span class="vb-chamber">${CHAMBER[m.chamber]}</span></span>
          <span class="vb-c-mid">${plural(trades.length, 'Trade', 'Trades')}${trades.length < fl.tradeIds.length ? ` (von ${fl.tradeIds.length})` : ''} · $${shortMoney(r.low)}–${shortMoney(r.high)}</span>
          <span class="vb-ticks">${trades.slice(0, 5).map(tickChip).join('')}${trades.length > 5 ? `<span class="vb-more">+${trades.length - 5}</span>` : ''}</span>`, un ? 'vb-unread' : '');
      }
      if (!rows.length) {
        const filtered = FKEYS.some((k) => S.F[k]);
        html = `<li class="vb-empty"><span class="vb-empty-ic" aria-hidden="true">${filtered ? '⌕' : '✓'}</span><p><b>${f === 'neu' && !filtered ? 'Alles gesichtet' : 'Nichts gefunden'}</b><br>${f === 'neu' && !filtered ? `Keine neuen Meldungen seit dem letzten Besuch (${CT.fmtDate(CT.LAST_VISIT)}).` : 'Keine Meldung passt zu den Filtern.'}</p>
          ${filtered ? '<button type="button" class="vb-btn" data-act="reset-filters">Filter zurücksetzen</button>' : '<a class="vb-link" href="#/trades">Alle Meldungen ansehen</a>'}</li>`;
      }
      return { count: rows.length, total, html };
    }
    if (f === 'abgeordnete') {
      let html = '';
      for (const ch of ['senate', 'house']) {
        html += `<li class="vb-group"><h3>${ch === 'senate' ? 'Senat' : 'Repräsentantenhaus'}</h3></li>`;
        for (const m of sortedMembers().filter((x) => x.chamber === ch)) {
          const nTr = CT.tradesOf(m.bioguide).length; const nNew = CT.filings.filter((x) => x.bioguide === m.bioguide && x.disclosureDate > CT.LAST_VISIT).length;
          html += card('member:' + m.bioguide, hrefFor('member', m.bioguide),
            `<span class="vb-c-top"><span class="vb-name">${esc(m.name)}</span>${partyTag(m)}</span>
             <span class="vb-c-mid">${plural(nTr, 'Trade', 'Trades')}${nNew ? ` · ${nNew} neu seit letztem Besuch` : ''}</span>`);
        }
      }
      return { count: CT.members.length, total: CT.members.length, html };
    }
    if (f === 'ausschuesse') {
      let html = '', lastCh = null;
      for (const c of committeeOrder()) {
        if (c.chamber !== lastCh) { html += `<li class="vb-group"><h3>${{ house: 'House', senate: 'Senate', joint: 'Joint' }[c.chamber]}</h3></li>`; lastCh = c.chamber; }
        const cur = CT.membersOfCommittee(c.code).filter((x) => x.to === null).length;
        html += card('committee:' + c.code, hrefFor('committee', c.code),
          `<span class="vb-c-top ${c.parent ? 'vb-indent' : ''}"><span class="vb-name">${esc(c.name)}</span></span>
           <span class="vb-c-mid ${c.parent ? 'vb-indent' : ''}">${codeShort(c.code)} · ${c.parent ? 'Unterausschuss · ' : ''}${plural(cur, 'aktuelles Mitglied', 'aktuelle Mitglieder')}</span>`);
      }
      return { count: CT.committees.length, total: CT.committees.length, html };
    }
    const reps = sortedReports(); let html = '', lastOpen = null;
    for (const r of reps) {
      if (r.status !== lastOpen) { html += `<li class="vb-group"><h3>${r.status === 'offen' ? 'Offen' : 'Erledigt'}</h3></li>`; lastOpen = r.status; }
      const sv = SEV[r.severity];
      html += card('report:' + r.id, hrefFor('report', r.id),
        `<span class="vb-c-top"><span class="vb-sev ${sv[1]}"><span aria-hidden="true">${sv[2]}</span> ${sv[0]}</span><span class="vb-name">${esc(r.title)}</span></span>
         <span class="vb-c-mid">${esc(r.area)} · ${CT.fmtDate(r.date)}</span>`, r.status === 'offen' ? 'vb-unread' : '');
    }
    return { count: reps.length, total: reps.length, html };
  }
  function drawList() {
    const L = buildList(); const f = S.folder;
    const titles = {
      neu: ['Neu', `seit dem letzten Besuch am ${CT.fmtDate(CT.LAST_VISIT)}: ${L.count} von ${L.total} Meldungen`],
      alle: ['Alle Meldungen', `${L.count} von ${L.total} Meldungen`],
      abgeordnete: ['Abgeordnete', `${L.count} im 119. Kongress`],
      ausschuesse: ['Ausschüsse', `${L.count} Ausschüsse und Unterausschüsse`],
      meldungen: ['Meldungen', `${openReports().length} offen, ${L.count} insgesamt`],
    }[f];
    const un = unreadCount();
    E.head.innerHTML = `<h2 id="vb-list-h">${titles[0]}</h2><div class="vb-hrow"><p class="vb-muted">${titles[1]}</p>
      ${f === 'neu' || f === 'alle' ? `<button type="button" class="vb-text-btn" data-act="markall" ${un ? '' : 'disabled'}>Alle als gelesen markieren</button>` : ''}</div>`;
    E.chips.innerHTML = FKEYS.filter((k) => S.F[k]).map((k) =>
      `<span class="vb-chip">${esc(filterChipLabel(k, S.F[k]))}<button type="button" data-act="chip-x" data-k="${k}" aria-label="Filter entfernen: ${esc(filterChipLabel(k, S.F[k]))}">×</button></span>`).join('');
    E.items.innerHTML = `<ul class="vb-ul">${L.html}</ul><p class="vb-kbd-hint">↑ ↓ wechseln die Auswahl</p>`;
    // Roving tabindex: nur ein Eintrag ist Tab-Ziel
    const cards = [...E.items.querySelectorAll('a.vb-card')];
    const cur = cards.find((c) => c.classList.contains('vb-sel')) || cards[0];
    cards.forEach((c) => { c.tabIndex = c === cur ? 0 : -1; });
  }

  // ---------- Ereignisse ----------
  function onListKey(e) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const cards = [...E.items.querySelectorAll('a.vb-card')]; if (!cards.length) return;
    let i = cards.indexOf(document.activeElement); if (i < 0) i = cards.findIndex((c) => c.classList.contains('vb-sel'));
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
        E.fb.querySelector('.vb-fp').hidden = !S.filterOpen; b.lastElementChild.textContent = S.filterOpen ? '▴' : '▾'; break;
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
    const cur = E.items.querySelector('a.vb-sel'); if (cur) reveal(cur);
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
    return `<nav class="vb-crumbs" aria-label="Verlauf im Lesebereich"><button type="button" class="vb-btn" data-act="back">← Zurück</button>
      <ol>${S.stack.map((s, i) => `<li>${i === S.stack.length - 1 ? `<span aria-current="location">${esc(labelOf(s))}</span>` : `<button type="button" class="vb-crumb" data-act="crumb" data-i="${i}">${esc(labelOf(s))}</button>`}</li>`).join('')}</ol></nav>`;
  }
  function drawPane() {
    const s = S.sel; const P = { filing: paneFiling, trade: paneTrade, member: paneMember, committee: paneCommittee, security: paneSecurity, report: paneReport };
    const body = s ? P[s.kind](s.id) : `<div class="vb-pane-empty"><span class="vb-empty-ic" aria-hidden="true">✉</span><h1>Nichts ausgewählt</h1><p class="vb-muted">Wähle in der Liste einen Eintrag aus oder lockere die Filter.</p></div>`;
    E.pane.innerHTML = crumbs() + `<article class="vb-article">${body}</article>`;
    E.pane.scrollTop = 0;
  }
  const notFound = (what, id) => `<h1>${what} nicht gefunden</h1><p class="vb-muted">Zu „${esc(id)}“ gibt es keinen Eintrag in den Beispieldaten.</p>`;
  const head = (kicker, title, sub, actions = '', lead = '') => `<header class="vb-ph ${lead ? 'vb-ph-lead' : ''}">${lead}<div><p class="vb-kicker">${kicker}</p><h1>${title}</h1><p class="vb-sub">${sub}</p>${actions ? `<p class="vb-actions">${actions}</p>` : ''}</div></header>`;
  const facts = (items) => `<dl class="vb-facts">${items.map(([l, v, h]) => `<div><dt>${l}</dt><dd>${v}</dd>${h ? `<small>${h}</small>` : ''}</div>`).join('')}</dl>`;
  const avatar = (m) => `<span class="vb-avatar" style="--pc:${CT.partyColor(m.party)}" aria-hidden="true">${esc(m.firstName[0] + m.lastName[0])}</span>`;
  const buySell = (trades) => { const b = trades.filter(isBuy).length; return `<span class="vb-buy">▲ ${b}</span> <span class="vb-sell">▼ ${trades.length - b}</span>`; };
  const section = (title, inner) => `<section class="vb-sec"><h2>${title}</h2>${inner}</section>`;
  const memberLine = (m) => `${lnk('member', m.bioguide, esc(m.name))} ${partyTag(m)} <span class="vb-chamber">${CHAMBER[m.chamber]}</span>`;

  function membershipList(list) {
    if (!list.length) return '<p class="vb-muted">Keine Ausschussmitgliedschaft zu diesem Datum.</p>';
    return `<ul class="vb-plain">${list.map((x) => { const c = CT.committeeByCode[x.code];
      return `<li>${lnk('committee', c.code, esc(c.name))} <span class="vb-muted">${codeShort(c.code)} · ${levelLabel(c)}</span> <span class="vb-role">${esc(roleLabel(x.role))}</span></li>`; }).join('')}</ul>`;
  }
  function returnsTable(t) {
    if (!hasMarket(t)) return '';
    const r = CT.returnsFor(t); if (!r) return '<p class="vb-muted">Keine Kurse für dieses Handelsdatum.</p>';
    const line = (l, x, cls = '') => `<div class="${cls}"><span>${l}</span>${x === null ? '<span class="vb-muted">noch offen</span>' : `<b class="vb-num ${pctClass(x)}">${CT.fmtPct(x)}</b>`}</div>`;
    return `<div class="vb-ret">${r.map((x) => `<div class="vb-rt ${x.stock === null ? 'vb-rt-open' : ''}"><h3>${x.h === 'heute' ? 'Heute' : x.h + ' Tage'}<small>${x.h === 'heute' ? CT.fmtDate(CT.DATA_UNTIL) : CT.fmtDate(CT.addDays(t.transactionDate, x.h))}</small></h3>
      ${x.stock === null ? '<p class="vb-muted vb-open">noch offen</p>' : `${line(esc(t.symbol), x.stock)}${line('SPY', x.spy)}${line('Differenz', x.diff, 'vb-diff')}`}</div>`).join('')}</div>
      <p class="vb-muted vb-note">Rendite ab Schlusskurs am Handelstag (oder dem nächsten Handelstag). Reine Anzeige, keine Bewertung.</p>`;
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
    const sym = t.symbol ? lnk('security', t.symbol, esc(t.symbol)) : '<span class="vb-muted">ohne Symbol</span>';
    const row = (field, label, v) => `<dt>${label} <code>${field}</code></dt><dd>${v}</dd>`;
    const fields = [
      row('symbol', 'Symbol', t.symbol ? sym : '<span class="vb-muted">leer</span>'),
      row('senateID', 'Abgeordnete/r (Bioguide)', `${lnk('member', m.bioguide, esc(t.senateID))}`),
      row('firstName / lastName', 'Name', `${esc(t.firstName)} ${esc(t.lastName)}`),
      row('office', 'Büro', esc(t.office)), row('district', 'Bezirk', esc(t.district)),
      row('disclosureDate', 'Meldedatum', CT.fmtDate(t.disclosureDate)), row('transactionDate', 'Handelsdatum', CT.fmtDate(t.transactionDate)),
      row('owner', 'Eigentümer', t.owner ? esc(t.owner) : '<span class="vb-muted">leer</span>'),
      row('assetDescription', 'Beschreibung', esc(t.assetDescription)), row('assetType', 'Asset-Typ', esc(t.assetType)),
      row('type', 'Art', `${typeTag(t)} <span class="vb-muted">(${esc(t.type)})</span>`), row('amount', 'Betrag', esc(t.amount)),
      row('capitalGainsOver200USD', 'Kursgewinn über 200 $', esc(t.capitalGainsOver200USD)),
      row('comment', 'Kommentar', t.comment ? esc(t.comment) : '<span class="vb-muted">leer</span>'),
      row('link', 'Quelle', extLink(t.link, 'Originalmeldung öffnen')),
      row('id', 'Trade-ID (abgeleitet)', `<code class="vb-id">${esc(t.id)}</code>`),
    ].join('');
    let market;
    const note = specialNote(t);
    if (note) market = `<p class="vb-callout">${note}</p>`;
    else {
      const svg = CT.priceChartSVG({ symbol: t.symbol, from: CT.addDays(t.transactionDate, -60), to: CT.addDays(t.transactionDate, 200), width: 780, height: 250,
        markers: [{ date: t.transactionDate, label: 'Handel', color: '#b45309' }, { date: t.disclosureDate, label: 'Meldung', color: '#0f6e6e' }] });
      market = `${section('Kursverlauf', `<div class="vb-chart">${svg}</div>
        <p class="vb-legend"><span><i class="vb-ln"></i> ${esc(t.symbol)}</span><span><i class="vb-ln vb-ln-dash"></i> SPY</span><span style="color:#b45309">| Handel ${CT.fmtDate(t.transactionDate)}</span><span style="color:#0f6e6e">| Meldung ${CT.fmtDate(t.disclosureDate)}</span>
        <span class="vb-muted">60 Tage vor bis 200 Tage nach Handel, ab Beginn normiert</span></p>`)}
        ${section('Rendite ab Handelsdatum', returnsTable(t))}`;
    }
    return head(`Trade${CT.isNew(t) ? ' · <span class="vb-newtag">neu seit letztem Besuch</span>' : ''}`,
      `${typeTag(t)} ${esc(t.assetDescription)}`,
      `${memberLine(m)}${t.symbol ? ` · ${sym}` : ''}`,
      `<a class="vb-btn" href="${hrefFor('filing', fi)}" data-open="filing:${fi}">Zur Meldung (${plural(f.tradeIds.length, 'Trade', 'Trades')}) →</a>`, avatar(m))
      + facts([['Betrag', amountShort(t.amount), esc(t.amount)], ['Handel', CT.fmtDate(t.transactionDate)], ['Gemeldet', CT.fmtDate(t.disclosureDate)], ['Verzug', `${CT.reportingLag(t)} Tage`, 'Handel bis Meldung']])
      + market
      + section(`Ausschüsse von ${esc(m.name)} am Handelsdatum`, membershipList(CT.membershipsAt(t.senateID, t.transactionDate)))
      + `<details class="vb-sec vb-details" open><summary><h2>Alle Felder der Quelle (FMP)</h2></summary><dl class="vb-dl">${fields}</dl></details>`;
  }

  function paneFiling(i) {
    const f = CT.filings[i]; if (!f) return notFound('Meldung', i);
    const m = CT.memberById[f.bioguide]; const trades = tradesOfFiling(f);
    const lags = trades.map(CT.reportingLag);
    const rows = trades.map((t) => {
      const r = hasMarket(t) ? CT.returnsFor(t) : null; const now = r && r[r.length - 1];
      const comms = CT.membershipsAt(t.senateID, t.transactionDate).map((x) => `<span class="vb-cm" title="${esc(CT.committeeByCode[x.code].name)}">${codeShort(x.code)}${x.role !== 'member' ? ` <i>${esc(roleLabel(x.role))}</i>` : ''}</span>`).join('');
      const lag = CT.reportingLag(t);
      return `<tr data-open="trade:${esc(t.id)}"><td>${CT.fmtDate(t.transactionDate)}</td><td>${typeTag(t)}</td>
        <td><a class="vb-link" href="${hrefFor('trade', t.id)}" data-open="trade:${esc(t.id)}"><b>${esc(tickLabel(t))}</b></a><br><span class="vb-muted vb-small">${esc(t.assetDescription)}</span>${comms ? `<div class="vb-cms"><span class="vb-sr">Ausschüsse am Handelstag: </span>${comms}</div>` : ''}</td>
        <td title="${esc(t.amount)}" class="vb-nowrap">${amountShort(t.amount)}</td><td class="vb-num">${lag} Tage</td>
        <td class="vb-num">${now ? `<span class="${pctClass(now.stock)}">${CT.fmtPct(now.stock)}</span><br><span class="vb-muted vb-small">Δ SPY <span class="${pctClass(now.diff)}">${CT.fmtPct(now.diff)}</span></span>` : '<span class="vb-muted">–</span>'}</td></tr>`;
    }).join('');
    const pdf = m.chamber === 'house' ? 'PDF der Meldung (House Clerk)' : 'Meldung im Senate-Portal (eFD)';
    return head(`PTR-Meldung${isUnread(f) ? ' · <span class="vb-newtag">neu</span>' : f.disclosureDate > CT.LAST_VISIT ? ' · neu seit letztem Besuch' : ''}`,
      `Meldung von ${esc(m.name)}`,
      `${memberLine(m)} · gemeldet am ${CT.fmtDate(f.disclosureDate)}`, extLink(f.link, pdf), avatar(m))
      + facts([['Trades', trades.length, buySell(trades)], ['Volumen', `$${shortMoney(sumRange(trades).low)}–${shortMoney(sumRange(trades).high)}`, 'Summe der Betragsspannen'], ['Verzug', `${Math.min(...lags)}–${Math.max(...lags)} Tage`, 'Handel bis Meldung'], ['Gemeldet', CT.fmtDate(f.disclosureDate)]])
      + section('Trades dieser Meldung', `<div class="vb-scroll"><table class="vb-table vb-rows"><thead><tr><th scope="col">Handel</th><th scope="col">Art</th><th scope="col">Papier</th><th scope="col">Betrag</th><th scope="col" class="vb-num">Verzug</th><th scope="col" class="vb-num">Rendite seit Handel</th></tr></thead><tbody>${rows}</tbody></table></div>
        <p class="vb-muted vb-note">Chips unter dem Papier: Ausschüsse am Handelstag. Rendite bis ${CT.fmtDate(CT.DATA_UNTIL)}, nur für Aktien. Ein Klick auf eine Zeile öffnet den Trade.</p>`);
  }

  function sectorBars(trades) {
    const map = new Map();
    for (const t of trades) {
      const s = CT.securityBySymbol[t.symbol]; const k = (s && s.sector) || 'Ohne Klassifikation';
      const e = map.get(k) || { n: 0, buy: 0, sell: 0 }; e.n++; isBuy(t) ? e.buy++ : e.sell++; map.set(k, e);
    }
    const arr = [...map.entries()].sort((a, b) => b[1].n - a[1].n); const max = arr.length ? arr[0][1].n : 1;
    if (!arr.length) return '<p class="vb-muted">Noch keine Trades.</p>';
    return `<ul class="vb-bars">${arr.map(([k, e]) => `<li><span class="vb-bl">${esc(k)}</span><span class="vb-bar" aria-hidden="true"><i style="width:${Math.round(e.n / max * 100)}%"></i></span><span class="vb-bn">${e.n} <span class="vb-muted">(▲ ${e.buy} Kauf, ▼ ${e.sell} Verkauf)</span></span></li>`).join('')}</ul>`;
  }
  function membershipHistory(list, withPerson) {
    if (!list.length) return '<p class="vb-muted">Keine Mitgliedschaften.</p>';
    const sorted = list.slice().sort((a, b) => (a.to === null ? 0 : 1) - (b.to === null ? 0 : 1) || a.code.localeCompare(b.code) || a.from.localeCompare(b.from));
    return `<div class="vb-scroll"><table class="vb-table"><thead><tr><th scope="col">${withPerson ? 'Abgeordnete/r' : 'Ausschuss'}</th><th scope="col">Rolle</th><th scope="col">Von</th><th scope="col">Bis</th><th scope="col">Herkunft</th></tr></thead><tbody>
      ${sorted.map((x) => { const c = CT.committeeByCode[x.code]; const m = CT.memberById[x.bioguide];
        return `<tr class="${x.to ? 'vb-ended' : ''}"><td>${withPerson ? `${lnk('member', m.bioguide, esc(m.name))} ${partyTag(m)}` : `${lnk('committee', c.code, esc(c.name))}<br><span class="vb-muted vb-small">${codeShort(c.code)} · ${levelLabel(c)}</span>`}</td>
          <td>${esc(roleLabel(x.role))}</td><td>${CT.fmtDate(x.from)}</td><td>${x.to ? CT.fmtDate(x.to) : 'laufend'}</td>
          <td>${x.source === 'korrektur' ? `<span class="vb-src vb-src-k">Korrektur</span>` : '<span class="vb-src">Quelle</span>'}${x.note ? `<br><span class="vb-muted vb-small">${esc(x.note)}</span>` : ''}</td></tr>`; }).join('')}</tbody></table></div>`;
  }
  function paneMember(id) {
    const m = CT.memberById[id]; if (!m) return notFound('Abgeordnete/r', id);
    const trades = CT.tradesOf(id); const fils = CT.filings.map((f, i) => ({ f, i })).filter((x) => x.f.bioguide === id);
        const filRows = fils.map(({ f, i }) => `<li><a class="vb-mrow" href="${hrefFor('filing', i)}" data-open="filing:${i}"><span class="vb-md">${CT.fmtDate(f.disclosureDate)}${isUnread(f) ? ' <span class="vb-newtag">neu</span>' : ''}</span>
      <span>${plural(f.tradeIds.length, 'Trade', 'Trades')}</span><span class="vb-ticks">${tradesOfFiling(f).slice(0, 6).map(tickChip).join('')}</span></a></li>`).join('');
    return head(`${CHAMBER[m.chamber]} · ${esc(m.bioguide)}`, esc(m.name),
      `${partyTag(m)} ${PARTY[m.party]} · ${m.chamber === 'house' ? 'Bezirk' : 'Bundesstaat'} ${esc(m.district)} · im Amt seit ${CT.fmtDate(m.termStart)}`, '', avatar(m))
      + facts([['Trades', trades.length, buySell(trades)], ['Meldungen', fils.length, `${fils.filter((x) => x.f.disclosureDate > CT.LAST_VISIT).length} neu seit letztem Besuch`], ['Ausschüsse aktuell', CT.membershipsOf(id).filter((x) => x.to === null).length, `${CT.membershipsOf(id).filter((x) => x.to !== null).length} beendet`]])
      + section('Ausschussmitgliedschaften mit Verlauf', membershipHistory(CT.membershipsOf(id), false))
      + section('Meldungen', fils.length ? `<ul class="vb-plain vb-mlist">${filRows}</ul>` : '<p class="vb-muted">Keine Meldungen.</p>')
      + section('Aufteilung nach Sektor', sectorBars(trades));
  }

  function tradeTable(list, withPerson, limit = 40) {
    if (!list.length) return '<p class="vb-muted">Keine Trades.</p>';
    const shown = list.slice(0, limit);
    return `<div class="vb-scroll"><table class="vb-table vb-rows"><thead><tr><th scope="col">Handel</th>${withPerson ? '<th scope="col">Abgeordnete/r</th>' : ''}<th scope="col">Art</th><th scope="col">Papier</th><th scope="col">Betrag</th><th scope="col" class="vb-num">Verzug</th></tr></thead><tbody>
      ${shown.map((t) => { const m = CT.memberById[t.senateID];
        return `<tr data-open="trade:${esc(t.id)}"><td><a class="vb-link" href="${hrefFor('trade', t.id)}" data-open="trade:${esc(t.id)}">${CT.fmtDate(t.transactionDate)}</a></td>${withPerson ? `<td>${esc(m.name)} ${partyTag(m)}</td>` : ''}<td>${typeTag(t)}</td><td><b>${esc(tickLabel(t))}</b></td><td class="vb-nowrap" title="${esc(t.amount)}">${amountShort(t.amount)}</td><td class="vb-num">${CT.reportingLag(t)} Tage</td></tr>`; }).join('')}</tbody></table></div>
      ${list.length > limit ? `<p class="vb-muted vb-note">${list.length - limit} weitere Trades nicht angezeigt.</p>` : ''}`;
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
      + (rel.trim() ? `<ul class="vb-plain vb-rel">${rel}</ul>` : '')
      + section('Mitglieder mit Rolle und Zeitraum', membershipHistory(mem, true))
      + section(`Trades der Mitglieder während der Mitgliedschaft (${trades.length})`, tradeTable(trades, true));
  }

  function paneSecurity(sym) {
    const s = CT.securityBySymbol[sym]; if (!s) return notFound('Wertpapier', sym);
    const trades = CT.tradesOfSymbol(sym);
    const dl = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
    const svg = CT.priceChartSVG({ symbol: sym, from: '2025-01-01', width: 780, height: 260, withSpy: sym !== 'SPY',
      markers: trades.map((t) => ({ date: t.transactionDate, label: isBuy(t) ? '▲' : '▼', color: isBuy(t) ? '#146c3a' : '#a4510b' })) });
    return head(esc(s.assetType), `${esc(s.symbol)} · ${esc(s.name)}`, s.sector ? `${esc(s.sector)} · ${esc(s.industry)}` : 'Ohne Sektor-Klassifikation (ETF)')
      + facts([['Trades', trades.length, buySell(trades)], ['Abgeordnete', new Set(trades.map((t) => t.senateID)).size], ['Sektor', s.sector ? esc(s.sector) : '–', s.industry ? esc(s.industry) : ''], ['SIC', s.sicCode ? esc(s.sicCode) : '–']])
      + section('Klassifikation', `<dl class="vb-dl">${dl('Sektor', s.sector ? esc(s.sector) : '–')}${dl('Industry', s.industry ? esc(s.industry) : '–')}
          ${dl('SIC', s.sicCode ? `${esc(s.sicCode)} · ${esc(s.sicDescription)}` : '–')}${dl('Asset-Typ', esc(s.assetType))}
          ${dl('Änderungen', s.classificationChanges.length ? `<ul class="vb-plain">${s.classificationChanges.map((c) => `<li>${CT.fmtDate(c.date)}: ${esc(c.field)} „${esc(c.from)}“ → „${esc(c.to)}“</li>`).join('')}</ul>` : '<span class="vb-muted">keine</span>')}</dl>`)
      + section('Kursverlauf seit 2025 mit Trades', `<div class="vb-chart">${svg}</div><p class="vb-legend"><span><i class="vb-ln"></i> ${esc(sym)}</span>${sym !== 'SPY' ? '<span><i class="vb-ln vb-ln-dash"></i> SPY</span>' : ''}<span style="color:#146c3a">| ▲ Kauf</span><span style="color:#a4510b">| ▼ Verkauf</span><span class="vb-muted">Marker am Handelsdatum, ab 01.01.2025 normiert</span></p>`)
      + section(`Trades aller Abgeordneten (${trades.length})`, tradeTable(trades.slice().sort((a, b) => b.transactionDate.localeCompare(a.transactionDate)), true));
  }

  function paneReport(id) {
    const r = CT.reports.find((x) => x.id === id); if (!r) return notFound('Meldung', id);
    const sv = SEV[r.severity];
    return head(`Meldung · ${esc(r.area)}`, esc(r.title),
      `<span class="vb-sev ${sv[1]}"><span aria-hidden="true">${sv[2]}</span> ${sv[0]}</span> · ${CT.fmtDate(r.date)} · Status: <b>${esc(r.status)}</b>`)
      + `<p class="vb-text">${esc(r.text)}</p>`
      + `<p class="vb-callout">Eine E-Mail gibt es nur, wenn gar keine Daten mehr ankommen. Alles andere sammelt sich hier.</p>`
      + section('Abruf-Status', `<div class="vb-scroll"><table class="vb-table"><thead><tr><th scope="col">Quelle</th><th scope="col">Letzter Abruf</th><th scope="col">Nächster Abruf</th><th scope="col">Status</th></tr></thead><tbody>
        ${CT.fetchStatus.map((x) => `<tr><td>${esc(x.source)}</td><td>${esc(x.last)}</td><td>${esc(x.next)}</td><td>${x.ok ? '<span class="vb-ok">✓ OK</span>' : '<span class="vb-sev-err vb-sev">✖ Fehler</span>'}</td></tr>`).join('')}</tbody></table></div>`);
  }

  // ---------- Styles ----------
  const CSS = `
html, body { margin: 0; background: #e9ecf0; }
body { font: 14px/1.5 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif; color: #18212d; -webkit-font-smoothing: antialiased; font-variant-numeric: tabular-nums; }
.vb-app, .vb-app * { box-sizing: border-box; }
.vb-app { --ink: #18212d; --ink2: #4a5565; --ink3: #5f6b7b; --line: #e6e9ee; --accent: #0f6e6e; --accent-bg: #e6f2f1; --buy: #146c3a; --sell: #a4510b;
  display: grid; grid-template-columns: 216px minmax(340px, 400px) minmax(0, 1fr); height: calc(100vh - 70px); min-width: 1000px; background: #fff; border-bottom: 1px solid #d3d8df; }
.vb-app a { color: inherit; }
.vb-app :focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; border-radius: 4px; }
.vb-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.vb-muted { color: var(--ink3); }
.vb-small { font-size: 12px; }
.vb-nowrap { white-space: nowrap; }
.vb-nav, .vb-list, .vb-pane { min-height: 0; overflow-y: auto; }
.vb-pane, .vb-items { scrollbar-width: thin; scrollbar-color: #c7ced8 transparent; }
/* Ordner */
.vb-nav { background: #16202b; color: #d5dde7; padding: 16px 10px; }
.vb-nav :focus-visible { outline-color: #7dd3c8; }
.vb-brand { font-weight: 650; font-size: 15px; letter-spacing: -.01em; padding: 2px 10px 16px; color: #fff; }
.vb-brand small { display: block; font-weight: 400; font-size: 12px; color: #8fa1b5; margin-top: 1px; letter-spacing: 0; }
.vb-nav-h { font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: #7f91a6; margin: 18px 10px 6px; font-weight: 600; }
.vb-folders { list-style: none; margin: 0; padding: 0; }
.vb-folder { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 6px 10px; border-radius: 6px; text-decoration: none; color: #c4cfdb; transition: background .12s; }
.vb-folder:hover { background: #223141; color: #fff; }
.vb-folder[aria-current] { background: #223141; color: #fff; font-weight: 600; box-shadow: inset 2px 0 0 #7dd3c8; }
.vb-saved .vb-folder { padding: 4px 10px; color: #a3b1c1; font-size: 13px; }
.vb-badge { background: rgba(125, 211, 200, .18); color: #9be5da; border-radius: 999px; min-width: 22px; padding: 0 7px; font-size: 12px; font-weight: 650; text-align: center; }
.vb-badge-warn { background: rgba(251, 191, 36, .2); color: #fcd34d; }
.vb-nav-note { font-size: 12px; color: #7f91a6; margin: 8px 10px; }
/* Liste */
.vb-list { display: flex; flex-direction: column; overflow: hidden; border-right: 1px solid var(--line); background: #fff; }
.vb-list-head { padding: 16px 16px 6px; }
.vb-list-head h2 { margin: 0; font-size: 18px; letter-spacing: -.015em; }
.vb-hrow { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-top: 2px; }
.vb-hrow p { margin: 0; font-size: 12px; }
.vb-text-btn { all: unset; cursor: pointer; font-size: 12px; font-weight: 600; color: #0b5c5c; white-space: nowrap; padding: 1px 4px; border-radius: 4px; }
.vb-text-btn:hover:not(:disabled) { background: var(--accent-bg); }
.vb-text-btn:disabled { color: #8b95a3; cursor: default; font-weight: 400; }
.vb-text-btn:focus-visible { outline: 2px solid var(--accent); }
.vb-btn { font: inherit; font-size: 13px; font-weight: 500; padding: 5px 11px; border: 1px solid #ccd3dc; border-radius: 7px; background: #fff; color: var(--ink); cursor: pointer; text-decoration: none; display: inline-block; white-space: nowrap; transition: background .12s, border-color .12s; }
.vb-btn:hover { background: #f3f5f8; border-color: #b6bfcb; }
.vb-filterbar { padding: 6px 16px 8px; }
.vb-fb-row { display: flex; gap: 6px; }
.vb-input { flex: 1; min-width: 0; font: inherit; font-size: 13px; padding: 6px 10px; border: 1px solid #ccd3dc; border-radius: 7px; background: #f6f8fa; }
.vb-input:focus { background: #fff; outline: 2px solid var(--accent); outline-offset: -1px; }
.vb-fp { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 10px; margin-top: 8px; padding: 12px; background: #f6f8fa; border: 1px solid var(--line); border-radius: 8px; }
.vb-fp[hidden] { display: none; }
.vb-fld { display: flex; flex-direction: column; gap: 2px; font-size: 12px; color: var(--ink3); min-width: 0; }
.vb-fld select { font: inherit; font-size: 13px; padding: 5px 4px; border: 1px solid #ccd3dc; border-radius: 6px; background: #fff; color: var(--ink); min-width: 0; width: 100%; }
.vb-fld:nth-child(6) { grid-column: 1 / -1; }
.vb-fp-reset { grid-column: 1 / -1; justify-self: start; }
.vb-chips { display: flex; flex-wrap: wrap; gap: 4px; padding: 0 16px; }
.vb-chips:not(:empty) { padding-bottom: 8px; }
.vb-chips[hidden], .vb-filterbar[hidden] { display: none; }
.vb-chip { display: inline-flex; align-items: center; gap: 2px; background: var(--accent-bg); color: #0b4b4b; border-radius: 999px; padding: 1px 4px 1px 10px; font-size: 12px; font-weight: 500; }
.vb-chip button { all: unset; cursor: pointer; padding: 0 6px; font-size: 15px; line-height: 1.2; border-radius: 999px; }
.vb-chip button:hover { background: #c4e2df; }
.vb-chip button:focus-visible { outline: 2px solid var(--accent); }
.vb-items { flex: 1; min-height: 0; overflow-y: auto; position: relative; border-top: 1px solid var(--line); }
.vb-ul { list-style: none; margin: 0; padding: 0; }
.vb-group { position: sticky; top: 0; z-index: 1; background: rgba(255, 255, 255, .96); backdrop-filter: blur(4px); border-bottom: 1px solid var(--line); }
.vb-group h3 { margin: 0; padding: 7px 16px 5px; font-size: 11px; text-transform: uppercase; letter-spacing: .07em; color: var(--ink3); font-weight: 650; }
.vb-card { display: block; position: relative; margin: 2px 6px; padding: 9px 12px 9px 26px; border-radius: 8px; text-decoration: none; transition: background .1s; }
.vb-card:hover { background: #f3f6f9; }
.vb-card.vb-sel { background: var(--accent-bg); box-shadow: inset 2px 0 0 var(--accent); }
.vb-dot { position: absolute; left: 10px; top: 15px; width: 8px; height: 8px; border-radius: 50%; }
.vb-dot-on { background: var(--accent); }
.vb-c-top { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
.vb-name { font-weight: 550; letter-spacing: -.005em; }
.vb-unread .vb-name { font-weight: 700; }
.vb-indent { padding-left: 14px; }
.vb-c-mid { display: block; font-size: 12px; color: var(--ink2); margin-top: 1px; }
.vb-ticks { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
.vb-tk { font-size: 12px; font-weight: 600; padding: 0 6px; border-radius: 4px; white-space: nowrap; letter-spacing: .01em; }
.vb-tk.vb-buy { background: #e5f4ea; color: var(--buy); } .vb-tk.vb-sell { background: #fbece0; color: var(--sell); }
.vb-sel .vb-tk.vb-buy { background: #d3ecdb; } .vb-sel .vb-tk.vb-sell { background: #f6dfcb; }
.vb-more { font-size: 12px; color: var(--ink3); padding: 0 2px; }
.vb-buy { color: var(--buy); } .vb-sell { color: var(--sell); }
.vb-party { color: var(--pc); font-size: 12px; font-weight: 650; white-space: nowrap; }
.vb-chamber { font-size: 11px; color: var(--ink3); background: #eef1f5; border-radius: 4px; padding: 0 5px; white-space: nowrap; font-weight: 500; }
.vb-empty { padding: 36px 24px; text-align: center; color: var(--ink2); }
.vb-empty p { margin: 8px 0 12px; }
.vb-empty-ic { display: inline-grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: var(--accent-bg); color: var(--accent); font-size: 20px; }
.vb-kbd-hint { margin: 0; padding: 14px 16px 18px; font-size: 12px; color: #8b95a3; text-align: center; }
.vb-sev { font-size: 12px; font-weight: 700; white-space: nowrap; }
.vb-sev-err { color: #b42318; } .vb-sev-warn { color: #9a5b00; } .vb-sev-info { color: #1d5fa8; }
/* Lesebereich */
.vb-pane { background: #fff; }
.vb-crumbs { display: flex; align-items: center; gap: 10px; padding: 8px 36px; background: rgba(250, 251, 252, .96); backdrop-filter: blur(4px); border-bottom: 1px solid var(--line); position: sticky; top: 0; z-index: 2; font-size: 13px; }
.vb-crumbs ol { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 4px; min-width: 0; }
.vb-crumbs li + li::before { content: '›'; margin-right: 4px; color: #8b95a3; }
.vb-crumb { all: unset; cursor: pointer; color: #0b5c5c; border-radius: 3px; }
.vb-crumb:hover { text-decoration: underline; }
.vb-crumb:focus-visible { outline: 2px solid var(--accent); }
.vb-article { padding: 28px 36px 56px; max-width: 940px; }
.vb-ph { margin-bottom: 20px; }
.vb-ph-lead { display: flex; gap: 16px; align-items: flex-start; }
.vb-avatar { flex: none; display: inline-grid; place-items: center; width: 48px; height: 48px; border-radius: 50%; font-weight: 700; font-size: 16px; color: var(--pc); background: color-mix(in srgb, var(--pc) 12%, #fff); border: 1.5px solid color-mix(in srgb, var(--pc) 45%, #fff); letter-spacing: .02em; }
.vb-kicker { margin: 0; font-size: 12px; text-transform: uppercase; letter-spacing: .07em; color: var(--ink3); font-weight: 600; }
.vb-article h1 { margin: 2px 0 6px; font-size: 26px; line-height: 1.2; letter-spacing: -.02em; font-weight: 650; }
.vb-sub { margin: 0; color: var(--ink2); }
.vb-actions { margin: 14px 0 0; display: flex; gap: 8px; flex-wrap: wrap; }
.vb-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 1px; margin: 0; background: var(--line); border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
.vb-facts > div { background: #fafbfc; padding: 12px 14px; }
.vb-facts dt { font-size: 12px; color: var(--ink3); font-weight: 500; }
.vb-facts dd { margin: 2px 0 0; font-size: 20px; font-weight: 650; letter-spacing: -.015em; line-height: 1.25; }
.vb-facts small { display: block; font-size: 12px; color: var(--ink3); margin-top: 1px; }
.vb-sec { margin-top: 32px; }
.vb-sec h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .06em; color: var(--ink2); margin: 0 0 10px; font-weight: 650; }
.vb-link, .vb-ext { color: #0b5c5c; text-decoration: underline; text-decoration-color: #9cc9c5; text-underline-offset: 3px; }
.vb-link:hover, .vb-ext:hover { color: #083f3f; text-decoration-color: currentColor; }
.vb-ext { display: inline-block; font-weight: 500; }
.vb-actions .vb-ext { padding: 5px 11px; border: 1px solid #ccd3dc; border-radius: 7px; text-decoration: none; color: var(--ink); }
.vb-actions .vb-ext:hover { background: #f3f5f8; }
.vb-newtag { background: var(--accent); color: #fff; border-radius: 4px; padding: 0 5px; font-size: 11px; font-weight: 600; letter-spacing: 0; text-transform: none; }
.vb-type { font-weight: 650; white-space: nowrap; }
.vb-plain { list-style: none; margin: 0; padding: 0; }
.vb-plain li { padding: 5px 0; border-bottom: 1px solid #f0f2f5; }
.vb-plain li:last-child { border-bottom: 0; }
.vb-role { font-size: 12px; background: #eef1f5; border-radius: 4px; padding: 0 6px; margin-left: 4px; font-weight: 500; }
.vb-rel { margin: 0 0 4px; font-size: 13px; }
.vb-rel li { border: 0; }
.vb-details > summary { list-style: none; cursor: pointer; border-radius: 4px; }
.vb-details > summary::-webkit-details-marker { display: none; }
.vb-details > summary h2 { display: inline-block; margin: 0 0 10px; }
.vb-details > summary h2::before { content: '▾'; margin-right: 6px; }
.vb-details:not([open]) > summary h2::before { content: '▸'; }
.vb-dl { display: grid; grid-template-columns: 250px 1fr; gap: 0; margin: 0; border-top: 1px solid var(--line); }
.vb-dl dt, .vb-dl dd { margin: 0; padding: 7px 0; border-bottom: 1px solid #f0f2f5; }
.vb-dl dt { color: var(--ink2); padding-right: 12px; }
.vb-dl code { font-size: 11px; color: #667385; background: #f1f3f6; padding: 0 4px; border-radius: 3px; }
.vb-id { font-size: 12px; }
.vb-scroll { overflow-x: auto; }
.vb-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.vb-table th, .vb-table td { text-align: left; padding: 9px 12px 9px 0; border-bottom: 1px solid #f0f2f5; vertical-align: top; }
.vb-table thead th { font-size: 12px; color: var(--ink3); border-bottom: 1px solid #d9dee5; font-weight: 600; padding-top: 4px; }
.vb-num { text-align: right !important; white-space: nowrap; }
.vb-table td.vb-num:last-child, .vb-table th.vb-num:last-child { padding-right: 0; }
.vb-pos { color: var(--buy); } .vb-neg { color: var(--sell); }
.vb-rows tbody tr[data-open] { cursor: pointer; transition: background .1s; }
.vb-rows tbody tr[data-open]:hover { background: #f4f8f8; }
.vb-ended td { color: var(--ink3); }
.vb-src { font-size: 12px; background: #eef1f5; border-radius: 4px; padding: 0 6px; font-weight: 500; }
.vb-src-k { background: #fff1d1; color: #6a4400; font-weight: 600; }
.vb-cms { margin-top: 4px; }
.vb-cm { display: inline-block; font-size: 11px; background: #eef1f5; color: var(--ink2); border-radius: 4px; padding: 0 5px; margin: 0 4px 2px 0; white-space: nowrap; }
.vb-cm i { color: var(--ink3); font-style: normal; font-weight: 600; }
.vb-note { margin: 8px 0 0; font-size: 12px; }
.vb-chart { border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; background: #fff; }
.vb-legend { display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: 12px; margin: 8px 0 0; color: var(--ink2); }
.vb-ln { display: inline-block; width: 20px; height: 0; border-top: 2px solid #0f172a; vertical-align: middle; }
.vb-ln-dash { border-top: 2px dashed #94a3b8; }
.vb-ret { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
.vb-rt { border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; background: #fff; }
.vb-rt h3 { margin: 0 0 6px; font-size: 13px; font-weight: 650; display: flex; flex-direction: column; }
.vb-rt h3 small { font-weight: 400; color: var(--ink3); font-size: 12px; }
.vb-rt > div { display: flex; justify-content: space-between; align-items: baseline; font-size: 13px; padding: 2px 0; color: var(--ink2); }
.vb-rt .vb-diff { margin-top: 4px; padding-top: 5px; border-top: 1px solid var(--line); color: var(--ink); }
.vb-rt .vb-diff b { font-size: 16px; }
.vb-rt-open { border-style: dashed; background: #fafbfc; }
.vb-open { margin: 10px 0 14px; text-align: center; }
.vb-callout { margin: 16px 0 0; padding: 12px 14px; background: #f5f7f9; border-radius: 8px; color: var(--ink2); }
.vb-text { font-size: 15px; margin: 16px 0 0; max-width: 62ch; }
.vb-ok { color: var(--buy); font-weight: 600; }
.vb-bars { list-style: none; margin: 0; padding: 0; }
.vb-bars li { display: grid; grid-template-columns: 170px 1fr 260px; gap: 12px; align-items: center; padding: 4px 0; }
.vb-bar { background: #eef1f5; border-radius: 4px; height: 8px; }
.vb-bar i { display: block; height: 100%; background: var(--accent); border-radius: 4px; }
.vb-mrow { display: grid; grid-template-columns: 110px 80px 1fr; gap: 10px; align-items: center; text-decoration: none; padding: 7px 10px; margin: 0 -10px; border-radius: 8px; }
.vb-mrow:hover { background: #f3f6f9; }
.vb-md { font-weight: 600; }
.vb-mlist li { border: 0; padding: 0; }
.vb-pane-empty { text-align: center; padding: 80px 20px; }
.vb-pane-empty h1 { font-size: 18px; margin: 12px 0 4px; }
@media (max-width: 1279px) { .vb-app { grid-template-columns: 190px 340px minmax(0, 1fr); } .vb-dl { grid-template-columns: 180px 1fr; } .vb-bars li { grid-template-columns: 130px 1fr 200px; } .vb-ret { grid-template-columns: repeat(2, 1fr); } .vb-article { padding: 24px 24px 48px; } }
`;

  window.VARIANTS.B = {
    name: 'Posteingang',
    render(root, route) {
      ensureStyle();
      applyRoute(route);
      buildShell(root);
      drawAll();
    },
  };
})();
