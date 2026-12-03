// PROTOTYP – Wegwerf-Code. Variante C „Suche und Gruppierung“.
// Suche zuerst, eine Arbeitsfläche, keine Seitenleiste: dunkle Kopfzeile mit globaler Suche und Statusampel,
// darunter Arbeitsflächen-Tabs (jede geöffnete Entität ein Tab, nur im Speicher). Start = Gruppierungsansicht.
// Zustand (Gruppierung, Facetten, Unterreiter) liegt im Hash-Query, Tabs in Modulvariablen.
(function () {
  'use strict';
  const CT = window.CT;
  const h = CT.esc, fd = CT.fmtDate;
  const $ = (sel, el = document) => el.querySelector(sel);

  const PARTY = { D: 'Demokraten', R: 'Republikaner', I: 'Unabhängig' };
  const CHAMBER = { house: 'House', senate: 'Senate', joint: 'Joint' };
  const CTYPE = { standing: 'Ständiger Ausschuss', select: 'Sonderausschuss', joint: 'Gemeinsamer Ausschuss' };
  const ROLE_RANK = { chair: 0, vice_chair: 1, ranking_member: 2, ex_officio: 3, member: 4 };
  const SEV = { fehler: ['Fehler', '■'], warnung: ['Warnung', '▲'], info: ['Info', '●'] };
  const AMOUNT_CLASSES = ['bis $15k', '$15k – 100k', '$100k – 500k', 'über $500k'];
  const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

  // ---------- Zustand im Speicher ----------
  let rootEl = null, activeKey = 'start', openFacet = null, pendingFocus = null, globalsBound = false;
  const tabs = [
    { key: 'start', kind: '', label: 'Seit letztem Besuch', hash: '#/start', fixed: true },
    { key: 'trades', kind: '', label: 'Alle Trades', hash: '#/trades', fixed: true },
  ];
  const groupOpen = new Map();
  const memo = new Map();

  const M = (id) => CT.memberById[id];
  const CM = (code) => CT.committeeByCode[code];
  const shortCommittee = (c) => c.name.replace(/^(House|Senate) /, '');

  // ---------- Abgeleitete Werte je Trade (einmal berechnet) ----------
  const amountClass = (t) => {
    const lo = CT.amountRange(t.amount).low;
    return lo < 15000 ? AMOUNT_CLASSES[0] : lo < 100000 ? AMOUNT_CLASSES[1] : lo < 500000 ? AMOUNT_CLASSES[2] : AMOUNT_CLASSES[3];
  };
  const hasPrices = (t) => !!t.symbol && (t.assetType === 'Stock' || t.assetType === 'ETF') && !!CT.prices[t.symbol];
  function info(t) {
    let i = memo.get(t.id);
    if (i) return i;
    const sec = t.symbol ? CT.securityBySymbol[t.symbol] : null;
    i = {
      m: M(t.senateID), sec, sector: (sec && sec.sector) || 'Ohne Klassifikation',
      cmtCodes: [...new Set(CT.membershipsAt(t.senateID, t.transactionDate).map((x) => x.code))],
      ret: hasPrices(t) ? CT.returnsFor(t) : null, cls: amountClass(t), isNew: CT.isNew(t),
    };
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
  const amt = (a) => { const r = CT.amountRange(a), f = (n) => n >= 1e6 ? +(n / 1e6).toFixed(1) + ' Mio.' : Math.round(n / 1000) + 'k'; return `${f(r.low)}–${f(r.high)}`; };
  const money = (n) => n >= 1e6 ? '$' + (n / 1e6).toFixed(1) + ' Mio.' : '$' + Math.round(n / 1000) + 'k';
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  // ---------- kleine HTML-Bausteine ----------
  const badge = (p) => `<span class="vc-party" style="--pc:${CT.partyColor(p)}" title="${h(PARTY[p])}">${h(p)}</span>`;
  const memberLink = (id) => { const m = M(id); return `<a class="vc-ent" href="${CT.link.member(id)}">${badge(m.party)}<span>${h(m.name)}</span></a>`; };
  const typeBadge = (t) => {
    const k = t.type === 'Purchase' ? ['buy', '▲'] : /^Sale/.test(t.type) ? ['sell', '▼'] : ['oth', '⇄'];
    return `<span class="vc-type vc-${k[0]}"><span aria-hidden="true">${k[1]}</span> ${h(CT.typeLabel(t.type))}</span>`;
  };
  const newPill = () => '<span class="vc-new">NEU</span>';
  const empty = (title, text, action = '') => `<div class="vc-empty" role="status"><div class="vc-empty-mark" aria-hidden="true">∅</div><h3>${h(title)}</h3><p>${text}</p>${action}</div>`;
  const notFound = (kind, id) => empty(`${kind} nicht gefunden`, `„${h(id)}“ gibt es in den Daten nicht (mehr).`, '<a class="vc-btn" href="#/start">Zu „Seit letztem Besuch“</a>');
  const stat = (label, value, sub = '') => `<div class="vc-stat"><div class="vc-stat-l">${label}</div><div class="vc-stat-v">${value}</div>${sub ? `<div class="vc-stat-s">${sub}</div>` : ''}</div>`;
  const dl = (rows) => `<dl class="vc-dl">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v === '' || v == null ? '<span class="vc-mute">–</span>' : v}</dd>`).join('')}</dl>`;

  // ---------- Hash-Query als Zustand ----------
  function hashWith(patch) {
    const p = CT.parseRoute().params;
    for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, v); }
    const base = location.hash.replace(/\?.*$/, '') || '#/start';
    const q = p.toString();
    return base + (q ? '?' + q : '');
  }
  function setParams(patch) {
    const a = document.activeElement;
    pendingFocus = a && a.dataset ? a.dataset.fk || null : null;
    const y = window.scrollY;
    history.replaceState(null, '', location.search + hashWith(patch));
    render(rootEl, CT.parseRoute());
    window.scrollTo(0, y);
  }

  // ---------- Facetten ----------
  const FACETS = [
    { key: 'kammer', label: 'Kammer', vals: (t) => [t.chamber], name: (v) => CHAMBER[v] },
    { key: 'partei', label: 'Partei', vals: (t, i) => [i.m.party], name: (v) => PARTY[v] },
    { key: 'typ', label: 'Typ', vals: (t) => [CT.typeLabel(t.type)], name: (v) => v },
    { key: 'betrag', label: 'Betragsklasse', vals: (t, i) => [i.cls], name: (v) => v, order: AMOUNT_CLASSES },
    { key: 'sektor', label: 'Sektor', vals: (t, i) => [i.sector], name: (v) => v },
    { key: 'ausschuss', label: 'Ausschuss am Handelsdatum', vals: (t, i) => i.cmtCodes.length ? i.cmtCodes : ['~'],
      name: (v) => v === '~' ? 'Ohne Ausschuss' : CM(v).name },
  ];
  const selOf = (P, key) => (P.get(key) || '').split('|').filter(Boolean);
  function applyFilters(all, P, skip) {
    const sel = FACETS.map((f) => [f, selOf(P, f.key)]).filter(([f, s]) => f.key !== skip && s.length);
    const df = P.get('zt') === 'handel' ? 'transactionDate' : 'disclosureDate';
    const von = P.get('von'), bis = P.get('bis');
    return all.filter((t) => {
      const i = info(t);
      for (const [f, s] of sel) if (!f.vals(t, i).some((v) => s.includes(v))) return false;
      if (skip !== 'zeit') { if (von && t[df] < von) return false; if (bis && t[df] > bis) return false; }
      if (skip !== 'neu' && P.get('neu') === '1' && !i.isNew) return false;
      return true;
    });
  }
  function facetHTML(f, all, P) {
    const sel = selOf(P, f.key);
    const counts = new Map();
    for (const t of all) for (const v of f.vals(t, info(t))) if (!counts.has(v)) counts.set(v, 0);
    for (const t of applyFilters(all, P, f.key)) for (const v of new Set(f.vals(t, info(t)))) counts.set(v, counts.get(v) + 1);
    const vs = [...counts.keys()].sort(f.order ? (a, b) => f.order.indexOf(a) - f.order.indexOf(b) : (a, b) => counts.get(b) - counts.get(a) || f.name(a).localeCompare(f.name(b)));
    return `<details class="vc-facet" data-facet="${f.key}"${openFacet === f.key ? ' open' : ''}>
      <summary data-fk="sum-${f.key}"${sel.length ? ' data-on="1"' : ''}>${f.label}${sel.length ? ` <b>${sel.length}</b>` : ''}</summary>
      <fieldset class="vc-panel"><legend class="vc-sr">${f.label}</legend>${vs.map((v, n) => `
        <label class="vc-opt${counts.get(v) ? '' : ' vc-zero'}"><input type="checkbox" data-fk="cb-${f.key}-${n}" data-facet-cb="${f.key}" value="${h(v)}"${sel.includes(v) ? ' checked' : ''}><span>${h(f.name(v))}</span><span class="vc-n">${counts.get(v)}</span></label>`).join('')}
      </fieldset></details>`;
  }
  function periodFacetHTML(P) {
    const von = P.get('von') || '', bis = P.get('bis') || '', zt = P.get('zt') === 'handel' ? 'handel' : 'melde';
    const on = von || bis;
    const lbl = on ? `${zt === 'handel' ? 'Handel' : 'Meldung'} ${von ? fd(von).slice(0, 5) + '.' : '…'}–${bis ? fd(bis).slice(0, 5) + '.' : '…'}` : 'Zeitraum';
    const pre = (days, t) => `<button type="button" class="vc-btn vc-sm" data-set="von=${CT.addDays(CT.TODAY, -days)}&bis=">${t}</button>`;
    return `<details class="vc-facet" data-facet="zeit"${openFacet === 'zeit' ? ' open' : ''}>
      <summary data-fk="sum-zeit"${on ? ' data-on="1"' : ''}>${lbl}</summary>
      <div class="vc-panel vc-period">
        <label>Datum nach<select data-fk="zt" data-param="zt"><option value="melde"${zt === 'melde' ? ' selected' : ''}>Meldedatum</option><option value="handel"${zt === 'handel' ? ' selected' : ''}>Handelsdatum</option></select></label>
        <div class="vc-period-row"><label>von<input type="date" data-fk="von" data-param="von" value="${h(von)}"></label><label>bis<input type="date" data-fk="bis" data-param="bis" value="${h(bis)}"></label></div>
        <div class="vc-period-row">${pre(7, '7 Tage')}${pre(30, '30 Tage')}${pre(90, '90 Tage')}<button type="button" class="vc-btn vc-sm" data-set="von=${CT.LAST_VISIT}&bis=">seit Besuch</button><button type="button" class="vc-btn vc-sm" data-set="von=&bis=">alle</button></div>
      </div></details>`;
  }

  // ---------- Gruppierungen ----------
  const GROUPS = {
    member: { label: 'Abgeordnete(r)', omit: 'member', keys: (t, i) => [{ k: t.senateID, label: i.m.name, party: i.m.party, href: CT.link.member(t.senateID) }] },
    security: { label: 'Wertpapier', omit: 'wp', keys: (t, i) => t.symbol
      ? [{ k: t.symbol, label: `${t.symbol} · ${i.sec ? i.sec.name : t.assetDescription}`, href: CT.link.security(t.symbol) }]
      : [{ k: '~' + t.assetDescription, label: `${t.assetDescription} (ohne Symbol)` }] },
    sector: { label: 'Sektor', keys: (t, i) => [{ k: i.sector, label: i.sector }] },
    committee: { label: 'Ausschuss am Handelsdatum', keys: (t, i) => i.cmtCodes.length
      ? i.cmtCodes.map((c) => ({ k: c, label: CM(c).name, href: CT.link.committee(c) })) : [{ k: '~', label: 'Ohne Ausschuss' }] },
    filing: { label: 'PTR-Meldung', keys: (t, i) => [{ k: t.link, label: `${i.m.name} · ${fd(t.disclosureDate)}`, href: t.link, ext: true, sort: t.disclosureDate }] },
  };
  const GROUP_KEYS = Object.keys(GROUPS);
  const groupOf = (P, def) => { const g = P.get('group'); return g === 'flat' || GROUPS[g] ? g : def; };
  function seg(label, options, current, param) {
    return `<div class="vc-seg-ctl" role="group" aria-label="${h(label)}"><span class="vc-seg-l">${h(label)}</span>${options.map(([v, t]) =>
      `<button type="button" data-fk="seg-${param}-${v}" data-set="${param}=${v}" aria-pressed="${v === current}">${h(t)}</button>`).join('')}</div>`;
  }
  const groupCtl = (cur, flat) => seg('Gruppieren nach', (flat ? [['flat', 'Flach']] : []).concat(GROUP_KEYS.map((k) => [k, GROUPS[k].label])), cur, 'group');

  // ---------- Tradetabelle ----------
  const wpCell = (t) => {
    const tag = t.assetType !== 'Stock' && t.assetType !== 'ETF' ? ` <span class="vc-tag">${t.assetType === 'Stock Option' ? 'Option' : t.assetType === 'Government Bond' ? 'Anleihe' : h(t.assetType)}</span>` : '';
    return (t.symbol ? `<a class="vc-sym" href="${CT.link.security(t.symbol)}">${h(t.symbol)}</a>` : '<span class="vc-sym vc-nosym">kein Symbol</span>')
      + ` <span class="vc-mute">${h(t.assetDescription)}</span>${tag}`;
  };
  const retCell = (t, i) => {
    if (!i.ret) return '<span class="vc-mute" title="Kein Kurs verfügbar">–</span>';
    const r = i.ret[i.ret.length - 1];
    return `<span class="vc-ret" title="Differenz zu SPY ${CT.fmtPct(r.diff)}">${CT.fmtPct(r.stock)}</span> <span class="vc-mute">SPY ${CT.fmtPct(r.spy)}</span>`;
  };
  const COLS = {
    melde: ['Gemeldet', (t, i) => `<a class="vc-date" href="${CT.link.trade(t.id)}">${fd(t.disclosureDate)}</a>${i.isNew ? ' ' + newPill() : ''}`],
    handel: ['Handel', (t) => fd(t.transactionDate)],
    member: ['Abgeordnete(r)', (t) => memberLink(t.senateID)],
    wp: ['Wertpapier', wpCell],
    typ: ['Typ', typeBadge],
    betrag: ['Betrag', (t) => `<span title="${h(t.amount)}">${amt(t.amount)}</span>`, 'r'],
    owner: ['Besitz', (t) => t.owner ? h(t.owner) : '<span class="vc-mute">–</span>'],
    rendite: ['Rendite seit Handel', retCell, 'r'],
  };
  function tradeTable(list, omit = [], current = null) {
    const cols = Object.keys(COLS).filter((c) => !omit.includes(c));
    return `<div class="vc-tablewrap"><table class="vc-table"><thead><tr>${cols.map((c) => `<th scope="col"${COLS[c][2] ? ' class="vc-r"' : ''}>${COLS[c][0]}</th>`).join('')}</tr></thead><tbody>${list.map((t) => {
      const i = info(t);
      return `<tr data-href="${CT.link.trade(t.id)}"${t.id === current ? ' aria-current="true" class="vc-cur"' : ''}>${cols.map((c) => `<td${COLS[c][2] ? ' class="vc-r"' : ''}>${COLS[c][1](t, i)}</td>`).join('')}</tr>`;
    }).join('')}</tbody></table></div>`;
  }
  function groupedHTML(list, gkey, ctx, omit = []) {
    if (gkey === 'flat') return tradeTable(list, omit);
    const G = GROUPS[gkey], map = new Map();
    for (const t of list) for (const g of G.keys(t, info(t))) { if (!map.has(g.k)) map.set(g.k, { ...g, list: [] }); map.get(g.k).list.push(t); }
    const groups = [...map.values()].sort(gkey === 'filing' ? (a, b) => b.sort.localeCompare(a.sort) : (a, b) => b.list.length - a.list.length || a.label.localeCompare(b.label));
    const body = groups.map((g, n) => {
      const key = `${ctx}|${gkey}|${g.k}`, s = sums(g.list);
      const open = groupOpen.has(key) ? groupOpen.get(key) : n < 3;
      return `<details class="vc-group" data-gk="${h(key)}"${open ? ' open' : ''}><summary data-fk="grp-${n}">
        <span class="vc-chev" aria-hidden="true">›</span>
        <span class="vc-g-title">${g.party ? badge(g.party) : ''}<span>${h(g.label)}</span></span>
        <span class="vc-g-sum"><b>${s.n}</b> ${s.n === 1 ? 'Trade' : 'Trades'}</span>
        <span class="vc-g-sum"><span class="vc-buy">▲ ${s.buy}</span> <span class="vc-sell">▼ ${s.sell}</span><span class="vc-sr"> Käufe und Verkäufe</span></span>
        <span class="vc-g-sum vc-g-amt">${money(s.lo)} – ${money(s.hi)}</span>
        ${g.href ? `<a class="vc-g-open" href="${h(g.href)}"${g.ext ? ' target="_blank" rel="noopener"' : ''} aria-label="${g.ext ? 'Meldung im Original öffnen' : 'Öffnen'}: ${h(g.label)}">${g.ext ? 'PDF ↗' : 'Öffnen →'}</a>` : ''}
      </summary>${tradeTable(g.list, omit.concat(G.omit || []))}</details>`;
    }).join('');
    return `<div class="vc-group-tools"><span class="vc-mute">${plural(groups.length, 'Gruppe', 'Gruppen')}${gkey === 'committee' ? ' (ein Trade zählt in jedem Ausschuss, dem der Abgeordnete am Handelsdatum angehörte)' : ''}</span>
      <button type="button" class="vc-link-btn" data-all="open">alle aufklappen</button><button type="button" class="vc-link-btn" data-all="close">alle zuklappen</button></div>${body}`;
  }
  function tradesBlock(list, P, def, ctx, omit = [], noEmptyText) {
    const g = groupOf(P, def);
    if (!list.length) return empty('Keine Trades', noEmptyText || 'Für diese Auswahl liegen keine Trades vor.');
    return `<div class="vc-toolbar">${groupCtl(g, true)}</div>${groupedHTML(list, g, ctx, omit)}`;
  }

  // ---------- Zeitstrahl ----------
  const AX0 = '2025-01-01', AX1 = '2026-12-31';
  const axPct = (d) => Math.max(0, Math.min(100, CT.daysBetween(AX0, d) / CT.daysBetween(AX0, AX1) * 100));
  function timeline(rows, markers = []) {
    const ticks = [];
    for (const y of [2025, 2026]) for (const mo of [1, 4, 7, 10]) ticks.push([`${y}-${String(mo).padStart(2, '0')}-01`, { 1: 'Jan', 4: 'Apr', 7: 'Jul', 10: 'Okt' }[mo] + ' ' + String(y).slice(2)]);
    const marks = [{ date: CT.TODAY, label: 'heute', cls: 'today' }].concat(markers);
    const body = rows.map((r) => `<div class="vc-tl-row"><div class="vc-tl-label">${r.label}</div><div class="vc-tl-track">${r.segs.map((s) => {
      const to = s.to || AX1, l = axPct(s.from), w = Math.max(axPct(to) - l, 0.5);
      const txt = `${r.plain || ''} ${CT.ROLE_LABEL[s.role]}, ${fd(s.from)} bis ${s.to ? fd(s.to) : 'offen'}${s.source === 'korrektur' ? ', Korrektur: ' + (s.note || '') : ''}`;
      return `<span class="vc-s vc-role-${s.role}${s.source === 'korrektur' ? ' vc-corr' : ''}${s.to ? '' : ' vc-open'}" style="left:${l}%;width:${w}%" title="${h(txt)}"><span class="vc-s-t">${s.source === 'korrektur' ? '⚑ ' : ''}${h(CT.ROLE_LABEL[s.role])}</span><span class="vc-sr">${h(txt)}</span></span>`;
    }).join('')}</div></div>`).join('');
    return `<div class="vc-tl" role="group" aria-label="Zeitstrahl der Mitgliedschaften 2025 bis 2026">
      <div class="vc-tl-axis">${ticks.map(([d, t]) => `<span style="left:${axPct(d)}%">${t}</span>`).join('')}${marks.map((m, n) => `<b class="vc-mk-${m.cls}" style="left:${axPct(m.date)}%;top:${n ? 0 : 0}px">${h(m.label)}</b>`).join('')}</div>
      <div class="vc-tl-plot" aria-hidden="true">${ticks.map(([d]) => `<i style="left:${axPct(d)}%"></i>`).join('')}${marks.map((m) => `<u class="vc-mk-${m.cls}" style="left:${axPct(m.date)}%"></u>`).join('')}</div>
      ${body}
      <div class="vc-tl-legend"><span><i class="vc-role-chair"></i>Chair</span><span><i class="vc-role-vice_chair"></i>Vice Chair</span><span><i class="vc-role-ranking_member"></i>Ranking Member</span><span><i class="vc-role-ex_officio"></i>Ex officio</span><span><i class="vc-role-member"></i>Mitglied</span><span><i class="vc-corr-key"></i>⚑ Korrektur (Handeintrag)</span></div></div>`;
  }
  function memberTimeline(id, markers) {
    const ms = CT.membershipsOf(id), codes = [...new Set(ms.map((x) => x.code))].sort((a, b) => CT.committees.indexOf(CM(a)) - CT.committees.indexOf(CM(b)));
    if (!ms.length) return empty('Keine Mitgliedschaften', 'Für diese Person sind in den Politikerprofilen keine Ausschüsse erfasst.');
    return timeline(codes.map((c) => ({ plain: CM(c).name, label: `<a href="${CT.link.committee(c)}">${CM(c).level === 'sub' ? '<span class="vc-mute" aria-hidden="true">↳ </span>' : ''}${h(shortCommittee(CM(c)))}</a>`, segs: ms.filter((x) => x.code === c) })), markers);
  }

  // ---------- Steckbrief-Gerüst ----------
  function steckbrief({ kind, title, meta, kpis, base, cur, subtabs, body }) {
    return `<article class="vc-sb">
      <header class="vc-sb-head"><p class="vc-kind">${h(kind)}</p><h1>${title}</h1><div class="vc-sb-meta">${meta}</div>${kpis ? `<div class="vc-stats">${kpis}</div>` : ''}</header>
      <nav class="vc-sub" aria-label="Unterreiter"><ul>${subtabs.map(([k, t, n]) => `<li><a href="${base}${k ? '?r=' + k : ''}"${k === cur ? ' aria-current="page"' : ''}>${t}${n != null ? ` <span class="vc-n">${n}</span>` : ''}</a></li>`).join('')}</ul></nav>
      <div class="vc-sb-body">${body}</div></article>`;
  }
  const card = (title, body, cls = '') => `<section class="vc-card ${cls}">${title ? `<h2>${title}</h2>` : ''}${body}</section>`;
  const subOf = (P, valid) => { const r = P.get('r') || ''; return valid.includes(r) ? r : ''; };

  // ---------- Start: Seit letztem Besuch ----------
  function startView(route) {
    const P = route.params, all = CT.trades.filter((t) => CT.isNew(t));
    const day = P.get('day'), list = day ? all.filter((t) => t.disclosureDate === day) : all, g = groupOf(P, 'member'), s = sums(all);
    const days = []; for (let d = CT.addDays(CT.LAST_VISIT, -7); d <= CT.DATA_UNTIL; d = CT.addDays(d, 1)) days.push(d);
    const cnt = (d) => CT.trades.filter((t) => t.disclosureDate === d).length;
    const max = Math.max(...days.map(cnt), 1), W = 960, Hh = 176, L = 8, T = 30, B = 42, slot = (W - 2 * L) / days.length, bw = slot * 0.62;
    const bars = days.map((d, n) => {
      const c = cnt(d), isN = d > CT.LAST_VISIT, bh = c ? Math.max(4, c / max * (Hh - T - B)) : 0, x = L + n * slot + (slot - bw) / 2, y = Hh - B - bh;
      const wd = WD[new Date(d + 'T00:00:00Z').getUTCDay()], sel = day === d;
      const inner = `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(bh, 1.5).toFixed(1)}" rx="3" class="vc-bar${isN ? ' vc-bar-new' : ''}${sel ? ' vc-bar-sel' : ''}"/>`
        + `<text x="${(x + bw / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" class="vc-bar-n">${c || ''}</text>`
        + `<text x="${(x + bw / 2).toFixed(1)}" y="${Hh - 24}" text-anchor="middle" class="vc-bar-d">${wd}</text><text x="${(x + bw / 2).toFixed(1)}" y="${Hh - 10}" text-anchor="middle" class="vc-bar-d">${d.slice(8)}.${d.slice(5, 7)}.</text>`;
      return isN && c ? `<a class="vc-bar-a" href="${hashWith({ day: sel ? '' : d })}" aria-label="${fd(d)}: ${plural(c, 'neuer Trade', 'neue Trades')}${sel ? ', Filter aktiv, erneut wählen zum Aufheben' : ', nach diesem Meldetag filtern'}">${inner}</a>` : `<g>${inner}</g>`;
    }).join('');
    const bx = L + 8 * slot;
    const timelineSvg = `<svg viewBox="0 0 ${W} ${Hh}" width="100%" role="group" aria-label="Meldungen pro Tag, neue Tage seit dem letzten Besuch hervorgehoben">
      <line x1="${L}" x2="${W - L}" y1="${Hh - B}" y2="${Hh - B}" class="vc-axis"/><line x1="${bx}" x2="${bx}" y1="6" y2="${Hh - B}" class="vc-divider"/>
      <text x="${bx - 8}" y="16" text-anchor="end" class="vc-bar-d">vorher</text><text x="${bx + 8}" y="16" class="vc-bar-d vc-strong">seit letztem Besuch (${fd(CT.LAST_VISIT)})</text>${bars}</svg>`;
    return `<div class="vc-page-head"><div><h1>Seit letztem Besuch</h1><p class="vc-lede">${plural(s.n, 'neuer Trade', 'neue Trades')} aus ${plural(s.filings.size, 'Meldung', 'Meldungen')} von ${plural(s.members.size, 'Abgeordnetem', 'Abgeordneten')}, gemeldet seit dem ${fd(CT.LAST_VISIT)}. Daten bis ${fd(CT.DATA_UNTIL)}.</p></div>
        <a class="vc-btn" href="${CT.link.trades('neu=1')}">Als Tabelle mit Filtern →</a></div>
      <div class="vc-start-top">
        ${card('Meldungen pro Tag', timelineSvg + `<p class="vc-hint">Balken wählen, um die Gruppen auf einen Meldetag einzuschränken.</p>`, 'vc-tl-card')}
        <section class="vc-card vc-kpis" aria-label="Summen"><div class="vc-stats vc-stats-col">
          ${stat('Käufe / Verkäufe', `<span class="vc-buy">▲ ${s.buy}</span> <span class="vc-sell">▼ ${s.sell}</span>`)}
          ${stat('Betragsspanne', `${money(s.lo)} – ${money(s.hi)}`, 'Summe der angegebenen Spannen')}
          ${stat('Größter neuer Trade', h(amt(all.slice().sort((a, b) => CT.amountRange(b.amount).high - CT.amountRange(a.amount).high)[0].amount)))}
        </div></section></div>
      <div class="vc-toolbar">${seg('Gruppieren nach', GROUP_KEYS.map((k) => [k, GROUPS[k].label]), g, 'group')}${day ? `<span class="vc-chip">Meldetag ${fd(day)} <a href="${hashWith({ day: '' })}" aria-label="Meldetag-Filter aufheben">×</a></span>` : ''}</div>
      ${list.length ? groupedHTML(list, g, 'start') : empty('Keine neuen Trades', 'Seit dem letzten Besuch wurde nichts gemeldet.', '<a class="vc-btn" href="#/trades">Alle Trades ansehen</a>')}`;
  }

  // ---------- Alle Trades ----------
  function tradesView(route) {
    const P = route.params, all = CT.trades, list = applyFilters(all, P, null);
    const keys = FACETS.map((f) => f.key).concat(['zt', 'von', 'bis', 'neu']);
    const active = keys.some((k) => k !== 'zt' && P.get(k));
    const newCount = applyFilters(all, P, 'neu').filter((t) => info(t).isNew).length;
    return `<div class="vc-page-head"><div><h1>Alle Trades</h1><p class="vc-lede">${plural(all.length, 'Trade', 'Trades')} seit dem 119. Kongress, ${plural(CT.filings.length, 'Meldung', 'Meldungen')}.</p></div></div>
      <section class="vc-card vc-filterbar" aria-label="Facetten">
        <div class="vc-facets">${FACETS.map((f) => facetHTML(f, all, P)).join('')}${periodFacetHTML(P)}
          <button type="button" class="vc-toggle" data-fk="neu" data-set="neu=${P.get('neu') === '1' ? '' : '1'}" aria-pressed="${P.get('neu') === '1'}">Nur neue <span class="vc-n">${newCount}</span></button></div>
        <div class="vc-filter-foot"><span><b>${list.length}</b> von ${all.length} Trades</span>${active ? `<button type="button" class="vc-link-btn" data-set="${keys.map((k) => k + '=').join('&')}">Filter zurücksetzen</button>` : ''}</div>
      </section>
      ${list.length ? `<div class="vc-toolbar">${groupCtl(groupOf(P, 'flat'), true)}</div>${groupedHTML(list, groupOf(P, 'flat'), 'trades')}`
        : empty('Keine Trades für diese Auswahl', 'Die Facetten schließen sich gegenseitig aus. Lockere einen Filter oder setze alle zurück.', `<button type="button" class="vc-btn" data-set="${keys.map((k) => k + '=').join('&')}">Filter zurücksetzen</button>`)}`;
  }

  // ---------- Rendite und Kurs ----------
  function returnsHTML(t) {
    const r = info(t).ret;
    if (!r) return '';
    return `<table class="vc-table vc-ret-table"><thead><tr><th scope="col">Zeitraum ab Handel</th><th scope="col" class="vc-r">${h(t.symbol)}</th><th scope="col" class="vc-r">SPY</th><th scope="col" class="vc-r">Differenz</th></tr></thead><tbody>${r.map((x) => x.stock === null
      ? `<tr><th scope="row">${x.h} Tage</th><td colspan="3" class="vc-mute">noch offen (Frist endet nach dem letzten Kurs)</td></tr>`
      : `<tr><th scope="row">${x.h === 'heute' ? 'bis heute' : x.h + ' Tage'}</th><td class="vc-r">${CT.fmtPct(x.stock)}</td><td class="vc-r">${CT.fmtPct(x.spy)}</td><td class="vc-r"><b>${CT.fmtPct(x.diff)}</b></td></tr>`).join('')}</tbody></table>`;
  }
  function noPriceHint(t) {
    const link = t.symbol ? ` Der Basiswert <a href="${CT.link.security(t.symbol)}">${h(t.symbol)}</a> hat einen Kurs.` : '';
    const why = !t.symbol ? 'Der Trade hat kein Symbol, daher gibt es weder Kurs noch Klassifikation.'
      : t.assetType === 'Stock Option' ? 'Das ist eine Option. Ihr Kurs und eine Rendite daraus lassen sich nicht aus den Aktienkursen ableiten.'
      : t.assetType === 'Government Bond' ? 'Anleihen haben keine EOD-Kurse in den Daten.' : 'Für diesen Asset-Typ liegen keine Kurse vor.';
    return `<div class="vc-note">${why}${link} <a href="#/meldungen">Siehe Meldungen</a>.</div>`;
  }

  // ---------- Trade ----------
  function tradeView(route) {
    const t = CT.tradeById[route.id];
    if (!t) return notFound('Trade', route.id);
    const i = info(t), f = CT.filingOf(t), r = subOf(route.params, ['mitgliedschaften', 'kurs', 'meldung']), ms = CT.membershipsAt(t.senateID, t.transactionDate);
    const lag = CT.reportingLag(t), res = i.ret && i.ret[i.ret.length - 1];
    const memList = ms.length ? `<ul class="vc-list">${ms.map((x) => `<li><a href="${CT.link.committee(x.code)}">${h(CM(x.code).name)}</a><span class="vc-role vc-role-${x.role}">${h(CT.ROLE_LABEL[x.role])}</span></li>`).join('')}</ul>` : '<p class="vc-mute">Zum Handelsdatum in keinem Ausschuss.</p>';
    const markers = [{ date: t.transactionDate, label: 'Handel', cls: 'trade' }, { date: t.disclosureDate, label: 'Meldung', cls: 'filing' }];
    const fields = dl([
      ['Symbol', t.symbol ? `<a href="${CT.link.security(t.symbol)}">${h(t.symbol)}</a>` : ''], ['Beschreibung (assetDescription)', h(t.assetDescription)], ['Asset-Typ', h(t.assetType)],
      ['Typ', typeBadge(t)], ['Betrag (amount)', h(t.amount)], ['Besitz (owner)', h(t.owner)], ['Handelsdatum', fd(t.transactionDate)], ['Meldedatum', `${fd(t.disclosureDate)} <span class="vc-mute">(${lag} Tage später)</span>`],
      ['Abgeordnete(r)', memberLink(t.senateID)], ['senateID / Bioguide', h(t.senateID)], ['Wahlbezirk (district)', h(t.district)], ['Kammer', CHAMBER[t.chamber]],
      ['Kursgewinn über 200 $', h(t.capitalGainsOver200USD)], ['Kommentar', h(t.comment)], ['Trade-ID (abgeleitet)', `<code>${h(t.id)}</code>`],
      ['Meldung', `<a href="${h(t.link)}" target="_blank" rel="noopener">Original-PTR öffnen ↗</a>`]]);
    let body;
    if (r === 'mitgliedschaften') body = card(`Mitgliedschaften am Handelsdatum, ${fd(t.transactionDate)}`, memList) + card('Verlauf mit Handels- und Meldedatum', memberTimeline(t.senateID, markers));
    else if (r === 'kurs') body = hasPrices(t)
      ? card(`Kurs ${h(t.symbol)} gegen SPY, 60 Tage vor bis 200 Tage nach dem Handel`, CT.priceChartSVG({ symbol: t.symbol, from: CT.addDays(t.transactionDate, -60), to: CT.addDays(t.transactionDate, 200), markers: [{ date: t.transactionDate, label: 'Handel', color: '#b45309' }, { date: t.disclosureDate, label: 'Meldung', color: '#1d4ed8' }], width: 1300, height: 320, color: '#0d1424', withSpy: t.symbol !== 'SPY' }) + '<p class="vc-hint">Beide Linien sind auf den ersten Tag normiert; SPY gestrichelt.</p>') + card('Rendite seit Handel', returnsHTML(t))
      : card('Kein Kurs', noPriceHint(t));
    else if (r === 'meldung') body = card(`${plural(f.tradeIds.length, 'Trade', 'Trades')} in derselben Meldung`, `<p class="vc-mute vc-pb">${h(i.m.name)}, gemeldet am ${fd(f.disclosureDate)} · <a href="${h(f.link)}" target="_blank" rel="noopener">Original ↗</a></p>` + tradeTable(f.tradeIds.map((x) => CT.tradeById[x]), ['member', 'melde'], t.id), 'vc-flush');
    else body = `<div class="vc-cols"><div>${card('Felder aus FMP', fields)}</div><div class="vc-stack">${card('Rendite seit Handel', i.ret ? returnsHTML(t) : noPriceHint(t))}${card('Ausschüsse am Handelsdatum', memList)}</div></div>`;
    return steckbrief({
      kind: 'Trade', title: `${h(t.symbol || t.assetDescription)} <span class="vc-title-sub">${typeBadge(t)}</span>${i.isNew ? ' ' + newPill() : ''}`,
      meta: `${memberLink(t.senateID)}<span class="vc-sep">·</span>${h(t.assetDescription)}`,
      kpis: stat('Betrag', h(amt(t.amount)), h(t.amount)) + stat('Handel', fd(t.transactionDate)) + stat('Gemeldet', fd(t.disclosureDate), `${lag} Tage Verzug`)
        + stat('Rendite bis heute', res ? CT.fmtPct(res.stock) : '–', res ? `SPY ${CT.fmtPct(res.spy)}` : 'kein Kurs'),
      base: CT.link.trade(t.id), cur: r,
      subtabs: [['', 'Übersicht'], ['mitgliedschaften', 'Mitgliedschaften', ms.length], ['kurs', 'Kurs'], ['meldung', 'Meldung', f.tradeIds.length]], body,
    });
  }

  // ---------- Profil ----------
  function memberView(route) {
    const m = M(route.id);
    if (!m) return notFound('Abgeordnete(r)', route.id);
    const P = route.params, r = subOf(P, ['trades', 'mitgliedschaften']), list = CT.tradesOf(m.bioguide), s = sums(list), now = CT.membershipsAt(m.bioguide, CT.TODAY);
    const bySector = new Map();
    for (const t of list) { const k = info(t).sector; if (!bySector.has(k)) bySector.set(k, []); bySector.get(k).push(t); }
    const sec = [...bySector].sort((a, b) => b[1].length - a[1].length), mx = sec.length ? sec[0][1].length : 1;
    const bars = sec.length ? `<ul class="vc-bars">${sec.map(([k, l]) => { const q = sums(l); return `<li><span class="vc-bars-l">${h(k)}</span><span class="vc-bars-t"><i style="width:${l.length / mx * 100}%"></i></span><span class="vc-bars-v"><b>${l.length}</b> <span class="vc-buy">▲${q.buy}</span> <span class="vc-sell">▼${q.sell}</span></span></li>`; }).join('')}</ul>` : empty('Noch keine Trades', 'Es liegt keine Meldung vor.');
    const mships = CT.membershipsOf(m.bioguide).slice().sort((a, b) => (a.to ? 1 : 0) - (b.to ? 1 : 0) || ROLE_RANK[a.role] - ROLE_RANK[b.role]);
    let body;
    if (r === 'trades') body = tradesBlock(list, P, 'flat', 'm' + m.bioguide, ['member'], 'Von dieser Person liegt noch keine Meldung vor.');
    else if (r === 'mitgliedschaften') body = card('Zeitstrahl', memberTimeline(m.bioguide)) + card('Einträge', mships.length ? `<div class="vc-tablewrap"><table class="vc-table"><thead><tr><th scope="col">Ausschuss</th><th scope="col">Rolle</th><th scope="col">Von</th><th scope="col">Bis</th><th scope="col">Herkunft</th></tr></thead><tbody>${mships.map((x) => `<tr><td><a href="${CT.link.committee(x.code)}">${h(CM(x.code).name)}</a></td><td><span class="vc-role vc-role-${x.role}">${h(CT.ROLE_LABEL[x.role])}</span></td><td>${fd(x.from)}</td><td>${x.to ? fd(x.to) : '<span class="vc-mute">offen</span>'}</td><td>${x.source === 'korrektur' ? `<span class="vc-tag vc-tag-warn">⚑ Korrektur</span> <span class="vc-mute">${h(x.note)}</span>` : '<span class="vc-mute">Quelle</span>'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vc-mute">Keine Einträge.</p>', 'vc-flush');
    else body = `${card('Mitgliedschaften im Verlauf', memberTimeline(m.bioguide))}<div class="vc-cols vc-cols-even">${card('Trades nach Sektor', bars)}${card('Zuletzt gemeldet', list.length ? tradeTable(list.slice(0, 5), ['member', 'handel', 'owner', 'betrag']) + `<p class="vc-pt"><a href="${CT.link.member(m.bioguide)}?r=trades">Alle ${list.length} Trades →</a></p>` : empty('Noch keine Trades', 'Es liegt keine Meldung vor.'), 'vc-flush')}</div>`;
    return steckbrief({
      kind: 'Profil', title: `${h(m.name)}`, meta: `${badge(m.party)}<span>${PARTY[m.party]}</span><span class="vc-sep">·</span><span>${CHAMBER[m.chamber]}, ${h(m.district)}</span><span class="vc-sep">·</span><span>im Amt seit ${fd(m.termStart)}</span><span class="vc-sep">·</span><code>${h(m.bioguide)}</code>`,
      kpis: stat('Trades', s.n, `${list.filter((t) => info(t).isNew).length} neu`) + stat('Käufe / Verkäufe', `<span class="vc-buy">▲ ${s.buy}</span> <span class="vc-sell">▼ ${s.sell}</span>`) + stat('Betragsspanne', s.n ? `${money(s.lo)} – ${money(s.hi)}` : '–') + stat('Ausschüsse heute', now.length, now.some((x) => x.role === 'chair') ? 'mit Vorsitz' : ''),
      base: CT.link.member(m.bioguide), cur: r, subtabs: [['', 'Übersicht'], ['trades', 'Trades', s.n], ['mitgliedschaften', 'Mitgliedschaften', mships.length]], body,
    });
  }

  // ---------- Ausschuss ----------
  function committeeView(route) {
    const c = CM(route.id);
    if (!c) return notFound('Ausschuss', route.id);
    const P = route.params, r = subOf(P, ['mitglieder', 'trades']), ms = CT.membersOfCommittee(c.code), subs = CT.subcommitteesOf(c.code), parent = c.parent ? CM(c.parent) : null;
    const byMember = new Map();
    for (const x of ms) { if (!byMember.has(x.bioguide)) byMember.set(x.bioguide, []); byMember.get(x.bioguide).push(x); }
    const rank = (segs) => (segs.some((x) => !x.to) ? 0 : 10) + Math.min(...segs.map((x) => ROLE_RANK[x.role]));
    const rows = [...byMember].sort((a, b) => rank(b[1]) < rank(a[1]) ? 1 : rank(a[1]) < rank(b[1]) ? -1 : M(a[0]).name.localeCompare(M(b[0]).name));
    const seen = new Set(), during = [];
    for (const x of ms) for (const t of CT.tradesOf(x.bioguide)) if (t.transactionDate >= x.from && (!x.to || t.transactionDate < x.to) && !seen.has(t.id)) { seen.add(t.id); during.push(t); }
    during.sort((a, b) => b.disclosureDate.localeCompare(a.disclosureDate));
    const current = rows.filter(([, s]) => s.some((x) => !x.to)).length;
    let body;
    if (r === 'trades') body = `<p class="vc-note">Trades der Mitglieder, deren Handelsdatum in den Zeitraum ihrer Mitgliedschaft in diesem Ausschuss fällt. Keine Wertung, nur Zuordnung.</p>` + tradesBlock(during, P, 'security', 'c' + c.code, [], 'In den Mitgliedszeiträumen gibt es keine Trades.');
    else if (r === 'mitglieder') body = card('', `<div class="vc-tablewrap"><table class="vc-table"><thead><tr><th scope="col">Mitglied</th><th scope="col">Rolle</th><th scope="col">Von</th><th scope="col">Bis</th><th scope="col">Herkunft</th></tr></thead><tbody>${ms.slice().sort((a, b) => (a.to ? 1 : 0) - (b.to ? 1 : 0) || ROLE_RANK[a.role] - ROLE_RANK[b.role]).map((x) => `<tr><td>${memberLink(x.bioguide)}</td><td><span class="vc-role vc-role-${x.role}">${h(CT.ROLE_LABEL[x.role])}</span></td><td>${fd(x.from)}</td><td>${x.to ? fd(x.to) : '<span class="vc-mute">offen</span>'}</td><td>${x.source === 'korrektur' ? `<span class="vc-tag vc-tag-warn">⚑ Korrektur</span>` : '<span class="vc-mute">Quelle</span>'}</td></tr>`).join('')}</tbody></table></div>`, 'vc-flush');
    else body = `<div class="vc-cols vc-cols-side"><div>${card('Mitglieder im Verlauf', rows.length ? timeline(rows.map(([id, segs]) => ({ plain: M(id).name, label: memberLink(id), segs }))) : empty('Keine Mitglieder', 'Für diesen Ausschuss sind keine Abgeordneten aus der Auswahl erfasst.'))}</div>
      <div class="vc-stack">${card('Aufbau', `${dl([['Kammer', CHAMBER[c.chamber]], ['Art', CTYPE[c.type]], ['Code', `<code>${h(c.code)}</code>`], ['Ebene', c.level === 'sub' ? 'Unterausschuss' : 'Hauptausschuss']])}
        ${parent ? `<h3 class="vc-h3">Übergeordnet</h3><ul class="vc-list"><li><a href="${CT.link.committee(parent.code)}">${h(parent.name)}</a></li></ul>` : ''}
        ${subs.length ? `<h3 class="vc-h3">Unterausschüsse</h3><ul class="vc-list">${subs.map((x) => `<li><a href="${CT.link.committee(x.code)}">${h(x.name)}</a><span class="vc-n">${CT.membersOfCommittee(x.code).length}</span></li>`).join('')}</ul>` : ''}`)}</div></div>`;
    return steckbrief({
      kind: c.level === 'sub' ? 'Unterausschuss' : 'Ausschuss', title: h(c.name), meta: `<span>${CHAMBER[c.chamber]}</span><span class="vc-sep">·</span><span>${CTYPE[c.type]}</span>${parent ? `<span class="vc-sep">·</span><a href="${CT.link.committee(parent.code)}">in ${h(shortCommittee(parent))}</a>` : ''}<span class="vc-sep">·</span><code>${h(c.code)}</code>`,
      kpis: stat('Mitglieder heute', current) + stat('Ehemalige', rows.length - current) + stat('Unterausschüsse', subs.length) + stat('Trades im Zeitraum', during.length, `${sums(during).members.size} Abgeordnete`),
      base: CT.link.committee(c.code), cur: r, subtabs: [['', 'Übersicht'], ['mitglieder', 'Mitglieder', ms.length], ['trades', 'Trades', during.length]], body,
    });
  }

  // ---------- Wertpapier ----------
  function securityView(route) {
    const sec = CT.securityBySymbol[route.id];
    if (!sec) return notFound('Wertpapier', route.id);
    const P = route.params, r = subOf(P, ['kurs', 'trades']), list = CT.tradesOfSymbol(sec.symbol), s = sums(list), last = CT.prices[sec.symbol].slice(-1)[0];
    const first = CT.prices[sec.symbol][0][1];
    const chart = card(`Kurs seit ${fd(CT.CONGRESS_START)} gegen SPY`, CT.priceChartSVG({ symbol: sec.symbol, from: CT.CONGRESS_START, to: CT.DATA_UNTIL, width: 1300, height: 340, color: '#0d1424', withSpy: sec.symbol !== 'SPY',
      markers: list.map((t) => ({ date: t.transactionDate, label: t.type === 'Purchase' ? 'K' : 'V', color: t.type === 'Purchase' ? '#0f7a3d' : '#b4281f' })) }) + '<p class="vc-hint">K = Kauf, V = Verkauf, jeweils am Handelsdatum. SPY gestrichelt, beide Linien normiert.</p>');
    let body;
    if (r === 'trades') body = tradesBlock(list, P, 'flat', 's' + sec.symbol, ['wp'], 'Zu diesem Wertpapier liegt keine Meldung vor.');
    else if (r === 'kurs') body = chart;
    else body = `<div class="vc-cols vc-cols-even">${card('Klassifikation', dl([['Name', h(sec.name)], ['Symbol', h(sec.symbol)], ['Asset-Typ', h(sec.assetType)], ['Sektor', h(sec.sector)], ['Industry', h(sec.industry)], ['SIC', sec.sicCode ? `<code>${h(sec.sicCode)}</code> ${h(sec.sicDescription)}` : '']])
      + `<h3 class="vc-h3">Änderungen der Klassifikation</h3>${sec.classificationChanges.length ? `<ul class="vc-list">${sec.classificationChanges.map((x) => `<li><span>${fd(x.date)} · ${h(x.field)}: ${h(x.from)} → <b>${h(x.to)}</b></span></li>`).join('')}</ul>` : '<p class="vc-mute">Keine Änderung seit Beginn der Aufzeichnung.</p>'}`)}
      ${card('Trades im Überblick', list.length ? `<div class="vc-bars-wrap">${tradeTable(list.slice(0, 6), ['wp', 'owner', 'rendite', 'handel'])}</div>${list.length > 6 ? `<p class="vc-pt"><a href="${CT.link.security(sec.symbol)}?r=trades">Alle ${list.length} Trades →</a></p>` : ''}` : empty('Keine Trades', 'Dieses Wertpapier wurde nicht gemeldet.'), 'vc-flush')}</div>${chart}`;
    return steckbrief({
      kind: 'Wertpapier', title: `${h(sec.symbol)} <span class="vc-title-sub">${h(sec.name)}</span>`, meta: `<span>${h(sec.sector || 'Ohne Klassifikation')}</span>${sec.industry ? `<span class="vc-sep">·</span><span>${h(sec.industry)}</span>` : ''}<span class="vc-sep">·</span><span>${h(sec.assetType)}</span>`,
      kpis: stat('Schlusskurs', '$' + last[1].toFixed(2), fd(last[0])) + stat('Seit Jan. 2025', CT.fmtPct(last[1] / first - 1)) + stat('Trades', s.n, `${s.members.size} Abgeordnete`) + stat('Käufe / Verkäufe', `<span class="vc-buy">▲ ${s.buy}</span> <span class="vc-sell">▼ ${s.sell}</span>`),
      base: CT.link.security(sec.symbol), cur: r, subtabs: [['', 'Übersicht'], ['kurs', 'Kurs'], ['trades', 'Trades', s.n]], body,
    });
  }

  // ---------- Übersichtslisten ----------
  function membersView() {
    const sect = (ch, title) => {
      const ms = CT.members.filter((m) => m.chamber === ch);
      return `<section aria-labelledby="mi-${ch}"><h2 id="mi-${ch}" class="vc-h2">${title} <span class="vc-n">${ms.length}</span></h2><ul class="vc-tiles">${ms.map((m) => {
        const l = CT.tradesOf(m.bioguide), nw = l.filter((t) => info(t).isNew).length, lead = CT.membershipsAt(m.bioguide, CT.TODAY).filter((x) => x.role === 'chair' || x.role === 'ranking_member' || x.role === 'vice_chair')[0];
        return `<li><a class="vc-tile" href="${CT.link.member(m.bioguide)}"><span class="vc-tile-top">${badge(m.party)}<b>${h(m.name)}</b></span><span class="vc-mute">${h(m.district)}${lead ? ` · ${h(CT.ROLE_LABEL[lead.role])} ${h(shortCommittee(CM(lead.code)))}` : ''}</span><span class="vc-tile-n"><b>${l.length}</b> Trades${nw ? ` ${newPill()}` : ''}</span></a></li>`;
      }).join('')}</ul></section>`;
    };
    return `<div class="vc-page-head"><div><h1>Alle Abgeordneten</h1><p class="vc-lede">${CT.members.length} Abgeordnete mit Meldungen im 119. Kongress.</p></div></div>${sect('house', 'House')}${sect('senate', 'Senate')}`;
  }
  function committeesView() {
    const sect = (ch, title) => {
      const mains = CT.committees.filter((c) => c.chamber === ch && !c.parent);
      return `<section aria-labelledby="ci-${ch}"><h2 id="ci-${ch}" class="vc-h2">${title} <span class="vc-n">${mains.length}</span></h2><ul class="vc-tiles vc-tiles-wide">${mains.map((c) => {
        const subs = CT.subcommitteesOf(c.code);
        return `<li class="vc-tile vc-tile-box"><a class="vc-tile-main" href="${CT.link.committee(c.code)}"><b>${h(c.name)}</b><span class="vc-mute">${CTYPE[c.type]} · ${plural(CT.membersOfCommittee(c.code).length, 'Eintrag', 'Einträge')}</span></a>${subs.length ? `<ul class="vc-subs">${subs.map((x) => `<li><a href="${CT.link.committee(x.code)}">↳ ${h(x.name)}</a></li>`).join('')}</ul>` : ''}</li>`;
      }).join('')}</ul></section>`;
    };
    return `<div class="vc-page-head"><div><h1>Alle Ausschüsse</h1><p class="vc-lede">${CT.committees.filter((c) => !c.parent).length} Ausschüsse und ${CT.committees.filter((c) => c.parent).length} Unterausschüsse im 119. Kongress.</p></div></div>${sect('house', 'House')}${sect('senate', 'Senate')}${sect('joint', 'Gemeinsam')}`;
  }

  // ---------- Meldungen ----------
  function reportsView() {
    const areas = [...new Set(CT.reports.map((r) => r.area))].map((a) => ({ a, l: CT.reports.filter((r) => r.area === a).sort((x, y) => (x.status === 'offen' ? 0 : 1) - (y.status === 'offen' ? 0 : 1) || y.date.localeCompare(x.date)) }))
      .sort((x, y) => y.l.filter((r) => r.status === 'offen').length - x.l.filter((r) => r.status === 'offen').length || x.a.localeCompare(y.a));
    const open = CT.reports.filter((r) => r.status === 'offen').length;
    return `<div class="vc-page-head"><div><h1>Meldungen</h1><p class="vc-lede">${open ? plural(open, 'offene Meldung', 'offene Meldungen') : 'Keine offenen Meldungen'}, nach Bereich gruppiert, Offenes zuerst.</p></div></div>
      <div class="vc-note">Eine E-Mail kommt nur, wenn keine Daten mehr ankommen. Alles andere sammelt sich hier.</div>
      <section class="vc-card vc-flush" aria-labelledby="fs"><h2 id="fs" class="vc-card-h">Abrufe</h2><div class="vc-tablewrap"><table class="vc-table"><thead><tr><th scope="col">Quelle</th><th scope="col">Letzter Abruf</th><th scope="col">Nächster Abruf</th><th scope="col">Status</th></tr></thead><tbody>${CT.fetchStatus.map((x) => `<tr><td>${h(x.source)}</td><td>${h(x.last)}</td><td>${h(x.next)}</td><td>${x.ok ? '<span class="vc-ok">✓ in Ordnung</span>' : '<span class="vc-bad">■ Fehler</span>'}</td></tr>`).join('')}</tbody></table></div></section>
      ${areas.map(({ a, l }) => { const o = l.filter((r) => r.status === 'offen').length; return `<section class="vc-card vc-area" aria-label="${h(a)}"><h2 class="vc-card-h">${h(a)} ${o ? `<span class="vc-pill vc-pill-open">${o} offen</span>` : '<span class="vc-pill">alles erledigt</span>'}</h2><ul class="vc-reports">${l.map((r) => `<li class="vc-report vc-sev-${r.severity}${r.status === 'offen' ? '' : ' vc-done'}"><span class="vc-sev"><span aria-hidden="true">${SEV[r.severity][1]}</span> ${SEV[r.severity][0]}</span><div><div class="vc-report-t">${h(r.title)}</div><div class="vc-mute">${h(r.text)}</div></div><div class="vc-report-r"><span>${fd(r.date)}</span><span class="vc-pill${r.status === 'offen' ? ' vc-pill-open' : ''}">${r.status === 'offen' ? 'offen' : 'erledigt'}</span></div></li>`).join('')}</ul></section>`; }).join('')}`;
  }

  // ---------- Kopfzeile und Tabs ----------
  function headerHTML() {
    const open = CT.reports.filter((r) => r.status === 'offen'), bad = CT.fetchStatus.some((x) => !x.ok) || open.some((r) => r.severity === 'fehler');
    const lvl = bad ? ['bad', 'Fehler', '■'] : open.length ? ['warn', 'Warnung', '▲'] : ['ok', 'in Ordnung', '●'];
    return `<header class="vc-top">
      <a class="vc-brand" href="#/start" aria-label="Congresstracker, Start"><span class="vc-mark" aria-hidden="true">C</span><span>Congresstracker<small>Daten bis ${fd(CT.DATA_UNTIL)}</small></span></a>
      <div class="vc-search" role="search"><label class="vc-sr" for="vc-q">Suche nach Abgeordneten, Wertpapieren und Ausschüssen</label>
        <input id="vc-q" class="vc-search-input" type="text" role="combobox" aria-expanded="false" aria-controls="vc-sugg" aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="Abgeordnete, Ticker, Ausschüsse suchen …">
        <kbd class="vc-kbd" aria-hidden="true">/</kbd><ul id="vc-sugg" class="vc-sugg" role="listbox" aria-label="Vorschläge" hidden></ul></div>
      <a class="vc-lamp vc-lamp-${lvl[0]}" href="#/meldungen" title="${CT.fetchStatus.map((x) => x.source + ': ' + x.last).join('\n')}" aria-label="Status ${lvl[1]}, ${plural(open.length, 'offene Meldung', 'offene Meldungen')}, öffnet Meldungen"><span class="vc-lamp-dot" aria-hidden="true">${lvl[2]}</span><span>Abrufe ${lvl[1]}</span><span class="vc-lamp-n">${open.length}</span></a></header>`;
  }
  function tabsHTML() {
    return `<nav class="vc-tabs" aria-label="Arbeitsflächen"><ul>${tabs.map((t) => {
      const act = t.key === activeKey;
      return `<li class="vc-tab"${act ? ' data-active="1"' : ''}><a href="${h(t.hash)}"${act ? ' aria-current="page" data-fk="tab-active"' : ''}>${t.kind ? `<span class="vc-tab-kind">${h(t.kind)}</span>` : ''}${h(t.label)}</a>${t.fixed ? '' : `<button type="button" class="vc-x" data-close="${h(t.key)}" aria-label="Tab schließen: ${h(t.label)}">×</button>`}</li>`;
    }).join('')}</ul></nav>`;
  }
  function tabInfo(r) {
    const id = r.id;
    switch (r.page) {
      case 'trades': return { key: 'trades' };
      case 'trade': { const t = CT.tradeById[id]; return { key: 'trade/' + id, kind: 'Trade', label: t ? `${t.symbol || t.assetDescription.split(' ')[0]} ${t.type === 'Purchase' ? 'Kauf' : 'Verk.'} ${fd(t.transactionDate).slice(0, 5)}` : 'Unbekannt' }; }
      case 'member': return { key: 'member/' + id, kind: 'Profil', label: M(id) ? M(id).name : 'Unbekannt' };
      case 'committee': return { key: 'committee/' + id, kind: 'Ausschuss', label: CM(id) ? shortCommittee(CM(id)).replace(/,.*$/, '') : 'Unbekannt' };
      case 'security': return { key: 'security/' + id, kind: 'Wertpapier', label: id };
      case 'members': return { key: 'members', kind: 'Index', label: 'Alle Abgeordneten' };
      case 'committees': return { key: 'committees', kind: 'Index', label: 'Alle Ausschüsse' };
      case 'meldungen': return { key: 'meldungen', kind: '', label: 'Meldungen' };
      default: return { key: 'start' };
    }
  }
  function closeTab(key) {
    const idx = tabs.findIndex((t) => t.key === key);
    if (idx < 0) return;
    const was = key === activeKey;
    tabs.splice(idx, 1);
    pendingFocus = 'tab-active';
    if (was) location.hash = tabs[Math.max(0, idx - 1)].hash; else render(rootEl, CT.parseRoute());
  }

  // ---------- Suche ----------
  const INDEX_ITEMS = [
    { kind: 'Index', label: 'Alle Abgeordneten', sub: 'Kachelübersicht', href: CT.link.members() },
    { kind: 'Index', label: 'Alle Ausschüsse', sub: 'Haupt- und Unterausschüsse', href: CT.link.committees() },
  ];
  const KIND = { member: 'Abgeordnete(r)', security: 'Wertpapier', committee: 'Ausschuss' };
  function initSearch(wrap) {
    const inp = $('.vc-search-input', wrap), list = $('.vc-sugg', wrap);
    let items = [], active = -1;
    const setActive = (n) => {
      active = n;
      list.querySelectorAll('[role=option]').forEach((li, k) => li.setAttribute('aria-selected', k === n));
      if (n >= 0) { inp.setAttribute('aria-activedescendant', 'vc-opt-' + n); list.children[n].scrollIntoView({ block: 'nearest' }); } else inp.removeAttribute('aria-activedescendant');
    };
    const close = () => { list.hidden = true; inp.setAttribute('aria-expanded', 'false'); setActive(-1); };
    function build() {
      const q = inp.value.trim().toLowerCase();
      items = CT.search(q).map((x) => ({ kind: KIND[x.kind], label: x.label, sub: x.sub, href: CT.link[x.kind](x.id) }))
        .concat(INDEX_ITEMS.filter((x) => !q || x.label.toLowerCase().includes(q) || 'übersicht'.includes(q)));
      list.innerHTML = items.length ? items.map((x, n) => `<li role="option" id="vc-opt-${n}" aria-selected="false" data-n="${n}"><span class="vc-o-main"><span class="vc-o-l">${h(x.label)}</span><span class="vc-o-s">${h(x.sub)}</span></span><span class="vc-o-k">${h(x.kind)}</span></li>`).join('')
        : `<li class="vc-o-empty" role="presentation">Keine Treffer für „${h(inp.value)}“.</li>`;
      list.hidden = false; inp.setAttribute('aria-expanded', 'true'); setActive(items.length && q ? 0 : -1);
    }
    function go(x) {
      if (!x) return;
      inp.value = ''; close(); inp.blur();
      if (location.hash === x.href) render(rootEl, CT.parseRoute()); else location.hash = x.href;
    }
    inp.addEventListener('input', build);
    inp.addEventListener('focus', build);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); if (list.hidden) build();
        if (items.length) setActive((active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length);
      } else if (e.key === 'Enter') { e.preventDefault(); go(items[active >= 0 ? active : 0]); }
      else if (e.key === 'Escape') { if (!list.hidden) { e.stopPropagation(); close(); } else { inp.value = ''; inp.blur(); } }
    });
    inp.addEventListener('blur', close);
    list.addEventListener('mousedown', (e) => { e.preventDefault(); const li = e.target.closest('[data-n]'); if (li) go(items[+li.dataset.n]); });
  }

  // ---------- Ereignisse ----------
  function onClick(e) {
    const c = e.target.closest('[data-close]');
    if (c) { closeTab(c.dataset.close); return; }
    const s = e.target.closest('[data-set]');
    if (s) { e.preventDefault(); const patch = {}; new URLSearchParams(s.dataset.set).forEach((v, k) => { patch[k] = v; }); setParams(patch); return; }
    const a = e.target.closest('[data-all]');
    if (a) { rootEl.querySelectorAll('details.vc-group').forEach((d) => { d.open = a.dataset.all === 'open'; }); return; }
    const row = e.target.closest('tr[data-href]');
    if (row && !e.target.closest('a, button, input')) location.hash = row.dataset.href;
  }
  function onChange(e) {
    const cb = e.target.closest('[data-facet-cb]');
    if (cb) { const fs = cb.closest('fieldset'); setParams({ [cb.dataset.facetCb]: [...fs.querySelectorAll('input:checked')].map((x) => x.value).join('|') }); return; }
    const p = e.target.closest('[data-param]');
    if (p) setParams({ [p.dataset.param]: p.value });
  }
  function onToggle(e) {
    const d = e.target;
    if (!d.matches) return;
    if (d.matches('.vc-facet')) { if (d.open) openFacet = d.dataset.facet; else if (openFacet === d.dataset.facet) openFacet = null; }
    else if (d.matches('.vc-group')) groupOpen.set(d.dataset.gk, d.open);
  }
  function bindGlobals() {
    if (globalsBound) return;
    globalsBound = true;
    document.addEventListener('keydown', (e) => {
      const inp = $('.vc-search-input');
      if (!inp) return;
      const typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable]');
      if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); inp.focus(); inp.select(); }
      else if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); inp.focus(); inp.select(); }
      else if (e.key === 'Escape') { const d = $('.vc-facet[open]'); if (d) { d.open = false; $('summary', d).focus(); } }
    });
    document.addEventListener('click', (e) => {
      document.querySelectorAll('.vc-facet[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; });
    });
  }

  // ---------- Render ----------
  function viewHTML(route) {
    switch (route.page) {
      case 'trades': return tradesView(route);
      case 'trade': return tradeView(route);
      case 'member': return memberView(route);
      case 'committee': return committeeView(route);
      case 'security': return securityView(route);
      case 'members': return membersView();
      case 'committees': return committeesView();
      case 'meldungen': return reportsView();
      default: return startView(route);
    }
  }
  function ensureStyle() {
    if (document.querySelector('style[data-variant="C"]')) return;
    const st = document.createElement('style');
    st.setAttribute('data-variant', 'C');
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  function render(root, route) {
    rootEl = root;
    ensureStyle(); bindGlobals();
    const ti = tabInfo(route);
    let tab = tabs.find((t) => t.key === ti.key);
    if (!tab) { tab = { ...ti, hash: '' }; tabs.push(tab); }
    tab.hash = location.hash || '#/start';
    activeKey = tab.key;
    const wrap = document.createElement('div');
    wrap.className = 'vc-root';
    wrap.innerHTML = `${headerHTML()}${tabsHTML()}<main class="vc-main" id="vc-main">${viewHTML(route)}</main>`;
    root.replaceChildren(wrap);
    wrap.addEventListener('click', onClick);
    wrap.addEventListener('change', onChange);
    wrap.addEventListener('toggle', onToggle, true);
    initSearch(wrap);
    if (pendingFocus) { const el = wrap.querySelector(`[data-fk="${pendingFocus}"]`); if (el) el.focus(); pendingFocus = null; }
    document.title = 'Congresstracker · ' + tab.label;
  }

  // ---------- Styles ----------
  const CSS = `
body{margin:0;background:#f2f4f8}
.vc-root{--bg:#f2f4f8;--surf:#fff;--line:#dde2ec;--line2:#eceff5;--ink:#0d1424;--ink2:#46526a;--ink3:#5a6781;--acc:#1f5fd1;--buy:#0b6b36;--sell:#b0261c;--dk:#0b1020;--dk2:#151c32;--r:8px;
  min-height:100vh;display:flex;flex-direction:column;padding-bottom:88px;color:var(--ink);font:14px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
.vc-root *,.vc-root *::before,.vc-root *::after{box-sizing:border-box}
.vc-root a{color:var(--acc);text-decoration:none}.vc-root a:hover{text-decoration:underline;text-underline-offset:2px}
.vc-root :focus-visible{outline:2px solid #f5a524;outline-offset:2px;border-radius:4px}
.vc-root code{font:12px ui-monospace,SFMono-Regular,Menlo,monospace;background:#e9edf5;padding:1px 5px;border-radius:4px}
.vc-root h1,.vc-root h2,.vc-root h3{margin:0;font-weight:650;letter-spacing:-.01em}
.vc-sr{position:absolute!important;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.vc-mute{color:var(--ink3)}.vc-r{text-align:right}.vc-strong{font-weight:600}
.vc-buy{color:var(--buy);font-weight:600}.vc-sell{color:var(--sell);font-weight:600}
.vc-top{background:var(--dk);color:#e8edf7;display:flex;align-items:center;gap:32px;padding:14px 32px}
.vc-root .vc-brand{display:flex;align-items:center;gap:10px;color:#fff;font-weight:650;font-size:15px;line-height:1.15;white-space:nowrap;text-decoration:none}
.vc-brand small{display:block;font-weight:400;font-size:11px;color:#a9b6cf}
.vc-mark{display:grid;place-items:center;width:30px;height:30px;border-radius:8px;background:#f5a524;color:#1a1200;font-weight:800}
.vc-search{position:relative;flex:1;max-width:820px}
.vc-search-input{width:100%;height:48px;padding:0 48px 0 46px;border-radius:10px;border:1px solid #2c3757;background:#121a30 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='18' height='18' fill='none' stroke='%23a9b6cf' stroke-width='2' stroke-linecap='round'%3E%3Ccircle cx='8' cy='8' r='6'/%3E%3Cpath d='m13 13 4 4'/%3E%3C/svg%3E") no-repeat 16px 15px;color:#fff;font:inherit;font-size:16px}
.vc-search-input::placeholder{color:#8e9bb8}
.vc-search-input:hover{border-color:#44527a}.vc-root .vc-search-input:focus-visible{outline:0;border-color:#f5a524;box-shadow:0 0 0 3px rgba(245,165,36,.28)}
.vc-kbd{position:absolute;right:14px;top:13px;width:22px;height:22px;display:grid;place-items:center;border:1px solid #3a4770;border-radius:5px;color:#a9b6cf;font:12px ui-monospace,monospace}
.vc-sugg{position:absolute;z-index:60;left:0;right:0;top:calc(100% + 8px);margin:0;padding:6px;list-style:none;background:#fff;color:var(--ink);border-radius:10px;box-shadow:0 18px 48px rgba(8,12,28,.4);max-height:62vh;overflow:auto}
.vc-sugg li{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:8px 12px;border-radius:6px;cursor:pointer}
.vc-sugg li[aria-selected=true]{background:#e8f0fe}.vc-sugg li:hover{background:#f0f4fb}
.vc-o-main{display:flex;flex-direction:column;min-width:0}.vc-o-l{font-weight:600}.vc-o-s{font-size:12px;color:var(--ink3)}
.vc-o-k{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--ink3);white-space:nowrap}.vc-o-empty{cursor:default!important;color:var(--ink3)}
.vc-root .vc-lamp{margin-left:auto;display:flex;align-items:center;gap:8px;padding:7px 12px;border-radius:999px;border:1px solid #2c3757;color:#e8edf7;font-size:13px;white-space:nowrap;text-decoration:none}
.vc-lamp:hover{background:#151c32}.vc-lamp-dot{font-size:11px}.vc-lamp-ok .vc-lamp-dot{color:#4ade80}.vc-lamp-warn .vc-lamp-dot{color:#fbbf24}.vc-lamp-bad .vc-lamp-dot{color:#f87171}
.vc-lamp-n{min-width:22px;text-align:center;padding:0 6px;border-radius:999px;background:#2c3757;font-weight:650;font-variant-numeric:tabular-nums}.vc-lamp-warn .vc-lamp-n{background:#fbbf24;color:#241a00}.vc-lamp-bad .vc-lamp-n{background:#f87171;color:#2a0805}
.vc-tabs{background:var(--dk2);padding:8px 32px 0;overflow-x:auto}.vc-tabs ul{display:flex;gap:2px;margin:0;padding:0;list-style:none}
.vc-tab{display:flex;align-items:center;background:#1f2845;border-radius:8px 8px 0 0;flex:none}.vc-tab:hover{background:#2a3459}
.vc-root .vc-tab a{display:flex;align-items:baseline;gap:6px;padding:9px 12px 9px 16px;color:#d4dcee;white-space:nowrap;text-decoration:none;font-weight:500}
.vc-tab:has(.vc-x) a{padding-right:4px}.vc-tab-kind{font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;color:#9eaccb}
.vc-tab[data-active]{background:var(--bg)}.vc-root .vc-tab[data-active] a{color:var(--ink);font-weight:650}.vc-tab[data-active] .vc-tab-kind{color:var(--ink3)}
.vc-x{all:unset;cursor:pointer;width:22px;height:22px;margin-right:8px;display:grid;place-items:center;border-radius:5px;color:#9eaccb;font-size:16px;line-height:1}
.vc-x:hover{background:rgba(127,140,170,.3);color:inherit}.vc-tab[data-active] .vc-x{color:var(--ink3)}.vc-x:focus-visible{outline:2px solid #f5a524}
.vc-main{width:100%;max-width:1640px;margin:0 auto;padding:28px 32px 0}
.vc-page-head{display:flex;justify-content:space-between;align-items:flex-end;gap:24px;margin-bottom:20px}
.vc-page-head h1{font-size:26px}.vc-lede{margin:4px 0 0;color:var(--ink2);max-width:75ch}
.vc-btn{all:unset;box-sizing:border-box;cursor:pointer;display:inline-flex;align-items:center;padding:7px 14px;border-radius:7px;background:var(--ink);color:#fff!important;font-weight:550;white-space:nowrap}
.vc-btn:hover{background:#26324d;text-decoration:none!important}.vc-btn:focus-visible{outline:2px solid #f5a524;outline-offset:2px}
.vc-btn.vc-sm{padding:3px 10px;font-size:12px;background:#fff;color:var(--ink)!important;border:1px solid var(--line)}.vc-btn.vc-sm:hover{background:#eef2fa}
.vc-link-btn{all:unset;cursor:pointer;color:var(--acc);font-size:13px;padding:2px 4px;border-radius:4px}.vc-link-btn:hover{text-decoration:underline}.vc-link-btn:focus-visible{outline:2px solid #f5a524}
.vc-card{background:var(--surf);border:1px solid var(--line);border-radius:var(--r);padding:20px 24px;margin-bottom:16px}.vc-card>h2,.vc-card-h{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--ink3);font-weight:650;margin-bottom:14px}
.vc-flush{padding:0;overflow:hidden}.vc-flush>h2,.vc-flush>.vc-card-h{padding:16px 24px 0;margin-bottom:10px}.vc-pb{padding:0 24px 8px;margin:0}.vc-pt{padding:10px 24px 14px;margin:0}
.vc-note{background:#fff8e6;border:1px solid #f1dca3;border-radius:var(--r);padding:10px 16px;margin-bottom:16px;color:#4a3708}
.vc-hint{margin:10px 0 0;font-size:12.5px;color:var(--ink3)}
.vc-new{display:inline-block;padding:0 6px;border-radius:4px;background:#f5a524;color:#241500;font-size:10.5px;font-weight:750;letter-spacing:.04em;vertical-align:1px}
.vc-party{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--pc);color:#fff;font-size:11px;font-weight:700;flex:none}
.vc-root a.vc-ent{display:inline-flex;align-items:center;gap:7px;color:var(--ink);font-weight:550}.vc-ent:hover span:last-child{text-decoration:underline}
.vc-type{font-weight:600;white-space:nowrap}.vc-type.vc-buy{color:var(--buy)}.vc-type.vc-sell{color:var(--sell)}
.vc-tag{display:inline-block;margin-left:6px;padding:0 6px;border-radius:4px;background:#e9edf5;color:var(--ink2);font-size:11px;font-weight:600}.vc-tag-warn{background:#fff1cc;color:#5a4000}
.vc-stats{display:flex;flex-wrap:wrap;gap:12px;margin-top:20px}.vc-stat{flex:1 1 150px;max-width:260px;padding:12px 16px;background:var(--surf);border:1px solid var(--line);border-radius:var(--r)}
.vc-stat-l{font-size:11.5px;text-transform:uppercase;letter-spacing:.05em;color:var(--ink3);font-weight:600}.vc-stat-v{font-size:20px;font-weight:650;font-variant-numeric:tabular-nums;letter-spacing:-.01em;margin-top:2px}.vc-stat-s{font-size:12px;color:var(--ink3);font-variant-numeric:tabular-nums}
.vc-stats-col{flex-direction:column;margin:0;gap:10px}.vc-stats-col .vc-stat{flex:none}.vc-stats-col .vc-stat{max-width:none;border:0;border-bottom:1px solid var(--line2);border-radius:0;padding:0 0 10px}.vc-stats-col .vc-stat:last-child{border:0;padding:0}
.vc-start-top{align-items:start;display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:16px;margin-bottom:8px}.vc-kpis{margin-bottom:16px}.vc-tl-card svg{display:block;max-height:240px}
.vc-bar{fill:#c4ccdb}.vc-bar-new{fill:#1f5fd1}.vc-bar-sel{fill:#0d1424}.vc-bar-n{font:650 12px ui-sans-serif,system-ui;fill:var(--ink);font-variant-numeric:tabular-nums}.vc-bar-d{font:11.5px ui-sans-serif,system-ui;fill:var(--ink3)}.vc-bar-d.vc-strong{fill:var(--ink)}
.vc-axis{stroke:#cfd6e4}.vc-divider{stroke:#8b97b1;stroke-dasharray:3 3}.vc-bar-a{cursor:pointer}.vc-bar-a:hover .vc-bar{fill:#0f3f9b}.vc-bar-a:focus-visible{outline:none}.vc-bar-a:focus-visible .vc-bar{stroke:#f5a524;stroke-width:3}
.vc-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:16px;margin:8px 0 14px}
.vc-seg-ctl{display:inline-flex;align-items:center;gap:2px;padding:3px;background:#e4e8f1;border-radius:9px}.vc-seg-l{padding:0 10px 0 8px;font-size:12px;color:var(--ink2);font-weight:600}
.vc-seg-ctl button{all:unset;cursor:pointer;padding:5px 12px;border-radius:7px;font-size:13px;color:var(--ink2);font-weight:550}.vc-seg-ctl button:hover{background:rgba(255,255,255,.6)}
.vc-seg-ctl button[aria-pressed=true]{background:#fff;color:var(--ink);box-shadow:0 1px 2px rgba(13,20,36,.18);font-weight:650}.vc-seg-ctl button:focus-visible{outline:2px solid #f5a524}
.vc-chip{display:inline-flex;gap:8px;align-items:center;padding:4px 6px 4px 12px;background:#fff;border:1px solid var(--line);border-radius:999px;font-size:13px}.vc-chip a{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;color:var(--ink2)!important}.vc-chip a:hover{background:#e4e8f1;text-decoration:none}
.vc-filterbar{padding:14px 20px}.vc-facets{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.vc-facet{position:relative}.vc-facet>summary,.vc-toggle{all:unset;box-sizing:border-box;cursor:pointer;display:inline-flex;align-items:center;gap:6px;padding:6px 14px;border:1px solid #c3cbdb;border-radius:999px;background:#fff;color:var(--ink);font-size:13px;font-weight:550;white-space:nowrap}
.vc-facet>summary::after{content:'▾';font-size:10px;color:var(--ink3)}.vc-facet>summary::-webkit-details-marker{display:none}
.vc-facet>summary:hover,.vc-toggle:hover{background:#eef2fa;border-color:#9aa7c2}.vc-facet>summary[data-on],.vc-toggle[aria-pressed=true]{background:var(--ink);color:#fff;border-color:var(--ink)}.vc-facet>summary[data-on]::after{color:#c9d3ea}
.vc-facet>summary[data-on] b{background:#f5a524;color:#241500;border-radius:999px;padding:0 6px;font-size:11.5px}.vc-facet>summary:focus-visible,.vc-toggle:focus-visible{outline:2px solid #f5a524;outline-offset:2px}
.vc-toggle[aria-pressed=true] .vc-n{color:#c9d3ea}
.vc-panel{position:absolute;z-index:30;top:calc(100% + 6px);left:0;min-width:270px;max-width:420px;max-height:340px;overflow:auto;margin:0;border:1px solid #c3cbdb;border-radius:10px;background:#fff;padding:6px;box-shadow:0 16px 40px rgba(13,20,36,.2)}
.vc-opt{display:flex;align-items:center;gap:10px;padding:6px 10px;border-radius:6px;cursor:pointer}.vc-opt:hover{background:#eef2fa}.vc-opt input{accent-color:var(--acc);margin:0}.vc-opt span:nth-child(2){flex:1}.vc-opt:has(input:focus-visible){outline:2px solid #f5a524}
.vc-zero{color:var(--ink3)}.vc-n{font-variant-numeric:tabular-nums;color:var(--ink3);font-size:12px;font-weight:600}
.vc-period{display:flex;flex-direction:column;gap:12px;padding:14px;min-width:320px}.vc-period label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--ink2);font-weight:600;flex:1}.vc-period-row{display:flex;gap:8px;flex-wrap:wrap}
.vc-period select,.vc-period input{font:inherit;padding:6px 8px;border:1px solid #c3cbdb;border-radius:6px;background:#fff;color:var(--ink)}
.vc-filter-foot{display:flex;justify-content:space-between;align-items:center;margin-top:12px;padding-top:10px;border-top:1px solid var(--line2);color:var(--ink2);font-variant-numeric:tabular-nums}
.vc-tablewrap{overflow-x:auto}
.vc-table{width:100%;border-collapse:collapse;font-size:13.5px;font-variant-numeric:tabular-nums}
.vc-table th{padding:9px 14px;text-align:left;font-size:11.5px;text-transform:uppercase;letter-spacing:.05em;color:var(--ink3);font-weight:650;border-bottom:1px solid var(--line);white-space:nowrap;background:#f8f9fc}.vc-table th.vc-r{text-align:right}
.vc-table td,.vc-table tbody th{padding:8px 14px;border-bottom:1px solid var(--line2);vertical-align:middle}.vc-table tbody th{text-align:left;text-transform:none;letter-spacing:0;font-size:13.5px;color:var(--ink);background:none}
.vc-table tbody tr:last-child td,.vc-table tbody tr:last-child th{border-bottom:0}.vc-table tbody tr[data-href]{cursor:pointer}.vc-table tbody tr[data-href]:hover{background:#eef3fc}.vc-table tr.vc-cur{background:#fff6dd}
.vc-sym{font-weight:700;color:var(--ink)!important;margin-right:4px}.vc-nosym{color:var(--sell)!important;font-weight:600}.vc-date{color:var(--ink)!important;font-weight:550}.vc-ret{font-weight:650}
.vc-ret-table{max-width:520px}
.vc-group{background:#fff;border:1px solid var(--line);border-radius:var(--r);margin-bottom:8px;overflow:hidden}
.vc-group>summary{list-style:none;cursor:pointer;display:grid;grid-template-columns:20px minmax(240px,1.6fr) 110px 120px 190px auto;align-items:center;gap:12px;padding:11px 18px;font-variant-numeric:tabular-nums}
.vc-group>summary::-webkit-details-marker{display:none}.vc-group>summary:hover{background:#f6f8fc}.vc-group[open]>summary{border-bottom:1px solid var(--line);background:#f8f9fc}
.vc-chev{display:inline-block;color:var(--ink3);font-size:18px;line-height:1;transition:transform .12s}.vc-group[open] .vc-chev{transform:rotate(90deg)}
.vc-g-title{display:flex;align-items:center;gap:8px;font-weight:650;min-width:0}.vc-g-title span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.vc-g-amt{color:var(--ink2)}
.vc-g-open{justify-self:end;font-size:12.5px;font-weight:550}
.vc-group-tools{display:flex;justify-content:flex-end;align-items:center;gap:12px;margin:-4px 0 8px;font-size:13px}.vc-group-tools .vc-mute{margin-right:auto}
.vc-empty{text-align:center;padding:48px 24px;background:var(--surf);border:1px dashed #c3cbdb;border-radius:var(--r)}.vc-empty h3{font-size:16px;margin:8px 0 4px}.vc-empty p{margin:0 auto 16px;max-width:52ch;color:var(--ink2)}
.vc-empty-mark{display:grid;place-items:center;width:44px;height:44px;margin:0 auto;border-radius:50%;background:#e9edf5;color:var(--ink3);font-size:22px}
.vc-card .vc-empty{border:0;padding:24px}
.vc-sb-head{margin-bottom:4px}.vc-kind{margin:0 0 6px;font-size:12px;text-transform:uppercase;letter-spacing:.08em;font-weight:650;color:var(--ink3)}
.vc-sb-head h1{font-size:32px;line-height:1.15;display:flex;flex-wrap:wrap;align-items:baseline;gap:12px}.vc-title-sub{font-size:17px;font-weight:500;color:var(--ink2)}
.vc-sb-meta{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:8px;color:var(--ink2)}.vc-sep{color:#9aa5bc}
.vc-sub{border-bottom:1px solid var(--line);margin:24px 0 20px}.vc-sub ul{display:flex;gap:4px;margin:0;padding:0;list-style:none}
.vc-root .vc-sub a{display:flex;gap:6px;align-items:center;padding:10px 14px;color:var(--ink2);font-weight:550;border-bottom:2px solid transparent;margin-bottom:-1px;text-decoration:none}
.vc-root .vc-sub a:hover{color:var(--ink);background:rgba(255,255,255,.7);border-radius:6px 6px 0 0}.vc-root .vc-sub a[aria-current=page]{color:var(--ink);border-bottom-color:var(--ink);font-weight:650}
.vc-cols{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:16px;align-items:start}.vc-cols-even{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.vc-cols-side{grid-template-columns:minmax(0,1fr) 340px}.vc-stack>.vc-card:last-child{margin-bottom:16px}
.vc-dl{display:grid;grid-template-columns:minmax(150px,max-content) 1fr;gap:0 24px;margin:0}.vc-dl dt{color:var(--ink3);padding:7px 0;border-bottom:1px solid var(--line2);font-size:13px}.vc-dl dd{margin:0;padding:7px 0;border-bottom:1px solid var(--line2);overflow-wrap:anywhere}
.vc-dl dt:last-of-type,.vc-dl dd:last-of-type{border-bottom:0}.vc-h3{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--ink3);margin:26px 0 6px}.vc-h2{font-size:15px;margin:24px 0 10px;display:flex;gap:8px;align-items:baseline}
.vc-list{list-style:none;margin:0;padding:0}.vc-list li{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:7px 0;border-bottom:1px solid var(--line2)}.vc-list li:last-child{border:0}
.vc-role{display:inline-block;padding:1px 8px;border-radius:5px;font-size:12px;font-weight:650;white-space:nowrap}
.vc-role-chair{background:#0f2a5c;color:#fff}.vc-role-vice_chair{background:#0b5f5a;color:#fff}.vc-role-ranking_member{background:#8a3c05;color:#fff}.vc-role-ex_officio{background:#475569;color:#fff}.vc-role-member{background:#d3dae8;color:var(--ink)}
.vc-bars{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}.vc-bars li{display:grid;grid-template-columns:150px 1fr 120px;align-items:center;gap:12px}.vc-bars-l{font-weight:550;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.vc-bars-t{height:10px;background:#eceff5;border-radius:5px;overflow:hidden}.vc-bars-t i{display:block;height:100%;background:var(--ink);border-radius:5px}.vc-bars-v{text-align:right;font-variant-numeric:tabular-nums}
.vc-tl{position:relative;font-variant-numeric:tabular-nums}.vc-tl-axis{position:relative;height:34px;margin-left:230px}.vc-tl-axis span{position:absolute;bottom:0;transform:translateX(3px);font-size:11px;color:var(--ink3);white-space:nowrap}
.vc-tl-axis b{position:absolute;top:0;font-size:10.5px;text-transform:uppercase;letter-spacing:.05em;transform:translateX(-50%);white-space:nowrap;padding:0 4px;background:var(--surf)}
.vc-tl-plot{position:absolute;left:230px;right:0;top:20px;bottom:42px;pointer-events:none}.vc-tl-plot i{position:absolute;top:0;bottom:0;width:1px;background:var(--line2)}.vc-tl-plot u{position:absolute;top:0;bottom:0;width:0;border-left:2px dashed #8b97b1;z-index:2}
.vc-mk-today{color:var(--ink2)}.vc-tl-plot u.vc-mk-today{border-color:#8b97b1}.vc-mk-trade{color:#b45309}.vc-tl-plot u.vc-mk-trade{border-color:#b45309;border-left-style:solid}.vc-mk-filing{color:#1d4ed8;transform:translate(-50%,0)}.vc-tl-plot u.vc-mk-filing{border-color:#1d4ed8;border-left-style:solid}
.vc-tl-row{display:grid;grid-template-columns:230px 1fr;align-items:center;min-height:32px}.vc-tl-label{padding-right:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:550}.vc-root .vc-tl-label a{color:var(--ink)}
.vc-tl-track{position:relative;height:26px}.vc-s{position:absolute;top:2px;height:22px;min-width:5px;border-radius:5px;display:flex;align-items:center;padding:0 7px;font-size:11.5px;font-weight:650;overflow:hidden;white-space:nowrap;z-index:1;border:1px solid rgba(255,255,255,.35)}
.vc-s-t{overflow:hidden;text-overflow:ellipsis}.vc-open::after{content:'▸';margin-left:auto;padding-left:6px;opacity:.7}
.vc-corr{background-image:repeating-linear-gradient(135deg,rgba(255,255,255,.28) 0 4px,transparent 4px 8px)!important;outline:2px dashed #f5a524;outline-offset:1px}
.vc-tl-legend{display:flex;flex-wrap:wrap;gap:16px;margin:14px 0 0 230px;font-size:12px;color:var(--ink2)}.vc-tl-legend span{display:flex;align-items:center;gap:6px}.vc-tl-legend i{display:inline-block;width:18px;height:12px;border-radius:3px}.vc-corr-key{border:2px dashed #f5a524}
.vc-tiles{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px}.vc-tiles-wide{grid-template-columns:repeat(auto-fill,minmax(340px,1fr))}
.vc-root a.vc-tile,.vc-tile-box{display:flex;flex-direction:column;gap:4px;padding:14px 16px;background:#fff;border:1px solid var(--line);border-radius:var(--r);color:var(--ink);text-decoration:none}
.vc-root a.vc-tile:hover,.vc-tile-box:hover{border-color:#8fa3cc;background:#fbfcff;text-decoration:none}.vc-tile-top{display:flex;align-items:center;gap:8px}.vc-tile-n{margin-top:6px;font-variant-numeric:tabular-nums}
.vc-tile-main{display:flex;flex-direction:column;gap:2px}.vc-root .vc-tile-main{color:var(--ink)}.vc-subs{list-style:none;margin:8px 0 0;padding:8px 0 0;border-top:1px solid var(--line2);display:flex;flex-direction:column;gap:2px;font-size:13px}
.vc-reports{list-style:none;margin:0;padding:0}.vc-report{display:grid;grid-template-columns:96px 1fr 150px;gap:16px;padding:12px 0;border-top:1px solid var(--line2)}.vc-report:first-child{border-top:0}.vc-report-t{font-weight:650}.vc-report-r{display:flex;flex-direction:column;align-items:flex-end;gap:4px;font-variant-numeric:tabular-nums;color:var(--ink2)}
.vc-sev{font-weight:650;white-space:nowrap}.vc-sev-fehler .vc-sev{color:var(--sell)}.vc-sev-warnung .vc-sev{color:#8a5a00}.vc-sev-info .vc-sev{color:var(--acc)}.vc-done .vc-report-t{color:var(--ink2);font-weight:550}
.vc-pill{display:inline-block;padding:1px 9px;border-radius:999px;background:#e9edf5;color:var(--ink2);font-size:12px;font-weight:600;text-transform:none;letter-spacing:0}.vc-pill-open{background:#fff1cc;color:#5a4000}
.vc-ok{color:var(--buy);font-weight:600}.vc-bad{color:var(--sell);font-weight:650}
@media (max-width:1100px){.vc-start-top,.vc-cols,.vc-cols-even,.vc-cols-side{grid-template-columns:1fr}.vc-group>summary{grid-template-columns:20px 1fr auto;}.vc-g-amt,.vc-g-sum:nth-of-type(2){display:none}.vc-top{flex-wrap:wrap;gap:16px;padding:12px 16px}.vc-main{padding:20px 16px 0}.vc-tabs{padding:8px 16px 0}}
@media (prefers-reduced-motion:reduce){.vc-chev{transition:none}}
`;

  window.VARIANTS.C = { name: 'Suche und Gruppierung', render };
})();
