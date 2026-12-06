// Futura Climb: one account, built from the ground up by solving trading puzzles on real MNQ history.
// Every trade is graded on four skills (entry, stop and risk, exit, patience). Hit the tier's goal with a
// B average to move up; blow the account and you drop a tier. Quick puzzles plus boss levels (4 calls, one morning).
(() => {
'use strict';
const $ = id => document.getElementById(id);
const E = () => window.ORB_LOCAL, LC = window.LightweightCharts;
if (!LC) return;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const usd = x => (x < 0 ? '−$' : '$') + Math.abs(Math.round(x)).toLocaleString('en-US');
const susd = x => (x > 0 ? '+$' : x < 0 ? '−$' : '$') + Math.abs(Math.round(x)).toLocaleString('en-US');
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const TICK = .25, PV = 2, FEE = () => +(window.ReplayAPI?.S.meta?.settings?.fee_per_side ?? 1.24);
const rt = p => Math.round(p / TICK) * TICK;
const buzz = (n = 10) => { try { navigator.vibrate && navigator.vibrate(n); } catch {} };

// ---------------------------------------------------------------- tiers
const TIERS = [
  {name: 'Starter 5K', start: 5000, mll: 500, maxQ: 1, goal: 750, dll: 250},
  {name: 'Eval 25K', start: 25000, mll: 1000, maxQ: 5, goal: 1700, dll: 600},
  {name: 'Funded 25K', start: 25000, mll: 1000, maxQ: 5, goal: 2000, dll: 600},
  {name: '50K', start: 50000, mll: 2000, maxQ: 10, goal: 3000, dll: 1200},
  {name: '100K', start: 100000, mll: 3000, maxQ: 15, goal: 6000, dll: 1800},
  {name: '150K', start: 150000, mll: 4500, maxQ: 20, goal: 9000, dll: 2700},
];
const GRADE = s => s >= 90 ? 'S' : s >= 80 ? 'A' : s >= 70 ? 'B' : s >= 55 ? 'C' : s >= 40 ? 'D' : 'F';
const SKILLS = [['entry', 'Entry'], ['risk', 'Stop & risk'], ['exit', 'Exit'], ['patience', 'Patience']];
const fresh = t => ({tier: t, bal: TIERS[t].start, peak: TIERS[t].start, hist: [], streak: 0, best: 0, drops: 0, ups: 0, n: 0, at: Date.now()});
const load = () => window.FUTURA_STORE?.get('climb', null) || fresh(0);
const save = st => { st.at = Date.now(); window.FUTURA_STORE?.set('climb', st); };
const floorOf = st => { const T = TIERS[st.tier]; return Math.min(T.start, st.peak - T.mll); };
const recent = (st, n = 10) => st.hist.filter(h => h.score != null).slice(-n);
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;

// ---------------------------------------------------------------- data: a random real moment from any session
let MONTHS = null;
async function months() {
  if (MONTHS) return MONTHS;
  const idx = await E()._loadIndex();
  const keys = [...new Set(idx.map(d => Math.floor(d.key / 100)))].sort();
  MONTHS = keys; return keys;
}
const etHour = ts => { const o = E()._etOffset(ts); const d = new Date((ts + o) * 1000); return d.getUTCHours() + d.getUTCMinutes() / 60; };
const session = h => h >= 18 || h < 2 ? 'Asia' : h < 8 ? 'London' : h < 17 ? 'New York' : 'Evening';
const PRE = 150, POST = 120;
function atr(P, i, n = 30) { let s = 0; for (let k = i - n + 1; k <= i; k++) s += P.H[k] - P.L[k]; return s / n; }
// what the next bars really offered: a clean 2R move with a sensible stop?
function opportunity(P, i, u) {
  const e = P.C[i], res = {};
  for (const d of [1, -1]) {
    let ok = null;
    for (let k = i + 1; k <= i + 90 && k < P.T.length; k++) {
      const adv = d > 0 ? e - P.L[k] : P.H[k] - e, fav = d > 0 ? P.H[k] - e : e - P.L[k];
      if (adv >= u) { ok = false; break; }
      if (fav >= 2 * u) { ok = true; break; }
    }
    res[d] = !!ok;
  }
  return res[1] && !res[-1] ? 1 : res[-1] && !res[1] ? -1 : res[1] && res[-1] ? 2 : 0;
}
async function pickMoment(want, opts = {}) {
  const ms = await months();
  for (let tries = 0; tries < 60; tries++) {
    const key = opts.month || ms[Math.floor(Math.random() * ms.length)];
    const P = await E()._loadMonth(key);
    const i = opts.i ?? (PRE + Math.floor(Math.random() * (P.T.length - PRE - POST - 1)));
    if (i < PRE || i + POST >= P.T.length) { if (opts.i != null) return null; continue; }
    if (P.T[i + POST] - P.T[i - PRE] > (PRE + POST) * 60 + 1800) { if (opts.i != null) return null; continue; }   // no session gaps inside
    const a = atr(P, i); if (a < 1) { if (opts.i != null) return null; continue; }
    const u = Math.max(4 * TICK, a * 4), opp = opportunity(P, i, u);
    if (opts.i == null && want != null && ((want === 'trade' && !(opp === 1 || opp === -1)) || (want === 'pass' && opp !== 0))) continue;
    return {key, P, i, a, u, opp, ts: P.T[i], sess: session(etHour(P.T[i]))};
  }
  return null;
}

// ---------------------------------------------------------------- grading
function grade(pz, tr, st) {
  const {P, i, u, opp} = pz, notes = {};
  if (!tr) {   // passed
    const good = opp === 0;
    const pat = good ? 100 : opp === 2 ? 70 : 35;
    notes.patience = good ? 'Good pass: nothing clean was there.' : `A clean ${opp > 0 ? 'long' : 'short'} was there (2R before 1R of heat).`;
    return {score: pat, cats: {patience: pat}, notes, pass: true};
  }
  const d = tr.d, e = tr.entry, R = Math.abs(e - tr.stop), T = TIERS[st.tier];
  // entry: how close to the best fill in the next 10 bars, and how much heat you sat through
  let best = e; for (let k = i + 1; k <= i + 10; k++) best = d > 0 ? Math.min(best, P.L[k]) : Math.max(best, P.H[k]);
  const late = d * (e - best), timing = clamp(1 - late / (1.5 * u)), heat = clamp(1 - tr.mae / Math.max(R, TICK));
  const entry = Math.round(100 * (.6 * timing + .4 * heat));
  notes.entry = timing > .8 ? 'Sharp entry, little better was on offer.' : `Price gave a ${late.toFixed(1)} pt better fill within 10 minutes. Wait for the pullback.`;
  // stop and risk: outside the noise, behind structure, sized for the account
  const q = R / u; let lo = Infinity, hi = -Infinity; for (let k = i - 20; k <= i; k++) { lo = Math.min(lo, P.L[k]); hi = Math.max(hi, P.H[k]); }
  const behind = d > 0 ? tr.stop < lo : tr.stop > hi;
  const place = q < .35 ? 0 : q < .6 ? .6 : q <= 1.8 ? 1 : q <= 3 ? .6 : .3;
  const riskUsd = tr.qty * R * PV, room = st.bal - floorOf(st), pct = riskUsd / st.bal;
  const size = riskUsd > room * .5 || riskUsd > T.dll ? 0 : pct <= .01 ? 1 : pct <= .02 ? .6 : .3;
  const risk = Math.round(100 * (.4 * place + .2 * (behind ? 1 : 0) + .4 * size));
  notes.risk = q < .35 ? 'Stop sat inside normal noise. Give it room past the last swing.' : !behind ? 'Put the stop beyond the last swing, not in the middle of it.'
    : size < 1 ? `You risked ${usd(riskUsd)}, ${(pct * 100).toFixed(1)}% of the account. Keep it near 1%.` : 'Clean stop behind structure, sized right.';
  // exit: how much of the move you kept, and whether losers stayed small
  let exit;
  if (tr.pts > 0) { const kept = clamp(tr.pts / Math.max(tr.mfe, TICK)); exit = Math.round(100 * (.75 * kept + .25 * clamp((Math.abs(tr.target - e) / R) / 2))); notes.exit = kept > .7 ? 'You kept most of the move.' : `You kept ${Math.round(kept * 100)}% of what it gave you. Let winners breathe.`; }
  else { const lossR = -tr.pts / R; exit = Math.round(100 * (tr.how === 'stop' ? .8 : tr.how === 'close' && lossR < .7 ? 1 : tr.how === 'time' ? .5 : .6) * clamp(1.2 - lossR * .2)); notes.exit = tr.how === 'stop' ? 'Stop honored. Small loss, no drama.' : tr.how === 'close' ? 'Cut it early when it turned. Nice.' : 'It went nowhere and you held to the bell.'; }
  // patience: was there really a trade, and in your direction?
  const patience = opp === d || opp === 2 ? 100 : opp === 0 ? (tr.pts > 0 ? 55 : 30) : 15;
  notes.patience = patience === 100 ? 'Real setup, right side.' : opp === 0 ? (tr.pts > 0 ? 'It paid, but it was a coin flip: no clean 2R move with a sane stop.' : 'Nothing clean was there. Passing was the play.') : `Wrong side: the clean move was ${opp > 0 ? 'up' : 'down'}.`;
  const cats = {entry, risk, exit, patience};
  const score = Math.round(.25 * entry + .25 * risk + .25 * exit + .25 * patience);
  return {score, cats, notes};
}

// ---------------------------------------------------------------- screen
const v = document.createElement('section'); v.id = 'climb'; v.hidden = true;
v.innerHTML = `
  <header class="cl-top"><button class="pbtn" id="clBack" aria-label="Back"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M15 5l-7 7 7 7"/></svg></button>
    <h2 id="clTitle">Climb</h2><span id="clTier"></span></header>
  <div class="cl-body" id="clHome"></div>
  <div class="cl-play" id="clPlay" hidden>
    <div class="cl-ctx" id="clCtx"></div>
    <div class="cl-chart" id="clChart"><div class="cl-hint" id="clHint"></div></div>
    <div class="cl-pnl" id="clPnl"></div>
    <div class="cl-ctrl" id="clCtrl"></div>
  </div>
  <div class="cl-body" id="clReview" hidden></div>`;
document.body.append(v);
$('clBack').onclick = () => { stopPlay(); if (!$('clPlay').hidden || !$('clReview').hidden) showHome(); else { v.hidden = true; document.body.classList.remove('climb-open'); } };
const open = () => { v.hidden = false; document.body.classList.add('climb-open'); showHome(); };
window.FuturaClimb = {open};

function showHome() {
  stopPlay();
  $('clPlay').hidden = true; $('clReview').hidden = true; $('clHome').hidden = false;
  const st = load(), T = TIERS[st.tier], fl = floorOf(st), r10 = recent(st), a10 = Math.round(avg(r10.map(h => h.score)));
  const prog = clamp((st.bal - T.start) / T.goal), room = st.bal - fl;
  const sk = SKILLS.map(([k, l]) => { const xs = st.hist.slice(-20).map(h => h.cats?.[k]).filter(x => x != null); return [k, l, xs.length ? Math.round(avg(xs)) : null]; });
  const weak = sk.filter(s => s[2] != null).sort((a, b) => a[2] - b[2])[0];
  $('clTier').textContent = T.name;
  $('clHome').innerHTML = `
    <div class="cl-ladder">${TIERS.map((t, k) => `<i class="${k < st.tier ? 'done' : k === st.tier ? 'now' : ''}" title="${t.name}"></i>`).join('')}</div>
    <div class="cl-acct"><small>${esc(T.name)} · ${st.tier + 1} of ${TIERS.length}</small><b>${usd(st.bal)}</b>
      <span class="${st.bal >= T.start ? 'g' : 'r'}">${susd(st.bal - T.start)} of ${usd(T.goal)} goal</span></div>
    <div class="cl-bar"><i style="width:${(prog * 100).toFixed(1)}%"></i></div>
    <div class="cl-stats">
      <div><small>Grade (last 10)</small><b class="gr gr-${GRADE(a10)}">${r10.length ? GRADE(a10) + ' · ' + a10 : '—'}</b></div>
      <div><small>Room to floor</small><b class="${room < T.mll * .3 ? 'r' : ''}">${usd(room)}</b></div>
      <div><small>Streak B+</small><b>${st.streak}</b></div>
    </div>
    <div class="cl-gate">${st.bal >= T.start + T.goal && a10 < 70 ? `Goal hit. Get your last 10 to a B average (${a10}) to move up.` : `Move up: hit ${usd(T.start + T.goal)} with a B average over your last 10. Max size ${T.maxQ} MNQ.`}</div>
    <button class="cl-go" id="clNext">Next puzzle</button>
    <div class="cl-two"><button class="cl-boss" id="clBoss"><b>Boss level</b><small>4 calls, one morning, daily loss limit live</small></button>
      ${weak ? `<button class="cl-train" id="clTrain"><b>Train ${weak[1].toLowerCase()}</b><small>your weakest · ${weak[2]}</small></button>` : ''}</div>
    <div class="cl-skills">${sk.map(([k, l, x]) => `<div><span>${l}</span><i><em style="width:${x ?? 0}%"></em></i><b>${x ?? '—'}</b></div>`).join('')}</div>
    <div class="cl-hist">${st.hist.slice(-12).reverse().map(h => `<div class="${h.kind}"><b class="gr gr-${h.grade}">${h.grade}</b><span>${esc(h.label)}</span><em class="${h.pnl > 0 ? 'g' : h.pnl < 0 ? 'r' : ''}">${h.pnl ? susd(h.pnl) : 'pass'}</em></div>`).join('') || '<p class="cl-empty">Your graded puzzles show up here.</p>'}</div>`;
  $('clNext').onclick = () => start({});
  $('clBoss').onclick = () => start({boss: true});
  $('clTrain')?.addEventListener('click', () => start({train: weak[0]}));
}

// ---------------------------------------------------------------- one puzzle
let chart = null, series = null, lines = [], play = null, PZ = null, run = null;
function makeChart() {
  if (chart) { chart.remove(); chart = null; }
  chart = LC.createChart($('clChart'), {autoSize: true, layout: {background: {color: 'transparent'}, textColor: '#6B7076', fontFamily: 'Inter, -apple-system, sans-serif', attributionLogo: true},
    grid: {vertLines: {color: 'rgba(21,23,26,.04)'}, horzLines: {color: 'rgba(21,23,26,.05)'}}, rightPriceScale: {borderVisible: false, minimumWidth: 52},
    timeScale: {borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 12, barSpacing: 8, minBarSpacing: 2},
    crosshair: {mode: 0, vertLine: {visible: false, labelVisible: false}, horzLine: {labelBackgroundColor: '#15171A'}}, handleScroll: {vertTouchDrag: false}, kineticScroll: {touch: true},
    localization: {priceFormatter: p => p.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}});
  series = chart.addSeries ? chart.addSeries(LC.CandlestickSeries, {upColor: '#1F8A5B', downColor: '#C8463D', wickUpColor: '#1F8A5B', wickDownColor: '#C8463D', borderVisible: false})
    : chart.addCandlestickSeries({upColor: '#1F8A5B', downColor: '#C8463D', wickUpColor: '#1F8A5B', wickDownColor: '#C8463D', borderVisible: false});
  chart.subscribeClick(p => onTap(p));
}
const bar = (P, k) => ({time: P.T[k] + E()._etOffset(P.T[k]), open: P.O[k], high: P.H[k], low: P.L[k], close: P.C[k]});
function line(price, color, title, style = 0) { const l = series.createPriceLine({price, color, lineWidth: 2, lineStyle: style, axisLabelVisible: true, title}); lines.push(l); return l; }
function clearLines() { lines.forEach(l => series.removePriceLine(l)); lines = []; }

async function start(o) {
  stopPlay();
  const st = load(), T = TIERS[st.tier];
  $('clHome').hidden = true; $('clReview').hidden = true; $('clPlay').hidden = false;
  $('clCtx').innerHTML = '<span>Finding a moment…</span>'; $('clCtrl').innerHTML = ''; $('clPnl').textContent = '';
  // patience puzzles show up about a third of the time (more when training patience)
  const want = o.train === 'patience' ? (Math.random() < .55 ? 'pass' : 'trade') : o.boss ? null : (Math.random() < .33 ? 'pass' : 'trade');
  let pz;
  if (o.boss) {
    // boss: a New York morning, four calls 25 minutes apart, the tier's daily loss limit is live
    const ms = await months();
    for (let t = 0; t < 30 && !pz; t++) {
      const key = ms[Math.floor(Math.random() * ms.length)], P = await E()._loadMonth(key);
      const opens = []; for (let k = PRE; k < P.T.length - 200; k++) { const h = etHour(P.T[k]); if (h >= 9.5 && h < 9.52) opens.push(k); }
      if (!opens.length) continue;
      const k0 = opens[Math.floor(Math.random() * opens.length)] + 5;
      pz = await pickMoment(null, {month: key, i: k0});
    }
    run = {boss: true, step: 1, of: 4, dayPnl: 0, scores: [], dll: T.dll};
  } else { pz = await pickMoment(want); run = null; }
  if (!pz) { $('clCtx').innerHTML = '<span>Couldn\'t load price data. Check your signal or save months for offline in Settings.</span>'; return; }
  begin(pz);
}
function begin(pz) {
  PZ = {...pz, phase: 'call', d: 0, stop: null, target: null, qty: 1};
  const st = load(), T = TIERS[st.tier];
  PZ.qty = Math.min(T.maxQ, Math.max(1, Math.floor((st.bal * .01) / Math.max(1, pz.u * PV))) || 1);
  makeChart(); clearLines();
  const {P, i} = pz, data = []; for (let k = i - PRE + 1; k <= i; k++) data.push(bar(P, k));
  series.setData(data); chart.timeScale().setVisibleLogicalRange({from: data.length - 75, to: data.length + 10});   // the last hour or so, candles big enough to read
  const when = new Date((pz.ts + E()._etOffset(pz.ts)) * 1000);
  const d = when.toLocaleDateString('en-US', {timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'}), t = when.toLocaleTimeString('en-US', {timeZone: 'UTC', hour: 'numeric', minute: '2-digit'});
  $('clCtx').innerHTML = `<span>${run?.boss ? `<b>Boss ${run.step}/${run.of}</b> · day ${susd(run.dayPnl)} · ` : ''}${esc(pz.sess)} · ${t} ET</span><em>${d}</em>`;
  $('clPnl').textContent = '';
  ctrlCall();
}
function ctrlCall() {
  $('clHint').textContent = 'Read it. Long, short, or nothing here?';
  $('clCtrl').innerHTML = `<div class="cl-3"><button class="sell" data-c="-1">Short</button><button class="pass" data-c="0">Pass</button><button class="buy" data-c="1">Long</button></div>`;
  $('clCtrl').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; buzz(); const c = +b.dataset.c; if (!c) return finish(null); PZ.d = c; PZ.phase = 'stop'; ctrlPlan(); };
}
function presets() {
  const {P, i, u} = PZ, d = PZ.d, e = P.C[i];
  let lo = Infinity, hi = -Infinity; for (let k = i - 20; k <= i; k++) { lo = Math.min(lo, P.L[k]); hi = Math.max(hi, P.H[k]); }
  return {swing: rt(d > 0 ? lo - TICK * 2 : hi + TICK * 2), tight: rt(e - d * u * .5), normal: rt(e - d * u), wide: rt(e - d * u * 1.6)};
}
function ctrlPlan() {
  const st = load(), T = TIERS[st.tier], e = PZ.P.C[PZ.i], d = PZ.d;
  if (PZ.phase === 'stop' && PZ.stop == null) $('clHint').textContent = 'Tap the chart to set your stop' + (d > 0 ? ' (below price)' : ' (above price)');
  else if (PZ.phase === 'target' && PZ.target == null) $('clHint').textContent = 'Now tap where you\'d take profit';
  else $('clHint').textContent = 'Adjust or tap Go';
  clearLines(); line(e, '#15171A', d > 0 ? 'Long' : 'Short', 2);
  if (PZ.stop != null) line(PZ.stop, '#C8463D', 'Stop');
  if (PZ.target != null) line(PZ.target, '#1F8A5B', 'Target');
  const R = PZ.stop != null ? Math.abs(e - PZ.stop) : null, rr = R && PZ.target != null ? Math.abs(PZ.target - e) / R : null;
  const risk = R ? R * PV * PZ.qty + FEE() * 2 * PZ.qty : null;
  const p = presets();
  $('clCtrl').innerHTML = `
    <div class="cl-chips">${PZ.phase === 'stop' || PZ.target == null && PZ.stop == null ? [['swing', 'Past swing'], ['tight', 'Tight'], ['normal', 'Normal'], ['wide', 'Wide']].map(([k, l]) => `<button data-s="${k}">${l}</button>`).join('')
      : [1, 1.5, 2, 3].map(r => `<button data-r="${r}">${r}R</button>`).join('')}</div>
    <div class="cl-plan"><div><small>Risk</small><b>${risk ? usd(risk) : '—'}</b></div><div><small>Reward</small><b>${rr ? rr.toFixed(1) + 'R' : '—'}</b></div>
      <div class="cl-q"><button data-q="-1">−</button><span><b>${PZ.qty}</b><small>MNQ · max ${T.maxQ}</small></span><button data-q="1">+</button></div></div>
    ${PZ.stop != null ? `<div class="cl-nudge"><span>Stop</span><button data-n="stop" data-v="-1">−</button><button data-n="stop" data-v="1">+</button>${PZ.target != null ? `<span>Target</span><button data-n="target" data-v="-1">−</button><button data-n="target" data-v="1">+</button>` : ''}</div>` : ''}
    <div class="cl-2"><button class="ghost" id="clRedo">Back</button><button class="go" id="clGo" ${PZ.stop != null && PZ.target != null ? '' : 'disabled'}>Go</button></div>`;
  $('clCtrl').onclick = e2 => {
    const b = e2.target.closest('button'); if (!b) return; buzz();
    if (b.dataset.s) { PZ.stop = p[b.dataset.s]; PZ.phase = 'target'; }
    else if (b.dataset.r) { PZ.target = rt(e + d * Math.abs(e - PZ.stop) * +b.dataset.r); PZ.phase = 'ready'; }
    else if (b.dataset.q) { PZ.qty = Math.max(1, Math.min(T.maxQ, PZ.qty + +b.dataset.q)); }
    else if (b.dataset.n) {   // nudge by 1 point; never past the entry
      const k = b.dataset.n, nv = rt(PZ[k] + +b.dataset.v);
      if (k === 'stop' ? d * (e - nv) > 0 : d * (nv - e) > 0) PZ[k] = nv;
    }
    else if (b.id === 'clRedo') { if (PZ.target != null) { PZ.target = null; PZ.phase = 'target'; } else if (PZ.stop != null) { PZ.stop = null; PZ.phase = 'stop'; } else { PZ.phase = 'call'; clearLines(); return ctrlCall(); } }
    else if (b.id === 'clGo') return go();
    ctrlPlan();
  };
}
function onTap(p) {
  if (!PZ || !p.point || !['stop', 'target', 'ready'].includes(PZ.phase)) return;
  const price = rt(series.coordinateToPrice(p.point.y)), e = PZ.P.C[PZ.i], d = PZ.d;
  if (PZ.phase === 'stop' || (PZ.phase !== 'stop' && d * (price - e) < 0)) {
    if (d * (price - e) >= 0) { $('clHint').textContent = d > 0 ? 'Stop goes below price for a long' : 'Stop goes above price for a short'; return; }
    PZ.stop = price; PZ.phase = PZ.target == null ? 'target' : 'ready';
  } else { if (d * (price - e) <= 0) return; PZ.target = price; PZ.phase = 'ready'; }
  buzz(); ctrlPlan();
}
function stopPlay() { if (play) { clearInterval(play.t); play = null; } }
function go() {
  const {P, i} = PZ, e = P.C[i], d = PZ.d;
  PZ.phase = 'play'; $('clHint').textContent = '';
  const tr = {d, entry: e, stop: PZ.stop, target: PZ.target, qty: PZ.qty, mae: 0, mfe: 0, pts: 0, how: 'time'};
  let k = i;
  $('clCtrl').innerHTML = `<div class="cl-2"><button class="ghost" id="clFast">2×</button><button class="close" id="clClose">Close now</button></div>`;
  let speed = 1;
  $('clFast').onclick = () => { speed = speed === 1 ? 3 : 1; $('clFast').textContent = speed === 1 ? '2×' : '1×'; buzz(); };
  $('clClose').onclick = () => { buzz(20); end('close', P.C[k]); };
  const end = (how, px) => { stopPlay(); tr.how = how; tr.exit = px; tr.pts = d * (px - e); tr.bars = k - i; finish(tr); };
  play = {t: setInterval(() => {
    for (let s = 0; s < speed; s++) {
      k++; if (k >= P.T.length || k > i + 90) return end('time', P.C[k - 1]);
      series.update(bar(P, k));
      const adv = d > 0 ? e - P.L[k] : P.H[k] - e, fav = d > 0 ? P.H[k] - e : e - P.L[k];
      // stop is checked first inside a bar: the worst case, like a real fill
      if (d > 0 ? P.L[k] <= tr.stop : P.H[k] >= tr.stop) { tr.mae = Math.max(tr.mae, Math.abs(e - tr.stop)); return end('stop', tr.stop); }
      tr.mae = Math.max(tr.mae, adv); tr.mfe = Math.max(tr.mfe, fav);
      if (d > 0 ? P.H[k] >= tr.target : P.L[k] <= tr.target) return end('target', tr.target);
      const live = d * (P.C[k] - e) * PV * tr.qty;
      $('clPnl').innerHTML = `<b class="${live >= 0 ? 'g' : 'r'}">${susd(live)}</b><small>${k - i} min in</small>`;
    }
  }, 110)};
}
function finish(tr) {
  const st = load(), T = TIERS[st.tier];
  const g = grade(PZ, tr, st);
  let pnl = 0;
  if (tr) { pnl = tr.pts * PV * tr.qty - FEE() * 2 * tr.qty; st.bal = Math.round((st.bal + pnl) * 100) / 100; st.peak = Math.max(st.peak, st.bal); }
  const label = tr ? `${tr.d > 0 ? 'Long' : 'Short'} ${tr.qty} · ${PZ.sess}` : `Pass · ${PZ.sess}`;
  st.n++; st.hist.push({ts: Date.now(), kind: run?.boss ? 'boss' : 'quick', score: g.score, grade: GRADE(g.score), cats: g.cats, pnl: Math.round(pnl * 100) / 100, label});
  if (st.hist.length > 300) st.hist = st.hist.slice(-300);
  st.streak = g.score >= 70 ? st.streak + 1 : 0; st.best = Math.max(st.best, st.streak);
  let event = '';
  if (run?.boss) { run.dayPnl += pnl; run.scores.push(g.score); }
  // blown? drop a tier. goal with a B average? move up.
  const r10 = recent(st), a10 = avg(r10.map(h => h.score));
  if (st.bal <= floorOf(st)) { const t = Math.max(0, st.tier - 1); event = st.tier > 0 ? `Account blown. Back to ${TIERS[t].name}.` : 'Account blown. Starter 5K resets.'; Object.assign(st, {...fresh(t), hist: st.hist, streak: 0, best: st.best, drops: (st.drops || 0) + 1, ups: st.ups || 0, n: st.n}); }
  else if (st.bal >= T.start + T.goal && r10.length >= 10 && a10 >= 70 && st.tier < TIERS.length - 1) { event = `Promoted to ${TIERS[st.tier + 1].name}.`; Object.assign(st, {...fresh(st.tier + 1), hist: st.hist, streak: st.streak, best: st.best, drops: st.drops || 0, ups: (st.ups || 0) + 1, n: st.n}); }
  save(st);
  // show the full move, your trade and the ideal one
  revealAndReview(tr, g, pnl, event);
}
function revealAndReview(tr, g, pnl, event) {
  const {P, i, u, opp} = PZ, last = Math.min(P.T.length - 1, i + 90);
  const data = []; for (let k = i - PRE + 1; k <= last; k++) data.push(bar(P, k));
  series.setData(data);
  clearLines();
  if (tr) { line(tr.entry, '#15171A', 'You', 2); if (tr.exit != null) line(tr.exit, tr.pts >= 0 ? '#1F8A5B' : '#C8463D', 'Out'); }
  if (opp === 1 || opp === -1) { const e = P.C[i]; line(rt(e - opp * u), 'rgba(200,70,61,.5)', 'Ideal stop', 1); line(rt(e + opp * 2 * u), 'rgba(31,138,91,.55)', 'Ideal 2R', 1); }
  const boss = run?.boss, more = boss && run.step < run.of && !(run.dayPnl <= -run.dll) && !event;
  const g2 = GRADE(g.score);
  const weakest = Object.entries(g.cats).sort((a, b) => a[1] - b[1])[0];
  $('clHint').textContent = '';
  $('clPnl').innerHTML = tr ? `<b class="${pnl >= 0 ? 'g' : 'r'}">${susd(pnl)}</b><small>${tr.how === 'stop' ? 'stopped' : tr.how === 'target' ? 'target hit' : tr.how === 'close' ? 'you closed' : 'out at time'} · fees in</small>` : '<b>Pass</b>';
  const ctrl = $('clCtrl');
  ctrl.innerHTML = `<div class="cl-card">
      <div class="cl-score"><b class="gr gr-${g2}">${g2}</b><span>${g.score}<small>/100</small></span>${event ? `<em class="${/Promoted/.test(event) ? 'g' : 'r'}">${esc(event)}</em>` : ''}</div>
      ${SKILLS.filter(([k]) => g.cats[k] != null).map(([k, l]) => `<div class="cl-cat"><span>${l}</span><i><em style="width:${g.cats[k]}%" class="${g.cats[k] >= 70 ? 'g' : g.cats[k] >= 45 ? 'o' : 'r'}"></em></i><b>${g.cats[k]}</b><p>${esc(g.notes[k] || '')}</p></div>`).join('')}
      ${weakest && !g.pass ? `<div class="cl-lesson"><small>Lesson</small>${esc(g.notes[weakest[0]])}</div>` : ''}
    </div>
    <div class="cl-2"><button class="ghost" id="clHome2">Climb</button><button class="go" id="clMore">${more ? `Next call (${run.step + 1}/${run.of})` : boss ? 'Finish boss' : 'Next puzzle'}</button></div>`;
  $('clHome2').onclick = () => { buzz(); run = null; showHome(); };
  $('clMore').onclick = async () => {
    buzz();
    if (more) {   // the morning goes on: 25 minutes later, same day
      run.step++; const nx = await pickMoment(null, {month: PZ.key, i: Math.min(PZ.P.T.length - POST - 1, PZ.i + 25 + (tr?.bars || 0))});
      if (nx) return begin(nx);
    }
    if (boss) { const a = Math.round(avg(run.scores)); const st = load(); st.hist.push({ts: Date.now(), kind: 'bossdone', score: null, grade: GRADE(a), label: `Boss done · avg ${a} · day ${susd(run.dayPnl)}`, pnl: 0}); save(st); run = null; return showHome(); }
    start({});
  };
  if (run?.boss && run.dayPnl <= -run.dll) $('clPnl').innerHTML += '<small class="r"> · daily loss limit hit, boss over</small>';
}

// ---------------------------------------------------------------- way in: a Home card and the third tab
const card = document.createElement('button'); card.className = 'glass climbcard'; card.id = 'climbCard';
const anchor = $('orb'); if (anchor) anchor.before(card);
function drawCard() {
  const st = load(), T = TIERS[st.tier], r10 = recent(st), a10 = Math.round(avg(r10.map(h => h.score)));
  card.innerHTML = `<div><small class="cap">Climb · ${esc(T.name)}</small><b>${usd(st.bal)}</b><span>${r10.length ? 'Grade ' + GRADE(a10) + ' · ' : ''}${st.streak ? st.streak + ' in a row · ' : ''}${Math.round(clamp((st.bal - T.start) / T.goal) * 100)}% to next tier</span></div><i>Play</i>`;
}
card.onclick = () => { buzz(); open(); };
drawCard(); setInterval(drawCard, 15000); document.addEventListener('visibilitychange', () => { if (!document.hidden) drawCard(); });
const tabs = $('tabs');
if (tabs) {
  const b = document.createElement('button'); b.className = 'nv'; b.dataset.act = 'climb';
  b.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19h4v-5h4v-4h4V6h4"/></svg><span>Climb</span>';
  b.onclick = () => { buzz(); open(); };
  const lab = tabs.querySelector('[data-v=lab]'); if (lab) lab.replaceWith(b); else tabs.insertBefore(b, tabs.querySelector('[data-act=set]'));
}
})();
