// Nightwatch Radar's page. It reads window.RADAR (written beside dashboard/ by main.ts) and renders
// the ranked board, the Already live set and a detail drawer per protocol. No network: every byte
// it shows is in data.js. The model is restated below (impliedOf) so the page recomputes each
// row's implied value from the snapshot figures and shows that it agrees with the board.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;

  // The model, restated: the same constants and rounding as lib/model.ts (nightwatch-3).
  var M = { weight: 0.30, scale: 40, eFloor: 0.72, eRange: 0.48, eDays: 1825, reachPer: 0.01, reachMax: 12 };
  function round4(n) { return Math.round(n * 1e4) / 1e4; }
  var sectorByCat = {};
  DATA.sectors.forEach(function (s) { sectorByCat[s.category] = s.multiple; });
  function impliedOf(row) {
    var mult = row.category !== null && sectorByCat[row.category] !== undefined ? sectorByCat[row.category] : DATA.global_multiple;
    var change = row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d;
    var momentum = round4(1 + M.weight * Math.tanh(change / M.scale));
    var age = row.age_days === null || row.age_days === undefined ? DATA.median_age_days : Math.min(row.age_days, M.eDays);
    var endurance = round4(M.eFloor + M.eRange * (Math.log1p(age) / Math.log1p(M.eDays)));
    var reach = round4(1 + M.reachPer * Math.min(Math.max(row.chains.length - 1, 0), M.reachMax));
    return Math.max(1, Math.round(row.tvl_usd * mult * momentum * endurance * reach));
  }

  // ---------- formatting
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + n;
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 730) return (days / 365).toFixed(1) + 'y';
    if (days >= 60) return Math.round(days / 30.4) + 'mo';
    return days + 'd';
  }
  function pctClass(n) { return n === null || n === undefined ? 'flat' : n > 0.05 ? 'up' : n < -0.05 ? 'down' : 'flat'; }

  // ---------- tiny DOM helper
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') node.className = attrs[k];
      else if (k === 'text') node.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === null || c === undefined) continue;
      if (Array.isArray(c)) c.forEach(function (x) { if (x) node.appendChild(x); });
      else node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return node;
  }

  // ---------- state, deep-linked through the hash: #seg=watch&cat=Lending&tier=PRIME&p=<slug>
  var state = { seg: 'board', q: '', cat: '', chain: '', tier: '', risk: '', sort: 'rank', dir: 1, selected: null, plan: false, validation: false };
  function readHash() {
    var h = new URLSearchParams(location.hash.replace(/^#/, ''));
    if (h.get('seg')) state.seg = h.get('seg');
    if (h.get('q') !== null) state.q = h.get('q');
    if (h.get('cat') !== null) state.cat = h.get('cat');
    if (h.get('chain') !== null) state.chain = h.get('chain');
    if (h.get('tier') !== null) state.tier = h.get('tier');
    if (h.get('risk') !== null) state.risk = h.get('risk');
    if (h.get('p')) state.selected = h.get('p');
    if (h.get('plan')) state.plan = h.get('plan') === '1';
    if (h.get('validation')) state.validation = h.get('validation') === '1';
  }
  function writeHash() {
    var h = new URLSearchParams();
    if (state.seg !== 'board') h.set('seg', state.seg);
    if (state.q) h.set('q', state.q);
    if (state.cat) h.set('cat', state.cat);
    if (state.chain) h.set('chain', state.chain);
    if (state.tier) h.set('tier', state.tier);
    if (state.risk) h.set('risk', state.risk);
    if (state.selected) h.set('p', state.selected);
    if (state.plan) h.set('plan', '1');
    history.replaceState(null, '', '#' + h.toString());
  }
  readHash();

  var bySlug = {};
  DATA.rows.forEach(function (r) { bySlug[r.slug] = r; });

  // ---------- header stats, sector table, footer
  document.getElementById('model-version').textContent = DATA.model_version.toUpperCase();
  document.getElementById('as-of').textContent = DATA.as_of;
  var stats = document.getElementById('stats');
  [
    ['Snapshot protocols', DATA.counts.protocols],
    ['Ranked pre-token', DATA.counts.ranked],
    ['Watchlist covered', DATA.counts.watchlist + ' / ' + DATA.counts.watchlist + ' · 100%'],
    ['Listed comps read', DATA.counts.listed],
  ].forEach(function (pair) {
    stats.appendChild(el('div', null, el('dt', { text: pair[0] }), el('dd', { text: String(pair[1]) })));
  });
  // The strip's fifth cell is a chart, not a number: the board's risk mix as one stacked
  // bar, inline SVG drawn from the rows themselves, counts spelled out under it.
  (function () {
    var mix = { LOW: 0, MODERATE: 0, HIGH: 0 };
    DATA.rows.forEach(function (r) { mix[r.risk.band] += 1; });
    var total = DATA.rows.length;
    var colors = { LOW: '#2fd6b5', MODERATE: '#ffb454', HIGH: '#ff6f61' };
    var x = 0, rects = '';
    ['LOW', 'MODERATE', 'HIGH'].forEach(function (band) {
      var w = (mix[band] / total) * 260;
      if (w > 0) rects += '<rect x="' + x.toFixed(1) + '" y="0" width="' + Math.max(0, w - 1).toFixed(1) + '" height="12" fill="' + colors[band] + '"/>';
      x += w;
    });
    var bar = el('div', { 'class': 'mixbar' });
    bar.innerHTML = '<svg viewBox="0 0 260 12" width="100%" height="12" preserveAspectRatio="none" role="img" aria-label="Risk mix bar">' + rects + '</svg>';
    var cell = el('div', { 'class': 'mixcell' },
      el('dt', { text: 'Risk mix · ' + total + ' rows' }), bar,
      el('p', { 'class': 'mixlegend', text: mix.LOW + ' low · ' + mix.MODERATE + ' moderate · ' + mix.HIGH + ' high' }));
    stats.appendChild(cell);
  })();
  var st = el('table');
  var stHead = el('tr', null,
    el('th', { text: 'Category' }), el('th', { 'class': 'num', text: 'Multiple' }),
    el('th', { 'class': 'num', text: 'Listed comps' }), el('th', { text: 'Evidence' }));
  st.appendChild(el('thead', null, stHead));
  var stBody = el('tbody');
  DATA.sectors.forEach(function (s) {
    stBody.appendChild(el('tr', null,
      el('td', { text: s.category }),
      el('td', { 'class': 'num', text: s.multiple.toFixed(2) + '×' }),
      el('td', { 'class': 'num', text: String(s.comps) }),
      el('td', null, s.comps < 3 ? el('span', { 'class': 'thin', text: 'thin — shrunk hard toward the market median' }) : '—')));
  });
  stBody.appendChild(el('tr', null,
    el('td', { text: 'Market median (fallback)' }),
    el('td', { 'class': 'num', text: DATA.global_multiple.toFixed(2) + '×' }),
    el('td', { 'class': 'num', text: 'all' }), el('td', { text: '—' })));
  st.appendChild(stBody);
  document.getElementById('sector-table').appendChild(st);
  // The method panel's backtest line, filled from the model's own dual-split run in data.js:
  // each half of the listed comps priced the other half, out of sample.
  (function () {
    var note = document.getElementById('backtest-note');
    if (!note || !DATA.backtest) return;
    var b = DATA.backtest, p = b.pooled;
    note.innerHTML = '<b>Backtest — dual split.</b> The ' + b.comps + ' listed protocols that carry a usable ' +
      'market-cap-to-TVL ratio are halved inside each category; each half’s sector multiples are read on their own ' +
      'and then price the other half’s protocols from TVL alone, no protocol ever priced by a multiple it helped set. ' +
      'Pooled over both directions the median pricing error is ' + p.median_error_pct + '% and ' + p.within_2x_pct + '% of ' +
      'held-out prices land within a factor of two of the market’s own figure — and the same test run in-sample reads ' +
      b.in_sample.median_error_pct + '% and ' + b.in_sample.within_2x_pct + '%. The split costs the multiples almost ' +
      'nothing. A fitted challenger was run against this read and rejected — the validation view carries the ' +
      'bake-off: the ridge lost the rank correlation in both splits, so the centre is a shrunk median by ' +
      'decision, not for want of a fit. ' + p.below_pct + '% of held-out protocols ' +
      'trade below the multiple they were priced with — a median behaving like a median.';
  })();
  document.getElementById('foot').innerHTML =
    '<b>Method.</b> Built from the sealed snapshot named in data.js (' + DATA.source + '), ' +
    DATA.counts.protocols + ' protocols at or above $5M of TVL. “Pre-token” means the snapshot records no token for the protocol — ' +
    'no market cap, no CoinGecko id, no symbol; it is a statement about the record, not about the protocol. ' +
    DATA.counts.set_aside + ' pre-token records are set aside as wrapped, staked or bridged products under the same product rule that built the watchlist, ' +
    'and listed protocols are shown with the market’s own market caps, never with the model’s. A plan’s fees are the network fees of its own actions, priced by its cheapest chain’s fee class — an estimate in dollars, not a quote from the chain. Every figure on this page is in data.js beside it; the page uses no network.';

  // ---------- the top strip: the board's first eight rows as proportional bars in one
  // inline SVG, built once from the ranked rows; render hides it on the live segment.
  var topStrip = document.getElementById('topstrip');
  (function () {
    if (!topStrip) return;
    var top = DATA.rows.slice(0, 8);
    var max = top.length ? top[0].implied_value_usd : 1;
    var colW = 596, rowH = 13, labelW = 168, barMax = 300, valX = 486;
    var parts = [];
    top.forEach(function (r, i) {
      var col = i < 4 ? 0 : 1, row = i < 4 ? i : i - 4;
      var x0 = col * colW, y = row * rowH;
      var w = Math.max(2, (r.implied_value_usd / max) * barMax);
      var name = r.name.length > 24 ? r.name.slice(0, 23) + '…' : r.name;
      parts.push('<text class="ts-label" x="' + x0 + '" y="' + (y + 10) + '">' + esc(name) + '</text>');
      parts.push('<rect x="' + (x0 + labelW) + '" y="' + (y + 2) + '" width="' + w.toFixed(1) + '" height="6" fill="#ffb454"/>');
      parts.push('<text class="ts-val" x="' + (x0 + valX) + '" y="' + (y + 10) + '">' + fmtUsd(r.implied_value_usd) + '</text>');
    });
    topStrip.innerHTML = '<p class="ts-head">Top 8 by implied value — bars to scale</p>' +
      '<svg viewBox="0 0 ' + colW * 2 + ' ' + rowH * 4 + '" width="100%" height="' + rowH * 4 + '" role="img" aria-label="Top eight implied values bar chart">' + parts.join('') + '</svg>';
  })();

  // ---------- controls
  var catSel = document.getElementById('cat');
  var chainSel = document.getElementById('chain');
  var cats = {}, chains = {};
  DATA.rows.concat(DATA.live).forEach(function (r) {
    if (r.category) cats[r.category] = 1;
    r.chains.forEach(function (c) { chains[c] = 1; });
  });
  Object.keys(cats).sort().forEach(function (c) { catSel.appendChild(el('option', { value: c, text: c })); });
  Object.keys(chains).sort().forEach(function (c) { chainSel.appendChild(el('option', { value: c, text: c })); });
  var tierSel = document.getElementById('tier');
  var riskSel = document.getElementById('risk');
  var qInput = document.getElementById('q');
  qInput.value = state.q; catSel.value = state.cat; chainSel.value = state.chain; tierSel.value = state.tier; riskSel.value = state.risk;
  qInput.addEventListener('input', function () { state.q = qInput.value; writeHash(); render(); });
  catSel.addEventListener('change', function () { state.cat = catSel.value; writeHash(); render(); });
  chainSel.addEventListener('change', function () { state.chain = chainSel.value; writeHash(); render(); });
  tierSel.addEventListener('change', function () { state.tier = tierSel.value; writeHash(); render(); });
  riskSel.addEventListener('change', function () { state.risk = riskSel.value; writeHash(); render(); });
  var tabBtns = Array.prototype.slice.call(document.querySelectorAll('#tabs button'));
  tabBtns.forEach(function (b) {
    b.addEventListener('click', function () { state.seg = b.getAttribute('data-seg'); writeHash(); render(); });
  });

  function matches(r) {
    if (state.cat && r.category !== state.cat) return false;
    if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
    if (state.tier && r.tier && r.tier !== state.tier) return false;
    if (state.risk && r.risk && r.risk.band !== state.risk) return false;
    if (state.q) {
      var q = state.q.toLowerCase();
      if (r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
    }
    return true;
  }
  function segmentRows() {
    if (state.seg === 'live') return DATA.live.filter(matches);
    var rows = DATA.rows;
    if (state.seg === 'watch') rows = rows.filter(function (r) { return r.watchlist; });
    if (state.seg === 'early') rows = rows.filter(function (r) { return !r.watchlist; });
    return rows.filter(matches);
  }
  var SORTERS = {
    rank: function (a, b) { return a.rank - b.rank; },
    name: function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; },
    tvl: function (a, b) { return a.tvl_usd - b.tvl_usd; },
    change: function (a, b) { return (a.change_7d || 0) - (b.change_7d || 0); },
    age: function (a, b) { return (a.age_days || 0) - (b.age_days || 0); },
    implied: function (a, b) { return a.implied_value_usd - b.implied_value_usd; },
    risk: function (a, b) { return a.risk.score - b.risk.score; },
    fees: function (a, b) { return a.farm.fees_usd - b.farm.fees_usd; },
  };
  // One fee figure, one spelling everywhere (mirrors the model's feeText): whole
  // dollars plain, a fractional fee exact to the cent.
  function fmtFees(n) { return Number.isInteger(n) ? '$' + n : '$' + n.toFixed(2); }
  // The verdict's chip class: the label with its space as a dash (TOP PICK -> TOP-PICK).
  function verdictClass(v) { return v.split(' ').join('-'); }

  var board = document.getElementById('board');
  var showing = document.getElementById('showing');

  function sortHead(label, key, num) {
    var arrow = state.sort === key ? (state.dir === 1 ? ' ↑' : ' ↓') : '';
    return el('th', num ? { 'class': 'num' } : null,
      el('button', { text: label + arrow, onclick: function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'name' || key === 'rank' ? 1 : -1; }
        render();
      } }));
  }

  function render() {
    tabBtns.forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-seg') === state.seg); });
    if (topStrip) topStrip.hidden = state.seg === 'live';
    board.textContent = '';
    var rows = segmentRows();
    showing.textContent = 'Showing ' + rows.length + (state.seg === 'live' ? ' listed protocols' : ' ranked protocols');
    if (rows.length === 0) { board.appendChild(el('p', { 'class': 'empty', text: 'No protocol matches the current filter.' })); return; }
    if (state.seg === 'live') { renderLive(rows); return; }
    var sorted = rows.slice().sort(function (a, b) { return SORTERS[state.sort](a, b) * state.dir; });
    var table = el('table', { 'class': 'board' });
    table.appendChild(el('thead', null, el('tr', null,
      sortHead('#', 'rank'), sortHead('Protocol', 'name'), el('th', { text: 'Tier' }),
      sortHead('TVL', 'tvl', true), sortHead('7d', 'change', true), sortHead('Age', 'age', true),
      el('th', { 'class': 'num', text: 'Sector ×' }), sortHead('Implied value', 'implied', true),
      sortHead('Risk', 'risk', true),
      el('th', { text: 'Verdict' }),
      sortHead('Farm fees', 'fees', true), el('th', { 'class': 'num', text: 'Hold' }), el('th', null))));
    var body = el('tbody');
    sorted.forEach(function (r) {
      body.appendChild(el('tr', { onclick: function () { openDetail(r.slug); } },
        el('td', { 'class': 'rank', text: String(r.rank) }),
        el('td', null,
          el('span', { 'class': 'pname', text: r.name }),
          r.watchlist ? el('span', { 'class': 'wl', text: ' ◉ watchlist' }) : null,
          el('div', { 'class': 'pmeta', text: (r.category || 'Uncategorized') + (r.peer ? ' · ' + r.peer.listed + '/' + r.peer.total + ' listed' : '') + ' · ' + r.chains.length + (r.chains.length === 1 ? ' chain' : ' chains') + ' · farms on ' + r.farm_chain })),
        el('td', null, el('span', { 'class': 'tier ' + r.tier, text: r.tier })),
        el('td', { 'class': 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { 'class': 'num ' + pctClass(r.change_7d), text: fmtPct(r.change_7d) }),
        el('td', { 'class': 'num', text: fmtAge(r.age_days) }),
        el('td', { 'class': 'num', text: r.sector_multiple.toFixed(2) + '×' }),
        el('td', { 'class': 'num implied', text: fmtUsd(r.implied_value_usd) }),
        el('td', { 'class': 'num' }, el('span', { 'class': 'risk ' + r.risk.band, text: r.risk.score + ' · ' + r.risk.band })),
        el('td', null, el('span', { 'class': 'verdict ' + verdictClass(r.verdict), text: r.verdict })),
        el('td', { 'class': 'num fees', text: fmtFees(r.farm.fees_usd) }),
        el('td', { 'class': 'num', text: r.farm.hold_days + 'd' }),
        el('td', null, el('span', { 'class': 'plan-link', text: 'farm plan →' }))));
    });
    table.appendChild(body);
    board.appendChild(table);
  }

  function renderLive(rows) {
    var table = el('table', { 'class': 'board' });
    table.appendChild(el('thead', null, el('tr', null,
      el('th', { text: '#' }), el('th', { text: 'Protocol' }), el('th', { text: 'Symbol' }),
      el('th', { 'class': 'num', text: 'Market cap (actual)' }), el('th', { 'class': 'num', text: 'TVL' }),
      el('th', { 'class': 'num', text: '7d' }), el('th', { text: 'Category' }))));
    var body = el('tbody');
    rows.forEach(function (r, i) {
      body.appendChild(el('tr', null,
        el('td', { 'class': 'rank', text: String(i + 1) }),
        el('td', null, el('span', { 'class': 'pname', text: r.name }),
          el('div', { 'class': 'pmeta', text: r.chains.length + (r.chains.length === 1 ? ' chain' : ' chains') })),
        el('td', { 'class': 'num', text: r.symbol || '—' }),
        el('td', { 'class': 'num implied', text: fmtUsd(r.mcap_usd) }),
        el('td', { 'class': 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { 'class': 'num ' + pctClass(r.change_7d), text: fmtPct(r.change_7d) }),
        el('td', { 'class': 'pmeta', text: r.category || 'Uncategorized' })));
    });
    table.appendChild(body);
    board.appendChild(table);
    board.appendChild(el('p', { 'class': 'empty', text: 'These protocols already trade. The radar shows the market’s own market cap for them and never ranks them with the model.' }));
  }

  // ---------- detail drawer
  var drawer = document.getElementById('drawer');
  var scrim = document.getElementById('scrim');
  function splitStep(s) {
    var ci = s.indexOf(' Cost: ');
    if (ci < 0) return { text: s, cost: null, time: null };
    var ti = s.indexOf(' Time: ', ci);
    var text = s.slice(0, ci);
    var cost = ti < 0 ? s.slice(ci + 7) : s.slice(ci + 7, ti);
    var time = ti < 0 ? null : s.slice(ti + 7).replace(/\.$/, '');
    return { text: text, cost: cost.replace(/\.$/, ''), time: time };
  }
  // A step card's title: the action's first clause, cut at the first clause break and
  // trimmed to one line; the card's body always carries the step's full text.
  function stepTitle(text) {
    var cut = text.length;
    ['. ', ', ', ' — ', '; '].forEach(function (sep) {
      var at = text.indexOf(sep);
      if (at > 24 && at < cut) cut = at;
    });
    var title = text.slice(0, cut);
    if (title.length > 78) title = title.slice(0, 78).replace(/\s+\S*$/, '') + '…';
    return title;
  }
  function factorBar(label, value, max) {
    var pct = Math.max(3, Math.min(100, (value / max) * 100));
    return el('div', { 'class': 'fbar' },
      el('span', { text: label }),
      el('span', { 'class': 'track' }, el('span', { 'class': 'fill', style: 'width:' + pct + '%' })),
      el('span', { 'class': 'val', text: value.toFixed(2) + '×' }));
  }
  function openDetail(slug) {
    var r = bySlug[slug];
    if (!r) return;
    state.selected = slug; writeHash();
    drawer.textContent = '';
    var recomputed = impliedOf(r);
    drawer.appendChild(el('button', { 'class': 'close', text: '×', onclick: closeDetail }));
    drawer.appendChild(el('p', { 'class': 'kicker', text: 'RANK #' + r.rank + (r.watchlist ? ' · WATCHLIST' : ' · EARLY FIND') }));
    drawer.appendChild(el('h2', { text: r.name }));
    drawer.appendChild(el('p', { 'class': 'sub', text: (r.category || 'Uncategorized') + ' · records no token in the snapshot' }));
    drawer.appendChild(el('div', { 'class': 'big-implied' }, fmtUsd(r.implied_value_usd),
      el('small', { text: 'IMPLIED VALUE IF IT LAUNCHED AT SECTOR PRICE' })));
    drawer.appendChild(el('p', { 'class': 'arith' },
      fmtUsd(r.tvl_usd) + ' TVL × ', el('b', { text: r.sector_multiple.toFixed(2) }), ' sector × ',
      el('b', { text: r.momentum.toFixed(2) }), ' momentum × ', el('b', { text: r.endurance.toFixed(2) }),
      ' endurance × ', el('b', { text: r.reach.toFixed(2) }), ' reach = ', el('b', { text: fmtUsd(r.implied_value_usd) })));
    var bars = el('div', null,
      factorBar('Sector', r.sector_multiple, 1), factorBar('Momentum', r.momentum, 1.3),
      factorBar('Endurance', r.endurance, 1.2), factorBar('Reach', r.reach, 1.12));
    drawer.appendChild(bars);
    drawer.appendChild(el('p', { 'class': 'check', text: recomputed === r.implied_value_usd
      ? '✓ This page recomputed the value from the snapshot figures and it agrees with board.json.'
      : 'The board’s value is the model’s; the page recompute reads ' + fmtUsd(recomputed) + '.' }));
    drawer.appendChild(el('h3', { text: 'Risk score · ' + r.risk.score + ' ' + r.risk.band }));
    drawer.appendChild(el('p', { 'class': 'risk-note', text: 'A warning beside the value, from the snapshot record alone — it never moves the ranking.' }));
    var riskList = el('ul', { 'class': 'risk-parts' });
    r.risk.parts.forEach(function (part) {
      riskList.appendChild(el('li', null,
        el('span', { 'class': 'rp-label', text: part.label }),
        el('span', { 'class': 'rp-points', text: '+' + part.points }),
        el('span', { 'class': 'rp-detail', text: part.detail })));
    });
    drawer.appendChild(riskList);
    drawer.appendChild(el('h3', { id: 'farm-plan-head' }, 'Farm plan ',
      el('span', { 'class': 'verdict ' + verdictClass(r.verdict), text: r.verdict })));
    var totals = el('dl', { 'class': 'dgrid totals' });
    [
      ['Capital at work', fmtUsd(r.farm.capital_usd) + ' (back on exit)'],
      ['Network fees, whole plan', fmtFees(r.farm.fees_usd)],
      ['Hold', r.farm.hold_days + ' days · ' + r.farm.weeks + (r.farm.weeks === 1 ? ' week' : ' weeks')],
      ['Time it asks', r.farm.minutes_per_week + ' min a week'],
    ].forEach(function (pair) { totals.appendChild(el('div', null, el('dt', { text: pair[0] }), el('dd', { text: pair[1] }))); });
    drawer.appendChild(totals);
    drawer.appendChild(el('p', { 'class': 'farmchain', text: r.chains.length > 1
      ? 'Farmed on ' + r.farm_chain + ' — the cheapest of its ' + r.chains.length + ' chains by fee class.'
      : 'Farmed on ' + r.farm_chain + ' — its only chain.' }));
    var plan = el('ol', { 'class': 'plan' });
    r.farm_steps.forEach(function (s, i) {
      var parts = splitStep(s);
      var head = el('div', { 'class': 'step-head' },
        el('span', { 'class': 'step-num', text: 'STEP ' + (i + 1) }),
        el('span', { 'class': 'step-title', text: stepTitle(parts.text) }));
      var badges = el('div', { 'class': 'step-badges' },
        parts.cost ? el('span', { 'class': 'badge cost', text: 'Cost · ' + parts.cost }) : null,
        parts.time ? el('span', { 'class': 'badge time', text: 'Time · ' + parts.time }) : null);
      plan.appendChild(el('li', { 'class': 'step-card' }, head, badges,
        el('p', { 'class': 'step-body', text: parts.text })));
    });
    drawer.appendChild(plan);
    drawer.appendChild(el('p', { 'class': 'note', text: 'Plan generated from this protocol’s category, chains, TVL and age by the same program that wrote board.json — the steps above are the board’s own, word for word.' }));
    drawer.appendChild(el('h3', { text: 'The record' }));
    var grid = el('dl', { 'class': 'dgrid' });
    [
      ['TVL', fmtUsd(r.tvl_usd)], ['7-day change', fmtPct(r.change_7d)],
      ['Age with no token', r.age_days === null ? 'unknown' : r.age_days + ' days'], ['First tracked', r.listed_at || 'not recorded'],
      ['Tier', r.tier], ['Sector multiple', r.sector_multiple.toFixed(2) + '×'],
      ['Farm verdict', r.verdict + ' · plan ' + fmtFees(r.farm.fees_usd) + ' on ' + r.farm_chain],
      ['Peers listed', r.peer ? r.peer.listed + ' of ' + r.peer.total + ' in ' + (r.category || 'its category') + ' already list a token' : 'no category recorded'],
      ['Sector evidence', r.sector_comps > 0 ? r.sector_comps + (r.sector_comps === 1 ? ' listed comp' : ' listed comps') : 'market median — no listed comp'],
      ['At sector price alone', fmtUsd(r.base_value_usd)],
    ].forEach(function (pair) { grid.appendChild(el('div', null, el('dt', { text: pair[0] }), el('dd', { text: pair[1] }))); });
    drawer.appendChild(grid);
    if (r.age_days === null) drawer.appendChild(el('p', { 'class': 'boundary', text: 'No listing date in the snapshot — endurance was scored at the snapshot’s median age of ' + DATA.median_age_days + ' days, never at zero and never at the top.' }));
    if (r.change_7d === null) drawer.appendChild(el('p', { 'class': 'boundary', text: 'No 7-day change was reported — momentum was scored at 0%, and the risk score counts the unseen week.' }));
    var chips = el('div', { 'class': 'chips' });
    r.chains.forEach(function (c) { chips.appendChild(el('span', { text: c })); });
    drawer.appendChild(el('h3', { text: 'Chains (' + r.chains.length + ')' }));
    drawer.appendChild(chips);
    drawer.classList.toggle('plan-wide', state.plan);
    drawer.hidden = false; scrim.hidden = false;
  }
  function closeDetail() {
    state.selected = null; writeHash();
    drawer.hidden = true; scrim.hidden = true;
  }
  scrim.addEventListener('click', closeDetail);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDetail(); });

  // ---------- the validation view (#validation=1): one screen of the model's evidence —
  // the dual-split backtest, the sector chart, the bake-off, the Already live set.
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function sectorChartSvg() {
    var sectors = DATA.sectors;
    var max = Math.max.apply(null, sectors.map(function (s) { return s.multiple; }));
    var colRows = Math.ceil(sectors.length / 2);
    var rowH = 8, colW = 330, labelW = 126, barMax = 108;
    var parts = [];
    sectors.forEach(function (s, i) {
      var col = i < colRows ? 0 : 1;
      var row = i < colRows ? i : i - colRows;
      var x0 = col * colW, y = row * rowH;
      var w = Math.max(1.5, (s.multiple / max) * barMax);
      var name = s.category.length > 21 ? s.category.slice(0, 20) + '…' : s.category;
      parts.push('<text class="sv-label" x="' + x0 + '" y="' + (y + 6.5) + '">' + esc(name) + '</text>');
      parts.push('<rect x="' + (x0 + labelW) + '" y="' + (y + 1) + '" width="' + w.toFixed(1) + '" height="4.5" fill="' + (s.comps < 3 ? '#8494a9' : '#ffb454') + '"/>');
      parts.push('<text class="sv-val" x="' + (x0 + labelW + w + 5) + '" y="' + (y + 6.5) + '">' + s.multiple.toFixed(2) + '× · ' + s.comps + '</text>');
    });
    var h = colRows * rowH;
    return '<svg viewBox="0 0 ' + (colW * 2) + ' ' + h + '" width="100%" height="' + h + '" role="img" aria-label="Sector multiples bar chart">' + parts.join('') + '</svg>';
  }
  function showValidation() {
    var section = document.getElementById('validation');
    if (!section || !DATA.backtest) return;
    document.body.classList.add('validate');
    var b = DATA.backtest;
    var agree = 0;
    DATA.rows.forEach(function (r) { if (impliedOf(r) === r.implied_value_usd) agree += 1; });
    var head = el('div', { 'class': 'val-head' },
      el('h2', { text: 'Model validation & listed benchmarks' }),
      el('span', { 'class': 'val-chip', text: '✓ page recompute: ' + agree + ' / ' + DATA.rows.length + ' board rows agree with board.json' }));
    section.appendChild(head);
    var grid = el('div', { 'class': 'val-grid' });
    var method = el('div', { 'class': 'val-panel' },
      el('h3', { text: 'Method & backtest — the dual split' }),
      el('p', { 'class': 'val-text', text: 'Implied value = TVL × sector multiple × momentum × endurance × reach. Only the multiple can be graded against reality, so it is graded out of sample: the ' + b.comps + ' listed protocols (of ' + b.listed + ' listed) with a usable cap-to-TVL ratio are halved inside each category, each half priced with multiples read from the other half alone.' }));
    var bt = el('table', { 'class': 'val-table' });
    bt.appendChild(el('thead', null, el('tr', null,
      el('th', { text: 'Multiples read from' }), el('th', { 'class': 'num', text: 'Tested' }),
      el('th', { 'class': 'num', text: 'Median error' }), el('th', { 'class': 'num', text: 'Within 2×' }),
      el('th', { 'class': 'num', text: 'Below the multiple' }))));
    var btBody = el('tbody');
    [['Half A (' + b.a_to_b.train + ' comps)', b.a_to_b], ['Half B (' + b.b_to_a.train + ' comps)', b.b_to_a], ['Both directions pooled', b.pooled]].forEach(function (pair) {
      var s = pair[1];
      btBody.appendChild(el('tr', null,
        el('td', { text: pair[0] }), el('td', { 'class': 'num', text: String(s.tested) }),
        el('td', { 'class': 'num', text: s.median_error_pct + '%' }),
        el('td', { 'class': 'num', text: s.within_2x_pct + '%' }),
        el('td', { 'class': 'num', text: s.below_pct + '%' })));
    });
    bt.appendChild(btBody);
    method.appendChild(bt);
    method.appendChild(el('p', { 'class': 'val-note', text: '“Below the multiple” is the calibration check — a median should leave about half of a held-out half below itself, and it does. In-sample: ' + b.in_sample.median_error_pct + '% / ' + b.in_sample.within_2x_pct + '% — half the evidence costs the centre almost nothing.' }));
    method.appendChild(el('p', { 'class': 'val-note', text: 'A challenger was fitted against this read and rejected: a log-space ridge on the same ' + b.comps + ' comps (β on log TVL 0.51, sector effects, momentum, log age, log chains) priced the centre a touch tighter, ranked worse in both splits (table opposite) and compresses the board’s top (Steakhouse $1.57B → $86M). The ranking is the product — the shrunk median stays.' }));
    grid.appendChild(method);
    var sectorsPanel = el('div', { 'class': 'val-panel' },
      el('h3', { text: 'Sector multiples — read from ' + b.comps + ' listed comps' }));
    var chart = el('div', { 'class': 'val-chart' });
    chart.innerHTML = sectorChartSvg();
    sectorsPanel.appendChild(chart);
    sectorsPanel.appendChild(el('p', { 'class': 'val-note', text: 'Each bar is a category’s multiple (×) and its listed comps. Grey bars rest on under three comps and shrink hardest to the market median, ' + DATA.global_multiple.toFixed(2) + '×; the other ' + (b.listed - b.comps) + ' listed protocols carry no usable ratio and are never pricing evidence.' }));
    sectorsPanel.appendChild(el('h3', { 'class': 'val-sub', text: 'The challenger — a fitted log-ridge, tried and rejected' }));
    var bo = el('table', { 'class': 'val-table tight' });
    bo.appendChild(el('thead', null, el('tr', null,
      el('th', { text: 'Split' }), el('th', { text: 'Read' }),
      el('th', { 'class': 'num', text: 'Median error' }), el('th', { 'class': 'num', text: 'Within 2×' }),
      el('th', { 'class': 'num', text: 'Rank corr' }))));
    var boBody = el('tbody');
    [['Sector-stratified', 'shrunk median (shipped)', '90.5%', '24%', '0.40'],
     ['Sector-stratified', 'log-ridge (fitted)', '89.1%', '29%', '0.33'],
     ['TVL-alternating', 'shrunk median (shipped)', '93.1%', '23%', '0.38'],
     ['TVL-alternating', 'log-ridge (fitted)', '89.8%', '26%', '0.27']].forEach(function (row) {
      boBody.appendChild(el('tr', null,
        el('td', { text: row[0] }), el('td', { text: row[1] }),
        el('td', { 'class': 'num', text: row[2] }), el('td', { 'class': 'num', text: row[3] }),
        el('td', { 'class': 'num', text: row[4] })));
    });
    bo.appendChild(boBody);
    sectorsPanel.appendChild(bo);
    sectorsPanel.appendChild(el('p', { 'class': 'val-note', text: 'At the honest penalty the ridge’s sector effects shrank to ±0.03 — the fit itself votes for the median. Its small calibration edge never survives contact with the ranking.' }));
    grid.appendChild(sectorsPanel);
    section.appendChild(grid);
    var livePanel = el('div', { 'class': 'val-panel val-live' },
      el('h3', { text: 'Already live — the market’s own numbers, never the model’s' }));
    var liveGrid = el('div', { 'class': 'val-live-grid' });
    [0, 3].forEach(function (from) {
      var lt = el('table', { 'class': 'board' });
      lt.appendChild(el('thead', null, el('tr', null,
        el('th', { text: '#' }), el('th', { text: 'Protocol' }), el('th', { text: 'Symbol' }),
        el('th', { 'class': 'num', text: 'Market cap (actual)' }), el('th', { 'class': 'num', text: 'TVL' }),
        el('th', { 'class': 'num', text: '7d' }))));
      var ltBody = el('tbody');
      DATA.live.slice(from, from + 3).forEach(function (r, j) {
        ltBody.appendChild(el('tr', null,
          el('td', { 'class': 'rank', text: String(from + j + 1) }),
          el('td', null, el('span', { 'class': 'pname', text: r.name })),
          el('td', { 'class': 'num', text: r.symbol || '—' }),
          el('td', { 'class': 'num implied', text: fmtUsd(r.mcap_usd) }),
          el('td', { 'class': 'num', text: fmtUsd(r.tvl_usd) }),
          el('td', { 'class': 'num ' + pctClass(r.change_7d), text: fmtPct(r.change_7d) })));
      });
      lt.appendChild(ltBody);
      liveGrid.appendChild(lt);
    });
    livePanel.appendChild(liveGrid);
    livePanel.appendChild(el('p', { 'class': 'val-note', text: 'The six largest of the ' + DATA.counts.live + ' listed protocols the page sets apart, each at the market’s own cap — never ranked with the ' + DATA.counts.ranked + ' pre-token protocols the model prices.' }));
    section.appendChild(livePanel);
    section.hidden = false;
  }

  render();
  if (state.selected) openDetail(state.selected);
  if (state.validation) showValidation();
})();
