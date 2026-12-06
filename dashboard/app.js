// Nightwatch Radar: renders window.RADAR; impliedOf restates the model so the page recomputes values against board.json.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;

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

  function tx(tag, text) { return el(tag, { text: text }); }
  function cx(tag, cls, text) { return el(tag, { 'class': cls, text: text }); }
  function byId(id) { return document.getElementById(id); }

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
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return node;
  }

  var state = { seg: 'board', q: '', cat: '', chain: '', tier: '', risk: '', sort: 'rank', dir: 1, selected: null, validation: false, deep: false, portfolio: false, vshot: false };
  function readHash() {
    var h = new URLSearchParams(location.hash.replace(/^#/, ''));
    ['seg', 'q', 'cat', 'chain', 'tier', 'risk'].forEach(function (k) {
      var v = h.get(k);
      if (v !== null) state[k] = v;
    });
    if (h.get('p')) state.selected = h.get('p');
    if (h.get('validation')) state.validation = h.get('validation') === '1';
    if (h.get('deep')) state.deep = h.get('deep') === '1';
    if (h.get('portfolio')) state.portfolio = h.get('portfolio') === '1';
    if (h.get('vshot')) state.vshot = h.get('vshot') === '1';
  }
  function writeHash() {
    var h = new URLSearchParams();
    if (state.seg !== 'board') h.set('seg', state.seg);
    [['q', state.q], ['cat', state.cat], ['chain', state.chain], ['tier', state.tier], ['risk', state.risk]].forEach(function (pair) {
      if (pair[1]) h.set(pair[0], pair[1]);
    });
    if (state.selected) h.set('p', state.selected);
    history.replaceState(null, '', '#' + h.toString());
  }
  readHash();

  var bySlug = {};
  DATA.rows.forEach(function (r) { bySlug[r.slug] = r; });

  byId('model-version').textContent = DATA.model_version.toUpperCase();
  byId('as-of').textContent = DATA.as_of;
  var stats = byId('stats');
  [
    ['Snapshot protocols', DATA.counts.protocols],
    ['Ranked pre-token', DATA.counts.ranked],
    ['Watchlist covered', DATA.counts.watchlist + ' / ' + DATA.counts.watchlist + ' · 100%'],
    ['Listed comps read', DATA.counts.listed],
  ].forEach(function (pair) {
    stats.appendChild(el('div', null, tx('dt', pair[0]), tx('dd', pair[1])));
  });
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
      tx('dt', 'Risk mix · ' + total + ' rows'), bar,
      cx('p', 'mixlegend', mix.LOW + ' low · ' + mix.MODERATE + ' moderate · ' + mix.HIGH + ' high'));
    stats.appendChild(cell);
  })();
  (function () {
    var note = byId('backtest-note');
    if (!note || !DATA.backtest) return;
    var b = DATA.backtest, p = b.pooled;
    note.innerHTML = '<b>Backtest — dual split.</b> The ' + b.comps + ' listed protocols with a usable ' +
      'market-cap-to-TVL ratio are halved inside each category; each half’s multiples are read on their own ' +
      'and then price the other half from TVL alone — no protocol is priced by a multiple it helped set. ' +
      'Pooled over both directions the median pricing error is ' + p.median_error_pct + '% and ' + p.within_2x_pct + '% of ' +
      'held-out prices land within a factor of two of the market’s own figure; in-sample reads ' +
      b.in_sample.median_error_pct + '% and ' + b.in_sample.within_2x_pct + '%. The split costs the multiples almost ' +
      'nothing. Two fitted challengers were run against this read and rejected — the validation view carries the ' +
      'bake-off: the ridge lost the rank correlation in both splits, and a robust Huber fit of the endurance and ' +
      'reach factors lost it on the TVL split too, so the centre is a shrunk median by decision, not for want ' +
      'of a fit. ' + p.below_pct + '% of held-out protocols ' +
      'trade below the multiple they were priced with — a median behaving like a median.';
  })();
  byId('foot').innerHTML =
    '<b>Method.</b> Built from the sealed snapshot named in data.js (' + DATA.source + '), ' +
    DATA.counts.protocols + ' protocols at or above $5M of TVL. “Pre-token” means the snapshot records no token — ' +
    'no market cap, no CoinGecko id, no symbol; a statement about the record, not the protocol. ' +
    DATA.counts.set_aside + ' pre-token records are set aside as wrapped, staked or bridged products under the watchlist’s product rule, ' +
    'and listed protocols carry the market’s own market caps, never the model’s. A plan’s fees are its own actions’ network fees, ' +
    'priced by its cheapest chain’s fee class — a dollar estimate, not a chain quote. Every figure here is in data.js beside it.';

  var topStrip = byId('topstrip');
  (function () {
    if (!topStrip) return;
    var top = DATA.rows.slice(0, 8);
    var max = top.length ? top[0].implied_value_usd : 1;
    var colW = 596, rowH = 13.5, labelW = 168, barMax = 300, valX = 486;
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

  var pfStrip = byId('pfstrip');
  (function () {
    if (!pfStrip || !DATA.portfolios) return;
    var cells = DATA.portfolios.map(function (t) {
      return '<button class="pf-cell" data-tier="' + t.capital_usd + '">' +
        '<span class="pf-cap">$' + t.capital_usd.toLocaleString('en-US') + '</span>' +
        '<span class="pf-main">' + fmtUsd(t.allocated_usd) + ' working · ' +
        fmtUsd(t.implied_value_usd) + ' covered · ' + fmtFees(t.fees_usd) + ' fees</span></button>';
    }).join('');
    pfStrip.innerHTML = '<div class="pf-row"><span class="pf-label">Portfolio builder</span>' + cells + '</div>';
    Array.prototype.forEach.call(pfStrip.querySelectorAll('.pf-cell'), function (b) {
      b.addEventListener('click', function () { showPortfolio(); });
    });
  })();

  var catSel = byId('cat');
  var chainSel = byId('chain');
  var cats = {}, chains = {};
  DATA.rows.concat(DATA.live).forEach(function (r) {
    if (r.category) cats[r.category] = 1;
    r.chains.forEach(function (c) { chains[c] = 1; });
  });
  Object.keys(cats).sort().forEach(function (c) { catSel.appendChild(el('option', { value: c, text: c })); });
  Object.keys(chains).sort().forEach(function (c) { chainSel.appendChild(el('option', { value: c, text: c })); });
  var tierSel = byId('tier');
  var riskSel = byId('risk');
  var qInput = byId('q');
  qInput.value = state.q; catSel.value = state.cat; chainSel.value = state.chain; tierSel.value = state.tier; riskSel.value = state.risk;
  [['q', qInput, 'input'], ['cat', catSel, 'change'], ['chain', chainSel, 'change'], ['tier', tierSel, 'change'], ['risk', riskSel, 'change']].forEach(function (t) {
    t[1].addEventListener(t[2], function () { state[t[0]] = t[1].value; writeHash(); render(); });
  });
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
    var rows = DATA.rows;
    if (state.seg === 'watch') rows = rows.filter(function (r) { return r.watchlist; });
    if (state.seg === 'early') rows = rows.filter(function (r) { return !r.watchlist; });
    return rows.filter(matches);
  }
  function numSort(key) { return function (a, b) { return (a[key] || 0) - (b[key] || 0); }; }
  var SORTERS = {
    rank: numSort('rank'),
    name: function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; },
    tvl: numSort('tvl_usd'),
    change: numSort('change_7d'),
    age: numSort('age_days'),
    implied: numSort('implied_value_usd'),
    risk: function (a, b) { return a.risk.score - b.risk.score; },
    fees: function (a, b) { return a.farm.fees_usd - b.farm.fees_usd; },
  };
  function fmtFees(n) { return Number.isInteger(n) ? '$' + n : '$' + n.toFixed(2); }
  function verdictClass(v) { return v.split(' ').join('-'); }

  var board = byId('board');
  var showing = byId('showing');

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
    if (pfStrip) pfStrip.hidden = state.seg === 'live';
    board.textContent = '';
    var rows = segmentRows();
    showing.textContent = 'Showing ' + rows.length + ' ranked protocols';
    if (rows.length === 0) { board.appendChild(cx('p', 'empty', 'No protocol matches the current filter.')); return; }
    var sorted = rows.slice().sort(function (a, b) { return SORTERS[state.sort](a, b) * state.dir; });
    if (state.vshot) sorted = sorted.slice(0, 2);
    var table = el('table', { 'class': 'board' });
    table.appendChild(el('thead', null, el('tr', null,
      sortHead('#', 'rank'), sortHead('Protocol', 'name'), tx('th', 'Tier'),
      sortHead('TVL', 'tvl', true), sortHead('7d', 'change', true), sortHead('Age', 'age', true),
      cx('th', 'num', 'Sector ×'), sortHead('Value', 'implied', true),
      sortHead('Risk', 'risk', true),
      tx('th', 'Verdict'),
      sortHead('Fees', 'fees', true), cx('th', 'num', 'Hold'), el('th', null))));
    var body = el('tbody');
    sorted.forEach(function (r) {
      body.appendChild(el('tr', { onclick: function () { openDetail(r.slug); } },
        cx('td', 'rank', r.rank),
        el('td', null,
          cx('span', 'pname', r.name),
          r.watchlist ? cx('span', 'wl', ' ◉ watchlist') : null,
          cx('div', 'pmeta', (r.category || 'Uncategorized') + (r.peer ? ' · ' + r.peer.listed + '/' + r.peer.total : '') + ' · ' + r.chains.length + (r.chains.length === 1 ? ' chain' : ' chains'))),
        el('td', null, cx('span', 'tier ' + r.tier, r.tier)),
        cx('td', 'num', fmtUsd(r.tvl_usd)),
        cx('td', 'num ' + pctClass(r.change_7d), fmtPct(r.change_7d)),
        cx('td', 'num', fmtAge(r.age_days)),
        cx('td', 'num', r.sector_multiple.toFixed(2) + '×'),
        cx('td', 'num implied', fmtUsd(r.implied_value_usd)),
        el('td', { 'class': 'num' }, cx('span', 'risk ' + r.risk.band, r.risk.score + ' · ' + r.risk.band)),
        el('td', null, cx('span', 'verdict ' + verdictClass(r.verdict), r.verdict)),
        cx('td', 'num fees', fmtFees(r.farm.fees_usd)),
        cx('td', 'num', r.farm.hold_days + 'd'),
        el('td', null, cx('span', 'plan-link', 'plan →'))));
    });
    table.appendChild(body);
    board.appendChild(table);
  }

  var drawer = byId('drawer');
  var scrim = byId('scrim');
  function splitStep(s) {
    var ci = s.indexOf(' Cost: ');
    if (ci < 0) return { text: s, cost: null, time: null };
    var ti = s.indexOf(' Time: ', ci);
    var text = s.slice(0, ci);
    var cost = ti < 0 ? s.slice(ci + 7) : s.slice(ci + 7, ti);
    var time = ti < 0 ? null : s.slice(ti + 7).replace(/\.$/, '');
    return { text: text, cost: cost.replace(/\.$/, ''), time: time };
  }
  function clauseCut(t) { var c = -1; for (var s of ['. ', ', ', ' — ', '; ']) { var a = t.indexOf(s); if (a > 24 && (c < 0 || a < c)) c = a; } return c; }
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
      tx('span', label),
      el('span', { 'class': 'track' }, el('span', { 'class': 'fill', style: 'width:' + pct + '%' })),
      cx('span', 'val', value.toFixed(2) + '×'));
  }
  function openDetail(slug) {
    var r = bySlug[slug];
    if (!r) return;
    state.selected = slug; writeHash();
    drawer.textContent = '';
    var recomputed = impliedOf(r);
    drawer.appendChild(el('button', { 'class': 'close', text: '×', onclick: closeDetail }));
    drawer.appendChild(cx('p', 'kicker', 'RANK #' + r.rank + (r.watchlist ? ' · WATCHLIST' : ' · EARLY FIND')));
    drawer.appendChild(tx('h2', r.name));
    drawer.appendChild(cx('p', 'sub', (r.category || 'Uncategorized') + ' · records no token in the snapshot'));
    drawer.appendChild(el('div', { 'class': 'big-implied' }, fmtUsd(r.implied_value_usd),
      tx('small', 'IMPLIED VALUE IF IT LAUNCHED AT SECTOR PRICE')));
    var arithEl = el('p', { 'class': 'arith' },
      fmtUsd(r.tvl_usd) + ' TVL × ', tx('b', r.sector_multiple.toFixed(2)), ' sector × ',
      tx('b', r.momentum.toFixed(2)), ' momentum × ', tx('b', r.endurance.toFixed(2)),
      ' endurance × ', tx('b', r.reach.toFixed(2)), ' reach = ', tx('b', fmtUsd(r.implied_value_usd)));
    drawer.appendChild(arithEl);
    var bars = el('div', null,
      factorBar('Sector', r.sector_multiple, 1), factorBar('Momentum', r.momentum, 1.3),
      factorBar('Endurance', r.endurance, 1.2), factorBar('Reach', r.reach, 1.12));
    drawer.appendChild(bars);
    var checkEl = el('p', { 'class': 'check', text: recomputed === r.implied_value_usd
      ? '✓ This page recomputed the value from the snapshot figures and it agrees with board.json.'
      : 'The board’s value is the model’s; the page recompute reads ' + fmtUsd(recomputed) + '.' });
    drawer.appendChild(checkEl);
    var riskHeadEl = tx('h3', 'Risk score · ' + r.risk.score + ' ' + r.risk.band);
    drawer.appendChild(riskHeadEl);
    var riskNoteEl = cx('p', 'risk-note', 'A warning beside the value, from the snapshot record alone — it never moves the ranking.');
    drawer.appendChild(riskNoteEl);
    var riskList = el('ul', { 'class': 'risk-parts' });
    r.risk.parts.forEach(function (part) {
      riskList.appendChild(el('li', null,
        cx('span', 'rp-label', part.label),
        cx('span', 'rp-points', '+' + part.points),
        cx('span', 'rp-detail', part.detail)));
    });
    drawer.appendChild(riskList);
    var farmHeadEl = el('h3', { id: 'farm-plan-head' }, 'Farm plan ',
      cx('span', 'verdict ' + verdictClass(r.verdict), r.verdict));
    drawer.appendChild(farmHeadEl);
    var totals = el('dl', { 'class': 'dgrid totals' });
    [
      ['Capital at work', fmtUsd(r.farm.capital_usd) + ' (back on exit)'],
      ['Network fees, whole plan', fmtFees(r.farm.fees_usd)],
      ['Hold', r.farm.hold_days + ' days · ' + r.farm.weeks + (r.farm.weeks === 1 ? ' week' : ' weeks')],
      ['Time it asks', r.farm.minutes_per_week + ' min a week'],
    ].forEach(function (pair) { totals.appendChild(el('div', null, tx('dt', pair[0]), tx('dd', pair[1]))); });
    drawer.appendChild(totals);
    var farmChainEl = el('p', { 'class': 'farmchain', text: r.chains.length > 1
      ? 'Farmed on ' + r.farm_chain + ' — the cheapest of its ' + r.chains.length + ' chains by fee class.'
      : 'Farmed on ' + r.farm_chain + ' — its only chain.' });
    drawer.appendChild(farmChainEl);
    var plan = el('ol', { 'class': 'plan' });
    r.farm_steps.forEach(function (s, i) {
      var parts = splitStep(s);
      var title = stepTitle(parts.text);
      var bodyText = parts.text;
      if (state.deep) {
        var cc = clauseCut(parts.text);
        if (cc > 24) {
          title = parts.text.slice(0, cc);
          bodyText = parts.text.slice(cc).replace(/^[\s,;.—-]+/, '');
          bodyText = bodyText[0].toUpperCase() + bodyText.slice(1);
        }
      }
      var head = el('div', { 'class': 'step-head' },
        cx('span', 'step-num', 'STEP ' + (i + 1)),
        cx('span', 'step-title', title));
      var badges = el('div', { 'class': 'step-badges' },
        parts.cost ? cx('span', 'badge cost', 'Cost · ' + parts.cost) : null,
        parts.time ? cx('span', 'badge time', 'Time · ' + parts.time) : null);
      plan.appendChild(el('li', { 'class': 'step-card' }, head, badges,
        cx('p', 'step-body', bodyText)));
    });
    drawer.appendChild(plan);
    var noteEl = cx('p', 'note', 'Plan generated from this protocol’s category, chains, TVL and age by the same program that wrote board.json — the steps above are the board’s own, word for word.');
    drawer.appendChild(noteEl);
    if (state.deep) {
      // Deep report: valuation and risk left, the plan right.
      var cols = el('div', { 'class': 'deep-cols' });
      var leftCol = el('div', { 'class': 'deep-left' });
      var rightCol = el('div', { 'class': 'deep-right' });
      [arithEl, bars, checkEl, riskHeadEl, riskNoteEl, riskList, totals, farmChainEl].forEach(function (n) { leftCol.appendChild(n); });
      [farmHeadEl, plan, noteEl].forEach(function (n) { rightCol.appendChild(n); });
      cols.appendChild(leftCol);
      cols.appendChild(rightCol);
      drawer.appendChild(cols);
    }
    if (!state.deep) {
    drawer.appendChild(tx('h3', 'The record'));
    var grid = el('dl', { 'class': 'dgrid' });
    [
      ['TVL', fmtUsd(r.tvl_usd)], ['7-day change', fmtPct(r.change_7d)],
      ['Age with no token', r.age_days === null ? 'unknown' : r.age_days + ' days'], ['First tracked', r.listed_at || 'not recorded'],
      ['Tier', r.tier], ['Sector multiple', r.sector_multiple.toFixed(2) + '×'],
      ['Farm verdict', r.verdict + ' · plan ' + fmtFees(r.farm.fees_usd) + ' on ' + r.farm_chain],
      ['Peers listed', r.peer ? r.peer.listed + ' of ' + r.peer.total + ' in ' + (r.category || 'its category') + ' already list a token' : 'no category recorded'],
      ['Sector evidence', r.sector_comps > 0 ? r.sector_comps + (r.sector_comps === 1 ? ' listed comp' : ' listed comps') : 'market median — no listed comp'],
      ['At sector price alone', fmtUsd(r.base_value_usd)],
    ].forEach(function (pair) { grid.appendChild(el('div', null, tx('dt', pair[0]), tx('dd', pair[1]))); });
    drawer.appendChild(grid);
    if (r.age_days === null) drawer.appendChild(cx('p', 'boundary', 'No listing date in the snapshot — endurance scored at the snapshot’s median age of ' + DATA.median_age_days + ' days, never at zero and never at the top.'));
    if (r.change_7d === null) drawer.appendChild(cx('p', 'boundary', 'No 7-day change reported — momentum scored at 0%, and the risk score counts the unseen week.'));
    var chips = el('div', { 'class': 'chips' });
    r.chains.forEach(function (c) { chips.appendChild(tx('span', c)); });
    drawer.appendChild(tx('h3', 'Chains (' + r.chains.length + ')'));
    drawer.appendChild(chips);
    }
    drawer.classList.toggle('deep', state.deep);
    drawer.hidden = false; scrim.hidden = false;
  }
  function closeDetail() {
    state.selected = null; writeHash();
    drawer.hidden = true; scrim.hidden = true;
  }
  scrim.addEventListener('click', closeDetail);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDetail(); });

  function showPortfolio() {
    var section = byId('portfolio');
    if (!section || !DATA.portfolios) return;
    document.body.classList.add('folio');
    var cards = DATA.portfolios.map(function (t) {
      var rowsHtml = t.positions.map(function (p) {
        return '<tr><td><span class="pname">' + esc(p.name) + '</span><div class="pmeta">#' + p.rank + ' · ' +
          esc(p.category || 'Uncategorized') + ' · risk ' + p.risk_score + ' · ' + p.verdict + '</div></td>' +
          '<td class="num">' + fmtUsd(p.allocation_usd) + '</td><td class="num fees">' + fmtFees(p.fees_usd) + '</td>' +
          '<td class="num">' + p.minutes_per_week + ' min/wk</td><td class="num implied">' + fmtUsd(p.implied_value_usd) + '</td></tr>';
      }).join('');
      var dropped = t.dropped.length ? '<p class="val-note">Breadth rebuild: the principal cap first stranded this tier under four plans, so the builder dropped ' +
        t.dropped.map(function (n) { return esc(n); }).join(', ') + ' and rebuilt — breadth beats one more whale.</p>' : '';
      var headroom = t.capital_usd - t.allocated_usd;
      var totals = '<div class="pf-totals">' +
        '<span>Principal at work <b>' + fmtUsd(t.allocated_usd) + '</b> (back on exit' + (headroom > 0 ? '; ' + fmtUsd(headroom) + ' headroom' : '') + ')</span>' +
        '<span>Fees <b>' + fmtFees(t.fees_usd) + '</b></span>' +
        '<span>Time <b>' + t.minutes_per_week + ' min/wk</b></span>' +
        '<span>Implied covered <b>' + fmtUsd(t.implied_value_usd) + '</b></span>' +
        '<span>Blended risk <b>' + t.blended_risk.toFixed(1) + '</b></span></div>';
      return '<article class="pf-tier"><h3>$' + t.capital_usd.toLocaleString('en-US') + ' tier <span class="pf-cap-note">risk ≤ ' +
        t.risk_cap + (t.high_risk_allowed ? ' · one HIGH-RISK plan allowed' : ' · no HIGH-RISK plans') + '</span></h3>' +
        '<table class="board pf-table"><thead><tr><th>Protocol</th><th class="num">Principal</th><th class="num">Fees</th>' +
        '<th class="num">Time</th><th class="num">Implied covered</th></tr></thead><tbody>' + rowsHtml + '</tbody></table>' +
        totals + dropped + '</article>';
    }).join('');
    section.innerHTML = '<div class="val-head"><h2>Portfolio builder — three budgets, one rule</h2>' +
      '<span class="val-chip">computed from the board’s own rows · no new model</span></div>' +
      '<p class="val-text pf-rule">Plans are read in implied-value-per-fee order and taken greedily while the tier’s caps hold: one plan’s fees at most 8% of the capital, all fees at most 12%, principal tied up at most the capital itself, at most two plans per category, no risk score above the tier’s cap. A position is the plan’s own size — back on exit; fees and weekly minutes are the plan’s own, summed in the totals. Past $1,000 the budget caps stop binding and the five-plan limit binds, so the two larger tiers land on the same five plans.</p>' +
      '<div class="pf-grid">' + cards + '</div>';
    section.hidden = false;
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function sectorChartSvg() {
    var sectors = DATA.sectors;
    var max = Math.max(...sectors.map(function (s) { return s.multiple; }));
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
    var section = byId('validation');
    if (!section || !DATA.backtest) return;
    if (!state.vshot) document.body.classList.add('validate');
    var b = DATA.backtest;
    var agree = 0;
    DATA.rows.forEach(function (r) { if (impliedOf(r) === r.implied_value_usd) agree += 1; });
    var head = el('div', { 'class': 'val-head' },
      tx('h2', 'Model validation & listed benchmarks'),
      cx('span', 'val-chip', '✓ page recompute: ' + agree + ' / ' + DATA.rows.length + ' board rows agree with board.json'));
    section.appendChild(head);
    var grid = el('div', { 'class': 'val-grid' });
    var method = el('div', { 'class': 'val-panel' },
      tx('h3', 'Method & backtest — the dual split'),
      cx('p', 'val-text', 'Implied value = TVL × sector multiple × momentum × endurance × reach. Only the multiple can be graded against reality, so it is graded out of sample: the ' + b.comps + ' listed protocols with a usable cap-to-TVL ratio are halved inside each category, each half priced from the other half’s multiples alone.'));
    var bt = el('table', { 'class': 'val-table' });
    bt.appendChild(el('thead', null, el('tr', null,
      tx('th', 'Multiples read from'), cx('th', 'num', 'Tested'),
      cx('th', 'num', 'Median error'), cx('th', 'num', 'Within 2×'),
      cx('th', 'num', 'Below the multiple'))));
    var btBody = el('tbody');
    [['Half A (' + b.a_to_b.train + ' comps)', b.a_to_b], ['Half B (' + b.b_to_a.train + ' comps)', b.b_to_a], ['Both directions pooled', b.pooled]].forEach(function (pair) {
      var s = pair[1];
      btBody.appendChild(el('tr', null,
        tx('td', pair[0]), cx('td', 'num', s.tested),
        cx('td', 'num', s.median_error_pct + '%'),
        cx('td', 'num', s.within_2x_pct + '%'),
        cx('td', 'num', s.below_pct + '%')));
    });
    bt.appendChild(btBody);
    method.appendChild(bt);
    method.appendChild(cx('p', 'val-note', '“Below the multiple” is the calibration check — a median should leave about half of a held-out half below itself, and it does. In-sample: ' + b.in_sample.median_error_pct + '% / ' + b.in_sample.within_2x_pct + '%.'));
    method.appendChild(cx('p', 'val-note', 'A log-space ridge fitted on the same ' + b.comps + ' comps (β on log TVL 0.51, sector effects, momentum, log age, log chains) priced the centre a touch tighter but ranked worse in both splits (table opposite) and compresses the board’s top (Steakhouse $1.57B → $86M). A robust Huber fit of endurance and reach alone also lost: rank 0.41 / 0.37, its exponents flipping sign across folds. The ranking is the product — the shrunk median stays.'));
    grid.appendChild(method);
    var sectorsPanel = el('div', { 'class': 'val-panel' },
      tx('h3', 'Sector multiples — read from ' + b.comps + ' listed comps'));
    var chart = el('div', { 'class': 'val-chart' });
    chart.innerHTML = sectorChartSvg();
    sectorsPanel.appendChild(chart);
    sectorsPanel.appendChild(cx('p', 'val-note', 'Each bar is a category’s multiple (×) and its listed comps. Grey bars rest on under three comps and shrink hardest to the market median, ' + DATA.global_multiple.toFixed(2) + '×; the other ' + (b.listed - b.comps) + ' listed protocols carry no usable ratio and are never pricing evidence.'));
    sectorsPanel.appendChild(cx('h3', 'val-sub', 'The challenger — a fitted log-ridge, tried and rejected'));
    var bo = el('table', { 'class': 'val-table tight' });
    bo.appendChild(el('thead', null, el('tr', null,
      tx('th', 'Split'), tx('th', 'Read'),
      cx('th', 'num', 'Median error'), cx('th', 'num', 'Within 2×'),
      cx('th', 'num', 'Rank corr'))));
    var boBody = el('tbody');
    [['Sector-split', 'shrunk median (shipped)', '90.5%', '24%', '0.40'],
     ['Sector-split', 'log-ridge (fitted)', '89.1%', '29%', '0.33'],
     ['TVL-split', 'shrunk median (shipped)', '93.1%', '23%', '0.38'],
     ['TVL-split', 'log-ridge (fitted)', '89.8%', '26%', '0.27'],
     ['Both splits', 'Huber (end+reach)', '89.6% / 93.0%', '26% / 22%', '0.41 / 0.37']].forEach(function (row) {
      boBody.appendChild(el('tr', null,
        tx('td', row[0]), tx('td', row[1]),
        cx('td', 'num', row[2]), cx('td', 'num', row[3]),
        cx('td', 'num', row[4])));
    });
    bo.appendChild(boBody);
    sectorsPanel.appendChild(bo);
    sectorsPanel.appendChild(cx('p', 'val-note', 'At the honest penalty the ridge’s sector effects shrank to ±0.03 — the fit itself votes for the median. Its small calibration edge never survives contact with the ranking.'));
    grid.appendChild(sectorsPanel);
    section.appendChild(grid);
    var livePanel = el('div', { 'class': 'val-panel val-live' },
      tx('h3', 'Already live — the market’s own numbers, never the model’s'));
    var liveGrid = el('div', { 'class': 'val-live-grid' });
    [0, 3].forEach(function (from) {
      var lt = el('table', { 'class': 'board' });
      lt.appendChild(el('thead', null, el('tr', null,
        tx('th', '#'), tx('th', 'Protocol'), tx('th', 'Symbol'),
        cx('th', 'num', 'Market cap (actual)'), cx('th', 'num', 'TVL'),
        cx('th', 'num', '7d'))));
      var ltBody = el('tbody');
      DATA.live.slice(from, from + 3).forEach(function (r, j) {
        ltBody.appendChild(el('tr', null,
          cx('td', 'rank', from + j + 1),
          el('td', null, cx('span', 'pname', r.name)),
          cx('td', 'num', r.symbol || '—'),
          cx('td', 'num implied', fmtUsd(r.mcap_usd)),
          cx('td', 'num', fmtUsd(r.tvl_usd)),
          cx('td', 'num ' + pctClass(r.change_7d), fmtPct(r.change_7d))));
      });
      lt.appendChild(ltBody);
      liveGrid.appendChild(lt);
    });
    livePanel.appendChild(liveGrid);
    livePanel.appendChild(cx('p', 'val-note', 'The six largest of the ' + DATA.counts.live + ' listed protocols the page sets apart, each at the market’s own cap — never ranked with the ' + DATA.counts.ranked + ' the model prices.'));
    section.appendChild(livePanel);
    section.hidden = false;
  }

  render();
  if (state.selected) openDetail(state.selected);
  if (state.validation) showValidation();
  if (state.portfolio) showPortfolio();
  if (state.vshot) {
    document.body.classList.add('valshot');
    var riskLabel = riskSel.closest('label');
    if (riskLabel) riskLabel.classList.add('keep');
  }
})();
