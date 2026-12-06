{
'use strict';
const LC = window.LightweightCharts;
const $ = id => document.getElementById(id);
const TICK = 0.25, PV = 2;
const NF = {}, nf = d => NF[d] || (NF[d] = new Intl.NumberFormat('en-US', {minimumFractionDigits: d, maximumFractionDigits: d}));
const fmt = (x, d = 2) => x == null || isNaN(x) ? '—' : nf(d).format(x);   // one formatter per precision: the chart calls this a lot
const usd = x => x == null ? '—' : (x < 0 ? '−$' : '$') + fmt(Math.abs(x));
const susd = x => x == null ? '—' : (x > 0.004 ? '+$' : x < -0.004 ? '−$' : '$') + fmt(Math.abs(x));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const snap = p => Math.round(p / TICK) * TICK;
const pnlCls = x => x > 0.004 ? 'pos-p' : x < -0.004 ? 'neg' : '';
const store = {get: (k, d) => { try { const v = localStorage.getItem('orb.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('orb.' + k, JSON.stringify(v)); } catch {} }};

// every request goes through one queue so states always arrive in order
let chain = Promise.resolve();
function api(path, body) {
  const run = async () => {
    if (window.ORB_LOCAL) return window.ORB_LOCAL.handle(path, body);   // phone version: the engine runs in the page
    const r = await fetch(path, body === undefined ? {} : {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
    return r.json();
  };
  const p = chain.then(run, run);
  chain = p.catch(() => {});
  return p;
}

// ------------------------------------------------------------------ themes
const TH = {
  dark: {bg: '#131722', text: '#B2B5BE', grid: 'rgba(42,46,57,0.55)', border: '#2A2E39', cross: '#9598A1', crossLbl: '#363A45',
    up: '#089981', down: '#F23645', upB: '#089981', downB: '#F23645', wUp: '#089981', wDown: '#F23645', lgDown: '#F23645',
    vUp: 'rgba(8,153,129,0.42)', vDown: 'rgba(242,54,69,0.42)', ny: '#2962FF', lon: '#B2B5BE', asia: '#787B86',
    or: '#F0B90B', on: '#787B86', txt: '#D1D4DC', muted: '#787B86', buy: '#2962FF', sell: '#F23645', hl: '#2962FF', chip: '#131722'},
  light: {bg: '#FFFFFF', text: '#131722', grid: 'rgba(42,46,57,0.07)', border: '#E0E3EB', cross: '#9598A1', crossLbl: '#131722',
    up: '#089981', down: '#F23645', upB: '#089981', downB: '#F23645', wUp: '#089981', wDown: '#F23645', lgDown: '#F23645',
    vUp: 'rgba(8,153,129,0.35)', vDown: 'rgba(242,54,69,0.35)', ny: '#2962FF', lon: '#787B86', asia: '#B2B5BE',
    or: '#B8860B', on: '#787B86', txt: '#131722', muted: '#787B86', buy: '#2962FF', sell: '#F23645', hl: '#2962FF', chip: '#FFFFFF'},
  fog: {bg: '#F6F3EE', text: '#6B635B', grid: 'rgba(31,28,25,0)', border: '#E2DCD2', cross: '#8E877F', crossLbl: '#1F1C19',
    up: '#2F6B53', down: '#FBFAF7', upB: '#2F6B53', downB: '#1F1C19', wUp: '#2F6B53', wDown: '#1F1C19', lgDown: '#1F1C19',
    vUp: 'rgba(47,107,83,0.30)', vDown: 'rgba(31,28,25,0.18)', ny: '#1F1C19', lon: '#6B635B', asia: '#A39A90',
    or: '#A67C2E', on: '#4A443E', txt: '#1F1C19', muted: '#8E877F', buy: '#2962FF', sell: '#F23645', hl: '#2962FF', chip: '#F6F3EE'},
  paper: {bg: '#FBFAF8', text: '#80858B', grid: 'rgba(21,23,26,0.045)', border: 'rgba(21,23,26,0)', cross: '#9AA0A6', crossLbl: '#15171A',
    up: '#1F8A5B', down: '#C8463D', upB: '#1F8A5B', downB: '#C8463D', wUp: '#1F8A5B', wDown: '#C8463D', lgDown: '#C8463D',
    vUp: 'rgba(31,138,91,0.25)', vDown: 'rgba(200,70,61,0.22)', ny: 'rgba(21,23,26,0.55)', lon: '#80858B', asia: '#A9AEB3',
    or: '#B98A2E', on: '#9AA0A6', txt: '#15171A', muted: '#80858B', buy: '#2F5BEA', sell: '#C9473D', hl: '#2F5BEA', chip: '#FBFAF8'},
  mine: {bg: '#F6F3EE', text: '#6B635B', grid: 'rgba(31,28,25,0)', border: '#E2DCD2', cross: '#8E877F', crossLbl: '#1F1C19',
    up: '#2F6B53', down: '#FBFAF7', upB: '#2F6B53', downB: '#1F1C19', wUp: '#2F6B53', wDown: '#1F1C19', lgDown: '#1F1C19',
    vUp: 'rgba(47,107,83,0.30)', vDown: 'rgba(31,28,25,0.18)', ny: '#1F1C19', lon: '#6B635B', asia: '#A39A90',
    or: '#A67C2E', on: '#4A443E', txt: '#1F1C19', muted: '#8E877F', buy: '#2962FF', sell: '#F23645', hl: '#2962FF', chip: '#F6F3EE'},
};
let T = TH.dark;

// ------------------------------------------------------------------ state
const S = {
  st: null, meta: null, tf: store.get('tf', 5), b1: [], live: null, base: [], partial: null, liveBucket: null, disp: null,
  playing: false, speed: store.get('speed', 1), side: 1, otype: 'market', brk: store.get('brk', 'orb'),
  tpTicks: store.get('tpTicks', 80), slTicks: store.get('slTicks', 40), useTP: true, useSL: true,
  ind: Object.assign(Math.min(screen.width, screen.height) <= 540 ? {vol: false, ny: true, lon: false, asia: false, or: true, on: false, sig: true, panel: false}
    : {vol: false, ny: true, lon: true, asia: true, or: true, on: true, sig: true, panel: true}, store.get('ind', {})),
  hlines: [], drag: null, tool: 'cross', fillsN: -1, marksN: -1, amTab: 'pos', lastNew: null, crossBar: null,
};
const blind = () => !S.st?.date;
const SMALL = Math.min(screen.width, screen.height) <= 540 || matchMedia('(max-width: 760px)').matches;   // phone: lighter drawing
const shown = id => { const e = $(id); return !!(e && e.offsetParent); };

// ------------------------------------------------------------------ chart
const chart = LC.createChart($('chart'), {
  autoSize: true,
  layout: {background: {type: 'solid', color: T.bg}, textColor: T.text, fontSize: 12,
    fontFamily: window.FUTURA ? 'Inter,-apple-system,BlinkMacSystemFont,sans-serif' : '-apple-system,BlinkMacSystemFont,"Trebuchet MS",Roboto,Ubuntu,sans-serif', attributionLogo: true},
  grid: {vertLines: {color: T.grid}, horzLines: {color: T.grid}},
  rightPriceScale: {borderColor: T.border, borderVisible: !window.FUTURA, scaleMargins: {top: 0.14, bottom: 0.12}, minimumWidth: 72},
  timeScale: {borderColor: T.border, borderVisible: !window.FUTURA, timeVisible: true, secondsVisible: false, rightOffset: 14, barSpacing: 9, shiftVisibleRangeOnNewBar: true},
  crosshair: {mode: 0, vertLine: {color: T.cross, style: 3, width: 1, labelBackgroundColor: T.crossLbl},
    horzLine: {color: T.cross, style: 3, width: 1, labelBackgroundColor: T.crossLbl}},
  localization: {priceFormatter: p => fmt(p), timeFormatter: t => timeText(t, true)},
});
const WD = ['Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function h12(t) { const d = new Date(t * 1000); let h = d.getUTCHours(); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return `${String(h).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} ${ap}`; }
function hm(t, sec) { const d = new Date(t * 1000); const s = d.toISOString(); return sec ? s.slice(11, 19) : s.slice(11, 16); }
function timeText(t, long) {
  const d = new Date(t * 1000), wd = WD[Math.floor(t / 86400) % 7];
  if (blind()) return long ? `${wd} ${h12(t)}` : h12(t);
  return long ? `${wd} ${d.getUTCDate()} ${MON[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(2)}  ${h12(t)}` : h12(t);
}
chart.applyOptions({timeScale: {tickMarkFormatter: (t, type) => {
  if (type <= 2) { const d = new Date(t * 1000); return blind() ? WD[Math.floor(t / 86400) % 7] : `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; }
  return h12(t);
}}});
const candles = chart.addSeries(LC.CandlestickSeries, {priceFormat: {type: 'price', precision: 2, minMove: 0.25}, priceLineStyle: 1});
const vol = chart.addSeries(LC.HistogramSeries, {priceScaleId: 'vol', priceFormat: {type: 'volume'}, lastValueVisible: false, priceLineVisible: false});
chart.priceScale('vol').applyOptions({scaleMargins: {top: 0.86, bottom: 0}, visible: false});
const markers = LC.createSeriesMarkers(candles, []);
const lineOpts = (color, width, style = 0, last = false) => ({color, lineWidth: width, lineStyle: style, priceLineVisible: false, lastValueVisible: last,
  crosshairMarkerVisible: false, pointMarkersVisible: false});
const levelOpts = (color, width, style, title = '') => ({...lineOpts(color, width, style, !!title), title, autoscaleInfoProvider: () => null});
function makePool() {
  const m = new Map();
  return {
    get(key, opts) { let s = m.get(key); if (!s) { s = chart.addSeries(LC.LineSeries, opts); m.set(key, s); } else s.applyOptions(opts); s.__u = true; return s; },
    begin() { for (const s of m.values()) s.__u = false; },
    end() { for (const [k, s] of [...m]) if (!s.__u) { chart.removeSeries(s); m.delete(k); } },
    clear() { for (const s of m.values()) chart.removeSeries(s); m.clear(); },
  };
}
const vwPool = makePool(), lvPool = makePool();

function applyTheme(name) {
  if (SMALL) name = 'paper';   // phone: one clean, readable chart
  T = TH[name] || TH.dark;
  for (const c of [...document.body.classList]) if (c.startsWith('t-')) document.body.classList.remove(c);
  document.body.classList.add('t-' + (TH[name] ? name : 'dark'));
  chart.applyOptions({layout: {background: {type: 'solid', color: T.bg}, textColor: T.text}, grid: {vertLines: {color: T.grid}, horzLines: {color: T.grid}},
    rightPriceScale: {borderColor: T.border}, timeScale: {borderColor: T.border},
    crosshair: {vertLine: {color: T.cross, labelBackgroundColor: T.crossLbl}, horzLine: {color: T.cross, labelBackgroundColor: T.crossLbl}}});
  candles.applyOptions({upColor: T.up, downColor: T.down, borderUpColor: T.upB, borderDownColor: T.downB, wickUpColor: T.wUp, wickDownColor: T.wDown});
  store.set('theme', name);
  if (S.st) { vwPool.clear(); lvPool.clear(); rebuild(); drawLabels(); S.fillsN = -1; drawMarkers(); }
  for (const k of Object.keys(PL)) { candles.removePriceLine(PL[k].line); delete PL[k]; }
}

// ------------------------------------------------------------------ bars
const bucket = t => Math.floor(t / (S.tf * 60)) * S.tf * 60;
function aggregate(b1, tf) {
  const out = [], step = tf * 60;
  for (const b of b1) {
    const t = Math.floor(b[0] / step) * step, L = out[out.length - 1];
    if (!L || L.time !== t) out.push({time: t, open: b[1], high: b[2], low: b[3], close: b[4], v: b[5]});
    else { L.high = Math.max(L.high, b[2]); L.low = Math.min(L.low, b[3]); L.close = b[4]; L.v += b[5]; }
  }
  return out;
}
function displayLast() {
  const p = S.partial, l = S.live;
  if (!l) return p ? {...p} : null;
  if (!p) return {time: bucket(l[0]), open: l[1], high: l[2], low: l[3], close: l[4], v: l[5]};
  return {time: p.time, open: p.open, high: Math.max(p.high, l[2]), low: Math.min(p.low, l[3]), close: l[4], v: p.v + l[5]};
}
const cdl = b => ({time: b.time, open: b.open, high: b.high, low: b.low, close: b.close});
const volPt = b => ({time: b.time, value: b.v, color: b.close >= b.open ? T.vUp : T.vDown});
const mod = t => ((t % 86400) + 86400) % 86400 / 60;
const ZONES = [['ny', m => m >= 570 && m < 960, (m, day) => day], ['lon', m => m >= 120 && m < 570, (m, day) => day],
  ['asia', m => m >= 1200 || m < 120, (m, day) => m < 120 ? day - 1 : day]];
function vwStep(acc, b) {
  const m = mod(b.time), day = Math.floor(b.time / 86400), tp = (b.high + b.low + b.close) / 3;
  const res = {};
  for (const [k, inside, sidf] of ZONES) {
    if (!inside(m)) { acc[k] = null; continue; }
    const sid = sidf(m, day);
    if (!acc[k] || acc[k].sid !== sid) acc[k] = {sid, pv: 0, v: 0};
    acc[k].pv += tp * b.v; acc[k].v += b.v;
    res[k] = {sid, value: acc[k].v > 0 ? acc[k].pv / acc[k].v : tp};
  }
  return res;
}
function rebuild() {
  if (!S.st) return;
  S.tw = null; S.vwStale = false; S.rebuiltAt = performance.now();
  const all = aggregate(S.b1, S.tf);
  const lb = S.live ? bucket(S.live[0]) : null;
  S.partial = (lb != null && all.length && all[all.length - 1].time === lb) ? all.pop() : null;
  S.base = all; S.liveBucket = lb;
  const disp = displayLast();
  const bars = disp ? all.concat([disp]) : all;
  S.disp = disp; S.twv = disp ? disp.close : null;
  candles.setData(bars.map(cdl));
  vol.setData(S.ind.vol ? bars.map(volPt) : []);
  // VWAPs (session anchored, computed on the chart's bars like the TradingView indicator)
  const acc = {}, segs = [];
  const cur = {};
  all.forEach(b => {
    const r = vwStep(acc, b);
    for (const k of ['ny', 'lon', 'asia']) {
      if (!r[k]) { cur[k] = null; continue; }
      if (!cur[k] || cur[k].sid !== r[k].sid) { cur[k] = {kind: k, sid: r[k].sid, pts: []}; segs.push(cur[k]); }
      cur[k].pts.push({time: b.time, value: r[k].value});
    }
  });
  S.vwAcc = JSON.parse(JSON.stringify(acc));
  S.vwLive = {};
  if (disp) {
    const r = vwStep(JSON.parse(JSON.stringify(acc)), disp);
    for (const k of ['ny', 'lon', 'asia']) {
      if (!r[k]) continue;
      if (!cur[k] || cur[k].sid !== r[k].sid) { cur[k] = {kind: k, sid: r[k].sid, pts: []}; segs.push(cur[k]); }
      cur[k].pts.push({time: disp.time, value: r[k].value});
      S.vwLive[k] = cur[k];
    }
  }
  S.vwSegs = segs;
  vwPool.begin();
  const lastOf = {};
  for (const sg of segs) lastOf[sg.kind] = sg;
  for (const sg of segs) {
    if (!S.ind[sg.kind]) continue;
    const lastT = bars.length ? bars[bars.length - 1].time : null;
    const isLast = lastOf[sg.kind] === sg && sg.pts.length && sg.pts[sg.pts.length - 1].time === lastT;
    const live = window.FUTURA && lastOf[sg.kind] === sg && sg.pts.length && sg.pts[sg.pts.length - 1].time === lastT;
    const s = vwPool.get(`${sg.kind}-${sg.sid}`, {...lineOpts(T[sg.kind], sg.kind === 'ny' ? (SMALL ? 1.5 : 2) : 1, 0, !!live && !SMALL), title: live && !SMALL ? {ny: 'VWAP', lon: 'LDN', asia: 'ASIA'}[sg.kind] : ''});
    s.setData(sg.pts);
    sg.series = s;
  }
  vwPool.end();
  drawLevels();
  S.fillsN = -1; drawMarkers();
  buildProfile();
}
// phone: when new minutes arrive, fold only the tail into the chart instead of redrawing thousands of bars;
// the VWAP lines catch up on the next full redraw (every few seconds)
function fastAppend() {
  try { fastAppend1(); } catch (e) { rebuild(); }   // anything odd: just redraw everything
}
function fastAppend1() {
  // the chart's newest candle is the one on screen (S.disp); everything before it is final
  const from = S.disp ? S.disp.time : S.partial ? S.partial.time : (S.base.length ? S.base[S.base.length - 1].time : 0);
  let i = S.b1.length; while (i > 0 && S.b1[i - 1][0] >= from) i--;
  const tail = aggregate(S.b1.slice(i), S.tf), lb = S.live ? bucket(S.live[0]) : null;
  while (S.base.length && S.base[S.base.length - 1].time >= from) S.base.pop();
  S.partial = (lb != null && tail.length && tail[tail.length - 1].time === lb) ? tail.pop() : null;
  for (const b of tail) { S.base.push(b); candles.update(cdl(b)); if (S.ind.vol) vol.update(volPt(b)); }
  S.liveBucket = lb; S.tw = null;
  const d = displayLast(); if (d) { candles.update(cdl(d)); S.disp = d; S.twv = d.close; if (S.ind.vol) vol.update(volPt(d)); }
  S.vwStale = true;
}
function updateLive() {
  if (!S.live) return;
  if (bucket(S.live[0]) !== S.liveBucket) return SMALL && S.base.length && performance.now() - (S.rebuiltAt || 0) < 12000 ? fastAppend() : rebuild();
  const d = displayLast();
  if (window.FUTURA && !SMALL && S.disp && S.disp.time === d.time && S.speed <= 30) { S.tw = {from: S.twv ?? S.disp.close, bar: d, t0: performance.now()}; }
  else { S.tw = null; S.twv = d.close; candles.update(cdl(d)); }
  S.disp = d;
  if (S.ind.vol) vol.update(volPt(d));
  if (S.vwStale) return;
  const r = vwStep(JSON.parse(JSON.stringify(S.vwAcc)), d);
  for (const k of ['ny', 'lon', 'asia']) {
    const sg = S.vwLive[k];
    if (!r[k] || !sg) continue;
    if (sg.sid !== r[k].sid) return rebuild();
    const pt = {time: d.time, value: r[k].value};
    sg.pts[sg.pts.length - 1] = pt;
    if (sg.series && S.ind[k]) sg.series.update(pt);
  }
}

// ------------------------------------------------------------------ levels, signals, fills
function seg(t0, t1, value) {
  const last = S.disp ? S.disp.time : (S.base.length ? S.base[S.base.length - 1].time : null);
  if (value == null || last == null) return [];
  const a = bucket(t0), b = Math.min(bucket(t1), last);
  if (b < a) return [];
  return b > a ? [{time: a, value}, {time: b, value}] : [{time: a, value}];
}
function drawLevels() {
  const LV = S.st?.ind?.levels || [];
  const key = (S.ind.or ? 1 : 0) + (S.ind.on ? 2 : 0) + '|' + (S.disp ? S.disp.time : '') + '|' + LV.map(d => [d.key, d.t0, d.t1, d.or_hi, d.or_lo, d.on_hi, d.on_lo].join()).join(';');
  if (key === S.lvKey) return; S.lvKey = key;
  lvPool.begin();
  LV.forEach((d, i) => {
    const today = i === LV.length - 1 && window.FUTURA, parts = [];
    if (S.ind.or) parts.push(['ort', d.or_hi, T.or, 2, 0, 'OR'], ['orb', d.or_lo, T.or, 2, 0, 'OR']);
    if (S.ind.on) parts.push(['onh', d.on_hi, T.on, 1, 2, 'ON'], ['onl', d.on_lo, T.on, 1, 2, 'ON']);
    for (const [k, val, col, w, sty, tag] of parts) {
      const pts = seg(d.t0, d.t1, val);
      if (pts.length) lvPool.get(`${k}-${d.key}`, levelOpts(col, w, sty, today ? tag : '')).setData(pts);
    }
  });
  lvPool.end();
}
function drawMarkers() {
  const fills = S.st?.fills || [], marks = S.st?.ind?.marks || [];
  if (fills.length === S.fillsN && marks.length === S.marksN) return;
  S.fillsN = fills.length; S.marksN = marks.length;
  const off = S.st?.offset || 0, ms = [];
  for (const f of fills) {
    ms.push({time: bucket(f.ts + off), position: 'atPriceMiddle', price: f.px, color: f.side > 0 ? T.buy : T.sell, shape: 'circle', size: 0.55});
  }
  ms.sort((a, b) => a.time - b.time);
  markers.setMarkers(ms);
}

// ------------------------------------------------------------------ text labels on the chart
function drawLabels() {
  const box = $('labels'); const out = [];
  if (!S.st) { box.innerHTML = ''; return; }
  const ts = chart.timeScale();
  const put = (t, price, text, color, right) => {
    const x = ts.timeToCoordinate(bucket(t)), y = candles.priceToCoordinate(price);
    if (x == null || y == null) return;
    out.push(`<div class="lab${right ? ' r' : ''}" style="left:${x + (right ? 8 : 2)}px;top:${y}px;color:${color}">${esc(text)}</div>`);
  };
  const L = S.st.ind?.levels || [], d = L[L.length - 1];
  if (d && d.t1 >= d.t0 && !window.FUTURA) {
    if (S.ind.or && d.or_hi != null) put(d.t0, d.or_hi, d.or_done ? 'Opening range' : 'Opening range forming', T.or);
    if (S.ind.on && d.on_hi != null) put(d.t0, d.on_hi, 'Overnight high', T.on);
    if (S.ind.on && d.on_lo != null) put(d.t0, d.on_lo, 'Overnight low', T.on);
  }
  const names = {ny: 'NY VWAP', lon: 'London VWAP', asia: 'Asia VWAP'};
  const lastSeg = {};
  for (const sg of S.vwSegs || []) lastSeg[sg.kind] = sg;
  for (const k of window.FUTURA ? [] : ['asia', 'lon', 'ny']) {
    const sg = lastSeg[k]; if (!sg || !S.ind[k] || !sg.pts.length) continue;
    put(sg.pts[0].time, sg.pts[0].value, names[k], T[k]);
  }
  if (S.ind.sig) {
    const bars = S.disp ? S.base.concat([S.disp]) : S.base;
    for (const m of S.st.ind?.marks || []) {
      const t = bucket(m.ts), bar = bars.find(b => b.time === t); if (!bar) continue;
      const x = ts.timeToCoordinate(t); if (x == null) continue;
      const below = m.skip ? m.side !== 1 : m.side === 1;
      const y = candles.priceToCoordinate(below ? bar.low : bar.high); if (y == null) continue;
      const col = m.skip ? T.muted : m.side === 1 ? '#2962FF' : '#F23645';
      const ch = m.side === 1 ? '↑' : '↓';
      out.push(`<div class="arr" title="${esc(m.reason)}" style="left:${x}px;top:${below ? y + 14 : y - 14}px;color:${col};${m.skip ? 'font-size:13px;opacity:.7' : ''}">${ch}</div>`);
    }
  }
  box.innerHTML = out.join('');
}
chart.timeScale().subscribeVisibleLogicalRangeChange(() => requestAnimationFrame(drawLabels));

// ------------------------------------------------------------------ legend (TradingView style)
function drawLegend() {
  const b = S.crossBar || S.disp || S.base[S.base.length - 1];
  const el = $('lgOHLC');
  if (!b) { el.innerHTML = ''; return; }
  const col = b.close >= b.open ? T.up : T.lgDown;
  const bars = S.disp ? S.base.concat([S.disp]) : S.base;
  const i = bars.findIndex(x => x.time === b.time), prev = i > 0 ? bars[i - 1].close : b.open;
  const ch = b.close - prev, pc = prev ? ch / prev * 100 : 0;
  const v = (k, x) => `<span><i>${k}</i><span style="color:${col}">${fmt(x)}</span></span>`;
  const html = v('O', b.open) + v('H', b.high) + v('L', b.low) + v('C', b.close) +
    `<span style="color:${col}">${ch >= 0 ? '+' : '−'}${fmt(Math.abs(ch))} (${ch >= 0 ? '+' : '−'}${Math.abs(pc).toFixed(2)}%)</span>` +
    (S.ind.vol ? `<span><i>Vol</i><span style="color:${col}">${Number(b.v).toLocaleString()}</span></span>` : '');
  if (el._h !== html) { el._h = html; el.innerHTML = html; }
  const vw = k => { for (const sg of S.vwSegs || []) if (sg.kind === k) { const p = sg.pts.find(q => q.time === b.time); if (p) return p.value; } return null; };
  const L = S.st?.ind?.levels || [], d = L[L.length - 1];
  const rows = [['ny', 'VWAP', 'NY session', vw('ny'), T.ny], ['lon', 'VWAP', 'London', vw('lon'), T.lon], ['asia', 'VWAP', 'Asia', vw('asia'), T.asia],
    ['or', 'Opening range', '9:30 to 10:30', d && d.or_hi != null ? `${fmt(d.or_hi)}  ${fmt(d.or_lo)}` : null, T.or],
    ['on', 'Overnight', 'high low', d && d.on_hi != null ? `${fmt(d.on_hi)}  ${fmt(d.on_lo)}` : null, T.on],
    ['sig', 'ORB Lab Signals', '5m', null, T.txt]];
  $('lgInd').innerHTML = rows.map(([k, n, a, val, c]) =>
    `<div class="li${S.ind[k] ? '' : ' off'}" data-ind="${k}"><span class="nm">${n} <span class="muted">${a}</span></span>` +
    (val != null && S.ind[k] ? `<span class="vl" style="color:${c}">${typeof val === 'number' ? fmt(val) : val}</span>` : '') +
    `<span class="eye" title="Show / hide">${S.ind[k] ? '◉' : '○'}</span></div>`).join('');
}
chart.subscribeCrosshairMove(p => {
  if (!p.time || !p.point) { S.crossBar = null; drawLegend(); return; }
  const d = p.seriesData.get(candles);
  if (d) { const full = (S.disp && S.disp.time === d.time) ? S.disp : S.base.find(b => b.time === d.time); S.crossBar = full || {...d, v: 0}; }
  drawLegend();
});
$('lgToggle').onclick = () => { const m = !$('legend').classList.contains('lg-min'); $('legend').classList.toggle('lg-min', m); store.set('lgMin', m); };
$('legend').classList.toggle('lg-min', store.get('lgMin', true));
$('lgInd').addEventListener('pointerdown', e => {
  const r = e.target.closest('.li'); if (!r || !e.target.classList.contains('eye')) return;
  toggleInd(r.dataset.ind);
});
function toggleInd(k, val) {
  S.ind[k] = val ?? !S.ind[k]; store.set('ind', S.ind);
  vwPool.clear(); lvPool.clear(); rebuild(); drawLabels(); drawLegend(); drawPanel();
}

// ------------------------------------------------------------------ ORB+ panel (rows of the TradingView indicator)
function drawPanel() {
  const p = S.st?.panel; if (!p || !S.ind.panel) { $('panel').innerHTML = ''; if ($('orbStrip')) $('orbStrip').innerHTML = ''; return; }
  if (window.FUTURA && $('orbStrip')) {
    const dir = p.call.startsWith('Longs') ? ['↑', 'g'] : p.call.startsWith('Shorts') ? ['↓', 'r'] : p.call.startsWith('Fed') ? ['×', 'r'] : ['↕', 'o'];
    const sig = /^(LONG|SHORT) @/.test(p.status), skip = /skipped/.test(p.status);
    const chips = [`<span class="oc ${dir[1]}"><i>${dir[0]}</i>${p.call.startsWith('Both') ? 'both' : p.call.startsWith('Fed') ? 'Fed' : p.call.split(' ')[0].toLowerCase()}</span>`,
      p.gap == null ? '' : `<span class="oc"><small>gap</small>${p.gap > 0 ? '+' : ''}${p.gap.toFixed(2)}%</span>`,
      `<span class="oc"><small>range</small>${p.range == null ? '·' : Math.round(p.range)}${p.forming ? '<em>…</em>' : ''}</span>`,
      `<span class="oc st ${sig ? (p.status.startsWith('LONG') ? 'g' : 'r') + ' fire' : skip ? 'o' : ''}">${esc(sig ? p.status : skip ? 'skip' : p.status.replace('Waiting for a 5 min close outside', 'watching').replace('Range forming until 10:30', 'range forming').replace('Waiting for 9:30', 'pre-market').replace('No break before 11:30', 'no trade'))}</span>`,
      p.stop_target ? `<span class="oc"><small>stop / tgt</small>${esc(p.stop_target)}</span>` : ''];
    $('orbStrip').innerHTML = chips.join('');
    $('panel').innerHTML = ''; return;
  }
  const red = (T === TH.mine || T === TH.fog) ? '#B3443B' : T.down;
  const col = p.call.startsWith('Longs') ? T.up : p.call.startsWith('Shorts') || p.call.startsWith('Fed') ? red : T.or;
  const rows = [['ORB+  MNQ', S.tf === 5 ? '5 min ✓' : 'use the 5 min chart', true], ['Today', p.call, false, col],
    ['Gap', p.gap == null ? '–' : `${p.gap > 0 ? '+' : ''}${p.gap.toFixed(2)}%`],
    ['Range', p.range == null ? 'forming' : `${fmt(p.range)} pts${p.forming ? '  (forming)' : ''}`],
    ['Overnight', p.overnight || '–'], ['Status', p.status], ['Stop / target', p.stop_target || '–']];
  $('panel').innerHTML = rows.map(([k, v, h, c]) => h
    ? `<span class="h" style="color:${T.or}">${esc(k)}</span><span class="v" style="color:${S.tf === 5 ? T.up : red}">${esc(v)}</span>`
    : `<span class="k">${esc(k)}</span><span class="v"${c ? ` style="color:${c}"` : ''}>${esc(v)}</span>`).join('');
}

// ------------------------------------------------------------------ trading lines on the chart
const PL = {};   // LC price lines by key
const BOX = {};  // HTML boxes by key
function lineItems() {
  const st = S.st; if (!st) return [];
  const items = [], p = st.position, q = Math.abs(p.qty), side = Math.sign(p.qty);
  if (q) {
    items.push({key: 'pos', kind: 'pos', price: p.avg});
    if (st.brackets.sl != null) items.push({key: 'sl', kind: 'sl', price: st.brackets.sl});
    if (st.brackets.tp != null) items.push({key: 'tp', kind: 'tp', price: st.brackets.tp});
  }
  for (const o of st.orders || []) {
    items.push({key: 'o' + o.id, kind: 'ord', price: o.price, o});
    if (o.sl != null) items.push({key: 'o' + o.id + 's', kind: 'osl', price: o.sl, o});
    if (o.tp != null) items.push({key: 'o' + o.id + 't', kind: 'otp', price: o.tp, o});
  }
  S.hlines.forEach((h, i) => items.push({key: 'h' + h.id, kind: 'h', price: h.price, h}));
  if (S.drag && S.drag.isNew) items.push({key: S.drag.key, kind: S.drag.kind, price: S.drag.price, o: S.drag.o, ghost: true});
  for (const it of items) if (S.drag && S.drag.key === it.key) it.price = S.drag.price;
  return items;
}
function boxSpec(it) {
  const st = S.st, p = st.position, q = Math.abs(p.qty), side = Math.sign(p.qty);
  const red = T.sell, green = T.up;
  switch (it.kind) {
    case 'pos': {
      const c = side > 0 ? T.buy : T.sell;
      return {color: c, style: 0, html: `<span class="q" style="background:${c}">${side > 0 ? '' : '−'}${q}</span>` +
        `<span class="t" style="border-color:${c};color:${p.upnl >= 0 ? green : red}">${susd(p.upnl)}</span>` +
        (st.brackets.tp == null ? `<span class="pill" data-act="newtp" style="border-color:${c};color:${green}">TP</span>` : '') +
        (st.brackets.sl == null ? `<span class="pill" data-act="newsl" style="border-color:${c};color:${red}">SL</span>` : '') +
        `<span class="x" data-act="close" title="Close position" style="border-color:${c};color:${c}">×</span>`, drag: false};
    }
    case 'sl': case 'tp': {
      const c = it.kind === 'sl' ? red : green, v = (it.price - p.avg) * side * q * PV;
      return {color: c, style: 2, html: `<span class="q" style="background:${c}">${q}</span><span class="t" data-act="drag" style="border-color:${c};color:${c}">${it.kind.toUpperCase()}  ${susd(v)}</span>` +
        (it.ghost ? '' : `<span class="x" data-act="rm${it.kind}" style="border-color:${c};color:${c}">×</span>`), drag: true};
    }
    case 'ord': {
      const o = it.o, c = o.side > 0 ? T.buy : T.sell;
      const lbl = (o.type === 'limit' ? 'LMT' : 'STP') + '  ' + fmt(it.price);
      return {color: c, style: 2, html: `<span class="q" style="background:${c}">${o.qty}</span><span class="t" data-act="drag" style="border-color:${c};color:${c}">${o.side > 0 ? 'Buy' : 'Sell'} ${lbl}</span>` +
        (o.tp == null ? `<span class="pill" data-act="ordtp" style="border-color:${c};color:${green}">TP</span>` : '') +
        (o.sl == null ? `<span class="pill" data-act="ordsl" style="border-color:${c};color:${red}">SL</span>` : '') +
        `<span class="x" data-act="cancel" title="Cancel order" style="border-color:${c};color:${c}">×</span>`, drag: true};
    }
    case 'osl': case 'otp': {
      const o = it.o, c = it.kind === 'osl' ? red : green, v = (it.price - o.price) * o.side * o.qty * PV;
      return {color: c, style: 3, html: `<span class="q" style="background:${c};opacity:.75">${o.qty}</span><span class="t" data-act="drag" style="border-color:${c};color:${c}">${it.kind === 'osl' ? 'SL' : 'TP'}  ${susd(v)}</span>` +
        (it.ghost ? '' : `<span class="x" data-act="rm${it.kind}" style="border-color:${c};color:${c}">×</span>`), drag: true};
    }
    case 'h': return {color: T.hl, style: 0, html: `<span class="t" data-act="drag" style="border-color:${T.hl};border-left:1px solid ${T.hl};color:${T.hl}">${fmt(it.price)}</span><span class="x" data-act="rmh" style="border-color:${T.hl};color:${T.hl}">×</span>`, drag: true};
  }
}
function renderLines() {
  const items = S.st ? lineItems() : [];
  const seen = new Set();
  const pw = chart.timeScale().width(), sw = chart.priceScale('right').width();
  const host = $('lines'), placed = [];
  items.sort((a, b) => (a.kind === 'pos' ? -1 : 0) - (b.kind === 'pos' ? -1 : 0));
  for (const it of items) {
    const sp = boxSpec(it); if (!sp) continue;
    seen.add(it.key);
    let pl = PL[it.key];
    const plo = {price: it.price, color: sp.color, lineWidth: 1, lineStyle: sp.style, axisLabelVisible: true, axisLabelColor: sp.color, axisLabelTextColor: '#fff', title: ''};
    if (!pl) { PL[it.key] = pl = {line: candles.createPriceLine(plo), price: it.price, color: sp.color}; }
    else if (pl.price !== it.price || pl.color !== sp.color) { pl.line.applyOptions(plo); pl.price = it.price; pl.color = sp.color; }
    let bx = BOX[it.key];
    if (!bx) {
      bx = document.createElement('div'); bx.className = 'tl'; bx.dataset.key = it.key;
      bx.innerHTML = `<div class="hit"></div><div class="box"></div>`; host.appendChild(bx); BOX[it.key] = bx; bx._html = '';
    }
    bx._it = it;
    if (bx._html !== sp.html) { bx.querySelector('.box').innerHTML = sp.html; bx._html = sp.html; }
    const y = candles.priceToCoordinate(it.price);
    bx.style.display = y == null ? 'none' : '';
    if (y != null) bx.style.top = y + 'px';
    bx.querySelector('.hit').style.width = pw + 'px';
    bx.querySelector('.hit').style.display = sp.drag ? '' : 'none';
    const b = bx.querySelector('.box');
    // keep clear of the ORB+ table in the top right corner
    const pr = S.ind.panel && $('panel').childElementCount ? $('panel').getBoundingClientRect() : null, ar = area.getBoundingClientRect();
    const clash = pr && y != null && y > pr.top - ar.top - 12 && y < pr.bottom - ar.top + 12;
    let right = clash ? (ar.right - pr.left) + 10 : sw + 64;
    if (y != null) for (const pl of placed) if (Math.abs(pl.y - y) < 21 && right < pl.right + pl.w + 6 && right + b.offsetWidth > pl.right - 6) right = pl.right + pl.w + 6;
    b.style.right = right + 'px';
    if (y != null) placed.push({y, right, w: b.offsetWidth});
    bx.classList.toggle('dragging', !!S.drag && S.drag.key === it.key);
    bx.classList.toggle('ghost', !!it.ghost);
  }
  for (const k of Object.keys(PL)) if (!seen.has(k)) { candles.removePriceLine(PL[k].line); delete PL[k]; }
  for (const k of Object.keys(BOX)) if (!seen.has(k)) { BOX[k].remove(); delete BOX[k]; }
}
const area = $('chartArea');
function yToPrice(clientY) {
  const r = $('chart').getBoundingClientRect();
  const p = candles.coordinateToPrice(clientY - r.top);
  return p == null ? null : snap(p);
}
function startDrag(e, d) {
  e.preventDefault(); e.stopPropagation();
  S.drag = d; d.price = d.price ?? yToPrice(e.clientY);
  chart.applyOptions({handleScroll: false, handleScale: false});
  hideCtx(); $('plus').hidden = true;
}
$('lines').addEventListener('pointerdown', async e => {
  if (e.button !== 0) return;
  const bx = e.target.closest('.tl'); if (!bx) return;
  const it = bx._it, act = e.target.closest('[data-act]')?.dataset.act || (e.target.classList.contains('hit') ? 'drag' : null);
  if (!act) return;
  e.preventDefault(); e.stopPropagation();
  const o = it.o;
  if (act === 'drag') return startDrag(e, {key: it.key, kind: it.kind, price: it.price, o, h: it.h});
  if (act === 'newtp' || act === 'newsl') return startDrag(e, {key: 'new' + act, kind: act === 'newtp' ? 'tp' : 'sl', isNew: true, price: it.price});
  if (act === 'ordtp' || act === 'ordsl') return startDrag(e, {key: 'new' + act + o.id, kind: act === 'ordtp' ? 'otp' : 'osl', isNew: true, price: it.price, o});
  if (act === 'close') return send('/api/close', {});
  if (act === 'cancel') return send('/api/cancel', {id: o.id});
  if (act === 'rmsl') return send('/api/modify', {clear_sl: true});
  if (act === 'rmtp') return send('/api/modify', {clear_tp: true});
  if (act === 'rmosl') return send('/api/order/modify', {id: o.id, sl: null});
  if (act === 'rmotp') return send('/api/order/modify', {id: o.id, tp: null});
  if (act === 'rmh') { S.hlines = S.hlines.filter(h => h !== it.h); renderLines(); }
});
window.addEventListener('pointermove', e => {
  if (S.drag) { const p = yToPrice(e.clientY); if (p != null) S.drag.price = p; renderLines(); return; }
  if (S.measure) return measureMove(e);
}, true);
window.addEventListener('pointerup', async e => {
  if (S.measure) return measureEnd();
  if (!S.drag) return;
  const d = S.drag; S.drag = null;
  chart.applyOptions({handleScroll: true, handleScale: true});
  const moved = d.isNew || Math.abs(d.price - (PL[d.key]?.price ?? d.price)) > 1e-9 || true;
  if (!moved) return renderLines();
  if (d.kind === 'sl') return send('/api/modify', {sl: d.price}, () => renderLines());
  if (d.kind === 'tp') return send('/api/modify', {tp: d.price}, () => renderLines());
  if (d.kind === 'ord') return send('/api/order/modify', {id: d.o.id, price: d.price});
  if (d.kind === 'osl') return send('/api/order/modify', {id: d.o.id, sl: d.price});
  if (d.kind === 'otp') return send('/api/order/modify', {id: d.o.id, tp: d.price});
  if (d.kind === 'h') { d.h.price = d.price; renderLines(); }
});

// "+" button beside the price scale and the right click menu: place orders right on the chart
function orderMenuItems(p) {
  const q = qty(), last = S.st?.price;
  if (last == null) return '';
  const below = p < last, above = p > last;
  const it = (side, type, txt) => `<button data-o="${side},${type},${p}"><span class="${side > 0 ? 'b' : 's'}">${txt}</span></button>`;
  let h = '';
  if (below) h += it(1, 'limit', `Buy ${q} @ ${fmt(p)} limit`) + it(-1, 'stop', `Sell ${q} @ ${fmt(p)} stop`);
  else if (above) h += it(-1, 'limit', `Sell ${q} @ ${fmt(p)} limit`) + it(1, 'stop', `Buy ${q} @ ${fmt(p)} stop`);
  else h += it(1, 'limit', `Buy ${q} @ ${fmt(p)} limit`) + it(-1, 'limit', `Sell ${q} @ ${fmt(p)} limit`);
  return h + `<div class="mi muted" style="font-size:11px">Exits: ${{orb: 'ORB+ stop and 2R', custom: 'custom TP / SL', none: 'none'}[S.brk]}</div>`;
}
function showCtx(x, y, html) {
  const m = $('ctx'); m.innerHTML = html; m.hidden = false;
  const r = area.getBoundingClientRect();
  m.style.left = Math.min(x, r.width - 240) + 'px'; m.style.top = Math.min(y, r.height - m.offsetHeight - 6) + 'px';
}
function hideCtx() { $('ctx').hidden = true; }
area.addEventListener('pointermove', e => {
  if (S.drag || S.measure || !S.st) return;
  const r = $('chart').getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  const pw = chart.timeScale().width();
  const plus = $('plus');
  if (x < 0 || x > pw || y < 0 || y > r.height - 28 || !$('ctx').hidden) { if (!e.target.closest('#plus')) plus.hidden = true; return; }
  if (e.target.closest('#plus')) return;
  plus.hidden = false; plus.style.left = (pw - 14) + 'px'; plus.style.top = y + 'px';
  S.plusPrice = yToPrice(e.clientY);
});
area.addEventListener('pointerleave', () => { $('plus').hidden = true; });
$('plus').addEventListener('pointerdown', e => {
  e.preventDefault(); e.stopPropagation();
  const r = area.getBoundingClientRect();
  showCtx(e.clientX - r.left - 220, e.clientY - r.top + 10, orderMenuItems(S.plusPrice));
});
area.addEventListener('contextmenu', e => {
  e.preventDefault(); if (!S.st) return;
  const r = area.getBoundingClientRect(), p = yToPrice(e.clientY);
  const pos = S.st.position.qty;
  showCtx(e.clientX - r.left, e.clientY - r.top, orderMenuItems(p) + '<hr>' +
    `<button data-a="buy">Buy ${qty()} market<span class="k">B</span></button><button data-a="sell">Sell ${qty()} market<span class="k">S</span></button><hr>` +
    (pos ? `<button data-a="close">Close position<span class="k"></span></button><button data-a="rev">Reverse position<span class="k">R</span></button>` : '') +
    `<button data-a="cxl">Cancel all orders</button><button data-a="flat">Flatten everything<span class="k">F</span></button><hr>` +
    `<button data-a="hl" data-p="${p}">Horizontal line at ${fmt(p)}</button><hr><button data-a="reset">Reset chart view<span class="k">⌥R</span></button>`);
});
$('ctx').addEventListener('pointerdown', e => {
  const b = e.target.closest('button'); if (!b) return;
  e.preventDefault(); hideCtx();
  if (b.dataset.o) { const [side, type, p] = b.dataset.o.split(','); return placeOrder(+side, type, +p); }
  const a = b.dataset.a;
  if (a === 'buy') placeOrder(1, 'market'); else if (a === 'sell') placeOrder(-1, 'market');
  else if (a === 'close') send('/api/close', {}); else if (a === 'rev') send('/api/reverse', {});
  else if (a === 'cxl') send('/api/cancel', {id: 'all'}); else if (a === 'flat') send('/api/flatten', {});
  else if (a === 'hl') addHline(+b.dataset.p);
  else if (a === 'reset') resetView();
});
window.addEventListener('pointerdown', e => { if (!e.target.closest('#ctx') && !e.target.closest('#plus')) hideCtx(); if (!e.target.closest('#speedDD')) $('speedMenu').hidden = true; if (!e.target.closest('#tfDD')) $('tfMenu').hidden = true; });

// drawing tools: horizontal line and measure
let hid = 1;
function addHline(p) { if (p == null) return; S.hlines.push({id: hid++, price: p}); renderLines(); }
document.querySelectorAll('#tools .tool[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
function setTool(t) { S.tool = t; document.querySelectorAll('#tools .tool[data-tool]').forEach(x => x.classList.toggle('on', x.dataset.tool === t)); $('chart').style.cursor = t === 'cross' ? '' : 'crosshair'; }
$('bReset').onclick = () => resetView();
$('bTrash').onclick = () => { S.hlines = []; renderLines(); };
area.addEventListener('pointerdown', e => {
  if (e.button !== 0 || !S.st || e.target.closest('#ov .tl, #plus, #ctx, #qt, #lgInd')) return;
  if (S.tool === 'hline') { addHline(yToPrice(e.clientY)); setTool('cross'); e.preventDefault(); return; }
  if (S.tool === 'ruler' || e.shiftKey) {
    e.preventDefault(); e.stopPropagation();
    const r = area.getBoundingClientRect();
    S.measure = {x0: e.clientX - r.left, y0: e.clientY - r.top, p0: yToPrice(e.clientY), t0: chart.timeScale().coordinateToLogical(e.clientX - r.left)};
    chart.applyOptions({handleScroll: false, handleScale: false});
  }
}, true);
function measureMove(e) {
  const m = S.measure, r = area.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, el = $('measure');
  const p1 = yToPrice(e.clientY), l1 = chart.timeScale().coordinateToLogical(x);
  el.hidden = false;
  el.style.left = Math.min(m.x0, x) + 'px'; el.style.top = Math.min(m.y0, y) + 'px';
  el.style.width = Math.abs(x - m.x0) + 'px'; el.style.height = Math.abs(y - m.y0) + 'px';
  const d = p1 - m.p0, bars = Math.round((l1 ?? 0) - (m.t0 ?? 0));
  const up = d >= 0;
  el.style.borderColor = el.style.color = up ? T.buy : T.sell;
  el.style.background = up ? 'rgba(41,98,255,.12)' : 'rgba(242,54,69,.12)';
  el.innerHTML = `<span style="${y < m.y0 ? 'top:-30px' : 'bottom:-30px'};background:${up ? T.buy : T.sell}">${d >= 0 ? '+' : '−'}${fmt(Math.abs(d))} (${Math.round(Math.abs(d) / TICK)} ticks) · ${usd(Math.abs(d) * PV)}/contract · ${bars} bars</span>`;
}
function measureEnd() { S.measure = null; chart.applyOptions({handleScroll: true, handleScale: true}); setTimeout(() => { $('measure').hidden = true; }, 1600); if (S.tool === 'ruler') setTool('cross'); }

// countdown to the bar close under the last price label, like TradingView
function renderCountdown() {
  const el = $('cd');
  if (!S.st || S.st.done || !S.disp) { el.hidden = true; return; }
  const y = candles.priceToCoordinate(S.st.price);
  if (y == null) { el.hidden = true; return; }
  const step = S.tf * 60, left = Math.max(0, Math.ceil(bucket(S.st.sim) + step - S.st.sim));
  const mm = Math.floor(left / 60), ss = left % 60;
  const sw = chart.priceScale('right').width();
  el.hidden = false;
  el.textContent = `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  el.style.left = chart.timeScale().width() + 'px'; el.style.width = sw + 'px'; el.style.top = (y + 9) + 'px';
  const up = S.disp.close >= S.disp.open;
  el.style.background = up ? T.up : ((T === TH.mine || T === TH.fog) ? T.downB : T.down);
}

// ------------------------------------------------------------------ order panel
const qty = () => Math.max(1, Math.min(50, parseInt($('qty').value) || 1));
function refPrice() { if (!S.st) return null; return S.otype === 'market' ? (S.side > 0 ? S.st.ask : S.st.bid) : (+$('oprice').value || S.st.price); }
$('qMinus').onclick = () => { $('qty').value = Math.max(1, qty() - 1); drawTicket(); };
$('qPlus').onclick = () => { $('qty').value = Math.min(50, qty() + 1); drawTicket(); };
$('qty').oninput = () => drawTicket();
$('qq').onclick = e => { const b = e.target.closest('button'); if (b) { $('qty').value = b.textContent; drawTicket(); } };
$('pMinus').onclick = () => { const p = $('oprice'); p.value = (snap(+p.value || S.st.price) - TICK).toFixed(2); p.dataset.touched = 1; drawTicket(); };
$('pPlus').onclick = () => { const p = $('oprice'); p.value = (snap(+p.value || S.st.price) + TICK).toFixed(2); p.dataset.touched = 1; drawTicket(); };
$('oprice').oninput = e => { e.target.dataset.touched = 1; drawTicket(); };
$('opBuy').onclick = () => setSide(1); $('opSell').onclick = () => setSide(-1);
function setSide(s) { S.side = s; $('opBuy').classList.toggle('on', s > 0); $('opSell').classList.toggle('on', s < 0); drawTicket(); }
document.querySelectorAll('#otype button').forEach(b => b.onclick = () => {
  S.otype = b.dataset.t; document.querySelectorAll('#otype button').forEach(x => x.classList.toggle('on', x === b));
  $('priceRow').hidden = S.otype === 'market'; delete $('oprice').dataset.touched;
  if (S.st) $('oprice').value = (S.otype === 'limit' ? S.st.price - S.side * 4 * TICK : S.st.price + S.side * 4 * TICK).toFixed(2);
  drawTicket();
});
const hints = {orb: 'Stop at the other side of the opening range (capped at $150 a contract), target 2R. Set when you fill.',
  custom: 'Your own take profit and stop loss, attached when you fill.', none: 'No exits attached. Drag TP / SL off the position line any time.'};
function setBrk(b) {
  S.brk = b; store.set('brk', b);
  document.querySelectorAll('#brk button').forEach(x => x.classList.toggle('on', x.dataset.b === b));
  $('customExits').hidden = b !== 'custom'; $('brkHint').textContent = hints[b]; drawTicket();
}
document.querySelectorAll('#brk button').forEach(b => b.onclick = () => setBrk(b.dataset.b));
$('useTP').onchange = e => { S.useTP = e.target.checked; drawTicket(); };
$('useSL').onchange = e => { S.useSL = e.target.checked; drawTicket(); };
// take profit / stop loss in price, ticks or dollars (linked, like TradingView's order panel)
for (const k of ['tp', 'sl']) {
  const set = ticks => { if (!isNaN(ticks) && ticks > 0) { S[k + 'Ticks'] = Math.round(ticks); store.set(k + 'Ticks', S[k + 'Ticks']); } drawTicket(); };
  $(k + 'Tk').oninput = e => set(+e.target.value);
  $(k + 'Usd').oninput = e => set(+e.target.value / (0.5 * qty()));
  $(k + 'Px').oninput = e => { const ref = refPrice(); if (ref == null) return; set(Math.abs(+e.target.value - ref) / TICK); };
}
function exitPrices(side, ref) {
  return {tp: S.useTP ? snap(ref + side * S.tpTicks * TICK) : null, sl: S.useSL ? snap(ref - side * S.slTicks * TICK) : null};
}
function drawTicket() {
  const st = S.st; if (!st) return;
  $('opBid').textContent = fmt(st.bid); $('opAsk').textContent = fmt(st.ask);
  $('opSpread').textContent = fmt(st.ask - st.bid); $('qtBid').textContent = fmt(st.bid); $('qtAsk').textContent = fmt(st.ask);
  $('qtSpread').textContent = fmt(st.ask - st.bid);
  const q = qty(), ref = refPrice();
  if (S.otype !== 'market') {
    if (!$('oprice').dataset.touched && document.activeElement !== $('oprice')) $('oprice').value = fmt(snap(ref), 2).replace(/,/g, '');
    const d = Math.round(((+$('oprice').value) - st.price) / TICK);
    $('priceSub').textContent = d === 0 ? 'At the market' : `${Math.abs(d)} ticks ${d > 0 ? 'above' : 'below'} the market`;
  }
  const ex = exitPrices(S.side, ref);
  const setv = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v; };
  setv('tpPx', ex.tp != null ? fmt(ex.tp).replace(/,/g, '') : ''); setv('tpTk', S.tpTicks); setv('tpUsd', fmt(S.tpTicks * 0.5 * q).replace(/,/g, ''));
  setv('slPx', ex.sl != null ? fmt(ex.sl).replace(/,/g, '') : ''); setv('slTk', S.slTicks); setv('slUsd', fmt(S.slTicks * 0.5 * q).replace(/,/g, ''));
  document.querySelector('.ex-row.tp').classList.toggle('off', !S.useTP); document.querySelector('.ex-row.sl').classList.toggle('off', !S.useSL);
  const fee = (S.meta?.settings?.fee_per_side ?? 1.24) * q * 2;
  const rows = window.FUTURA ? [] : [['Tick value', `$0.50 × ${q} = $${fmt(0.5 * q)}`]];
  if (S.brk === 'custom') {
    if (S.useSL) rows.push(['Risk', usd(S.slTicks * 0.5 * q + fee)]);
    if (S.useTP) rows.push(['Reward', usd(S.tpTicks * 0.5 * q - fee)]);
    if (S.useSL && S.useTP) rows.push(['Reward : risk', (S.tpTicks / S.slTicks).toFixed(2)]);
  } else if (S.brk === 'orb' && !window.FUTURA) rows.push(['Exits', 'ORB+ stop · 2R']);
  if (!window.FUTURA) rows.push(['Fees round trip', usd(fee)]);
  const a = st.account;
  if (a.mode !== 'practice') rows.push([window.FUTURA ? 'loss left today' : 'Daily loss left', usd(600 + st.day_pnl)]);
  $('opInfo').innerHTML = rows.map(([k, v]) => `<span>${k}</span><span>${v}</span>`).join('');
  const sub = $('opSubmit');
  sub.className = 'submit ' + (S.side > 0 ? 'buy' : 'sell');
  sub.innerHTML = `${S.side > 0 ? 'Buy' : 'Sell'} ${q} MNQ1! <small>${S.otype === 'market' ? `@ ${fmt(ref)} MKT` : `@ ${fmt(+$('oprice').value)} ${S.otype === 'limit' ? 'LMT' : 'STP'}`}</small>`;
  const locked = st.locked || st.done || (a.mode !== 'practice' && a.status === 'Failed');
  sub.disabled = locked; $('qtBuy').disabled = locked; $('qtSell').disabled = locked;
}
function placeOrder(side, type, price) {
  if (!S.st) return;
  const body = {side, qty: qty(), type, bracket: S.brk};
  if (type !== 'market') body.price = price;
  if (S.brk === 'custom') {
    const ref = type === 'market' ? (side > 0 ? S.st.ask : S.st.bid) : price;
    const ex = exitPrices(side, ref); body.sl = ex.sl; body.tp = ex.tp;
  }
  send('/api/order', body);
}
$('opSubmit').onclick = () => placeOrder(S.side, S.otype, S.otype === 'market' ? null : +$('oprice').value);
$('qtBuy').onclick = () => placeOrder(1, 'market');
$('qtSell').onclick = () => placeOrder(-1, 'market');
document.querySelectorAll('.side-tabs .st').forEach(b => b.onclick = () => {
  document.querySelectorAll('.side-tabs .st').forEach(x => x.classList.toggle('on', x === b));
  $('pane-order').hidden = b.dataset.pane !== 'order'; $('pane-dom').hidden = b.dataset.pane !== 'dom';
  S.domCenter = null; drawDOM();
});

// ------------------------------------------------------------------ DOM ladder
function buildProfile() {
  // session volume at price: from the session start (9:30 in the day session, 6 PM otherwise)
  const prof = new Map(); S.prof = prof;
  if (!S.st) return;
  const now = S.st.sim, m = mod(now), day = Math.floor(now / 86400) * 86400;
  let start = m >= 570 && m < 960 ? day + 570 * 60 : (m >= 1080 ? day + 1080 * 60 : day - 360 * 60);
  for (const b of S.b1) {
    if (b[0] < start) continue;
    const lo = Math.round(b[3] / TICK), hi = Math.round(b[2] / TICK), n = hi - lo + 1, v = b[5] / n;
    for (let k = lo; k <= hi; k++) prof.set(k, (prof.get(k) || 0) + v);
  }
}
$('dom').addEventListener('wheel', e => { e.preventDefault(); $('domCenter').checked = false; S.domCenter = (S.domCenter ?? S.st.price) + (e.deltaY > 0 ? -1 : 1) * TICK * 2; drawDOM(); }, {passive: false});
function drawDOM() {
  if ($('pane-dom').hidden || !S.st) return;
  const st = S.st, box = $('dom');
  const rows = Math.max(10, Math.floor(box.clientHeight / 19));
  if ($('domCenter').checked || S.domCenter == null) S.domCenter = st.price;
  if (Math.abs(S.domCenter - st.price) > rows * TICK * 0.45 && $('domCenter').checked) S.domCenter = st.price;
  const top = snap(S.domCenter) + Math.floor(rows / 2) * TICK;
  let maxv = 1; for (let k = 0; k < rows; k++) { const v = S.prof?.get(Math.round((top - k * TICK) / TICK)) || 0; if (v > maxv) maxv = v; }
  const byPx = new Map();
  for (const o of st.orders) { const k = Math.round(o.price / TICK); const a = byPx.get(k) || []; a.push(o); byPx.set(k, a); }
  const p = st.position, side = Math.sign(p.qty), avgK = p.qty ? Math.round(p.avg / TICK) : null;
  const slK = st.brackets.sl != null ? Math.round(st.brackets.sl / TICK) : null, tpK = st.brackets.tp != null ? Math.round(st.brackets.tp / TICK) : null;
  let h = '';
  for (let k = 0; k < rows; k++) {
    const px = top - k * TICK, key = Math.round(px / TICK), os = byPx.get(key) || [];
    const chip = s => os.filter(o => o.side === s).map(o => `<span class="o ${s > 0 ? 'buy' : 'sell'}" data-cx="${o.id}">${o.qty}<em>${o.type === 'limit' ? 'L' : 'S'}</em> ×</span>`).join('');
    const brk = s => { let t = ''; if (key === slK && -side === s) t += `<span class="o ${s > 0 ? 'buy' : 'sell'}" style="opacity:.8">SL ${Math.abs(p.qty)}</span>`;
      if (key === tpK && -side === s) t += `<span class="o ${s > 0 ? 'buy' : 'sell'}" style="opacity:.8">TP ${Math.abs(p.qty)}</span>`; return t; };
    const v = S.prof?.get(key) || 0;
    const cls = ['dr', px === st.price ? 'last' : '', px === st.ask ? 'ask' : '', px === st.bid ? 'bid' : '', key === avgK ? 'avg' : '', key === slK ? 'slr' : '', key === tpK ? 'tpr' : ''].join(' ');
    h += `<div class="${cls}" data-p="${px}"><div class="b">${chip(1)}${brk(1)}</div><div class="p">${fmt(px)}</div><div class="s">${chip(-1)}${brk(-1)}</div>` +
      `<div class="v">${v ? `<i style="width:${Math.round(v / maxv * 100)}%"></i><span>${Math.round(v).toLocaleString()}</span>` : ''}</div></div>`;
  }
  box.innerHTML = h;
}
$('dom').addEventListener('pointerdown', e => {
  if (!S.st || e.button !== 0) return;
  const cx = e.target.closest('[data-cx]'); if (cx) { e.preventDefault(); return send('/api/cancel', {id: +cx.dataset.cx}); }
  const cell = e.target.closest('.b, .s'); if (!cell) return;
  const px = +cell.parentElement.dataset.p, last = S.st.price;
  e.preventDefault();
  if (cell.classList.contains('b')) placeOrder(1, px <= last ? 'limit' : 'stop', px);
  else placeOrder(-1, px >= last ? 'limit' : 'stop', px);
});
$('domCenter').onchange = () => drawDOM();

// ------------------------------------------------------------------ account manager
document.querySelectorAll('.amt').forEach(b => b.onclick = () => { if ($('bottom').classList.contains('collapsed') || S.amTab === b.dataset.t) setDock($('bottom').classList.contains('collapsed')); S.amTab = b.dataset.t; document.querySelectorAll('.amt').forEach(x => x.classList.toggle('on', x === b)); drawAM(true); });
// bottom dock: one slim bar, opens up when you want the tables (remembers how you left it)
function setDock(open) { $('bottom').classList.toggle('collapsed', !open); store.set('dock', open ? 'up' : 'down'); }
$('bCollapse').onclick = () => setDock($('bottom').classList.contains('collapsed'));
$('bottom').classList.toggle('collapsed', store.get('dock', 'down') !== 'up');
// order panel: floats over the chart, drag it by its tabs, close it, bring it back with O
const SIDE = store.get('side', {open: true, x: null, y: null});
function placeSide() {
  const sd = $('side'), m = $('main'); if (!window.FUTURA || innerWidth <= 760) { sd.style.left = sd.style.top = ''; return; }
  const W = m.clientWidth, H = m.clientHeight;
  if (SIDE.x == null) { sd.style.left = ''; sd.style.top = ''; sd.style.maxHeight = Math.max(120, H - 66) + 'px'; return; }
  const x = Math.max(48, Math.min(W - sd.offsetWidth - 8, SIDE.x)), y = Math.max(8, Math.min(H - 120, SIDE.y));
  sd.style.left = x + 'px'; sd.style.top = y + 'px'; sd.style.right = 'auto'; sd.style.maxHeight = Math.max(110, H - y - 8) + 'px';
}
// (named setPanel so it can't clash with setSide, the Buy/Sell picker: the clash made tapping Sell in the order panel still Buy)
function setPanel(open) { SIDE.open = open; store.set('side', SIDE); document.body.classList.toggle('noside', !open); $('bOrd').classList.toggle('on', open); if (open) placeSide(); }
$('sideX').onclick = e => { e.stopPropagation(); setPanel(false); };
$('bOrd').onclick = () => setPanel(!SIDE.open);
setPanel(SIDE.open !== false);
addEventListener('resize', placeSide);
try { new ResizeObserver(() => placeSide()).observe($('main')); } catch (_) {}
$('sideGrip').addEventListener('pointerdown', e => {
  if (!window.FUTURA || innerWidth <= 760 || e.target.closest('button')) return;
  const sd = $('side'), m = $('main').getBoundingClientRect(), r = sd.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
  sd.classList.add('dragging'); sd.setPointerCapture?.(e.pointerId);
  const mv = ev => { SIDE.x = ev.clientX - m.left - dx; SIDE.y = ev.clientY - m.top - dy; placeSide(); };
  const up = () => { sd.classList.remove('dragging'); store.set('side', SIDE); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
});
$('bCancelAll').onclick = () => send('/api/cancel', {id: 'all'});
$('bFlatAll').onclick = () => send('/api/flatten', {});
function drawSummary() {
  const st = S.st, a = st?.account || S.meta?.account; if (!a) return;
  const lucid = a.mode !== 'practice';
  const live = st && !st.done ? st.day_pnl : 0;
  const realizedNet = st ? st.realized - st.fees : 0;
  const c = (k, v, cls = '') => `<div class="c"><small>${k}</small><b class="${cls}">${v}</b></div>`;
  const prof = a.profit + live;
  if (window.FUTURA) {
    const room = a.balance + live - a.floor;
    $('amSum').innerHTML = c('equity', usd(a.balance + live)) + c('today', susd(live), pnlCls(live)) + c('open', susd(st?.position.upnl ?? 0), pnlCls(st?.position.upnl ?? 0)) +
      (lucid ? c('loss left', usd(600 + live), 600 + live < 150 ? 'neg' : '') + c('room', usd(room), room < 250 ? 'neg' : '') + c('status', st?.locked && a.status === 'Active' ? 'done today' : a.status.toLowerCase(), a.status === 'Failed' ? 'neg' : '') : '');
    $('acctName').textContent = 'practice';
    return;
  }
  let h = c('Account balance', usd(a.balance)) + c('Equity', usd(a.balance + live)) + c('Realized P&L', susd(realizedNet), pnlCls(realizedNet)) +
    c('Unrealized P&L', susd(st?.position.upnl ?? 0), pnlCls(st?.position.upnl ?? 0)) + c("Today's P&L", susd(live), pnlCls(live));
  if (lucid) {
    const room = a.balance + live - a.floor;
    h += c('Daily loss left', usd(600 + live), 600 + live < 150 ? 'neg' : '') + c('Trailing floor', usd(a.floor)) + c('Room to floor', usd(room), room < 250 ? 'neg' : '') +
      `<div class="c"><small>Profit target ${susd(prof)} of $1,700</small><div class="bar"><i style="width:${Math.max(0, Math.min(100, prof / 17))}%"></i></div></div>` +
      c('Best day share', a.consistency == null ? '—' : Math.round(a.consistency * 100) + '%', a.consistency > 0.5 ? 'neg' : '') +
      c('Status', st?.locked && a.status === 'Active' ? 'Done for today' : a.status, a.status === 'Failed' ? 'neg' : a.status === 'Passed' ? 'pos-p' : '');
  } else h += c('Mode', 'Practice, no rules');
  $('amSum').innerHTML = h;
  const chip = $('acctChip');
  $('acctName').textContent = lucid ? (window.FUTURA ? `Practice · Lucid rules${a.status === 'Active' ? '' : ' · ' + a.status}` : `LucidFlex 25K · ${a.status === 'Active' ? 'Eval' : a.status}`) : 'Practice account';
  chip.classList.toggle('fail', a.status === 'Failed'); chip.classList.toggle('lock', !!st?.locked && a.status === 'Active');
}
let amHtml = '';
function drawAM(force) {
  const st = S.st; if (!st) return;
  const off = st.offset, tm = t => hm(t + off, true);
  const p = st.position, q = Math.abs(p.qty), side = Math.sign(p.qty);
  $('nPos').textContent = q ? 1 : 0; $('nOrd').textContent = st.orders.length; $('nFill').textContent = st.fills.length; $('nTr').textContent = st.trades.length;
  let h = '';
  if (S.amTab === 'pos') {
    h = q ? `<table class="tbl"><thead><tr><th>Symbol</th><th>Side</th><th class="num">Qty</th><th class="num">Avg fill</th><th class="num">Last</th><th class="num">Take profit</th><th class="num">Stop loss</th><th class="num">Unrealized P&L</th><th class="num">Ticks</th><th></th></tr></thead><tbody>
      <tr><td><b>MNQ1!</b></td><td class="${side > 0 ? 'side-b' : 'side-s'}">${side > 0 ? 'Long' : 'Short'}</td><td class="num">${q}</td><td class="num">${fmt(p.avg)}</td><td class="num">${fmt(st.price)}</td>
      <td class="num">${st.brackets.tp != null ? fmt(st.brackets.tp) : '—'}</td><td class="num">${st.brackets.sl != null ? fmt(st.brackets.sl) : '—'}</td>
      <td class="num ${pnlCls(p.upnl)}">${susd(p.upnl)}</td><td class="num ${pnlCls(p.upnl)}">${Math.round((st.price - p.avg) * side / TICK)}</td>
      <td class="act">${q > 1 ? '<button data-a="close1">Close 1</button>' : ''}<button data-a="be">Stop to BE</button><button data-a="rev">Reverse</button><button data-a="close">Close</button></td></tr></tbody></table>`
      : `<div class="empty">${window.FUTURA ? 'flat' : 'No open position. Use the order panel, the BUY / SELL buttons on the chart, the + beside the price scale, or right click the chart.'}</div>`;
  } else if (S.amTab === 'ord') {
    h = st.orders.length ? `<table class="tbl"><thead><tr><th>Symbol</th><th>Side</th><th>Type</th><th class="num">Qty</th><th class="num">Price</th><th class="num">Take profit</th><th class="num">Stop loss</th><th>Status</th><th>Placed</th><th></th></tr></thead><tbody>` +
      st.orders.map(o => `<tr><td><b>MNQ1!</b></td><td class="${o.side > 0 ? 'side-b' : 'side-s'}">${o.side > 0 ? 'Buy' : 'Sell'}</td><td>${o.type === 'limit' ? 'Limit' : 'Stop'}</td><td class="num">${o.qty}</td><td class="num">${fmt(o.price)}</td>
        <td class="num">${o.bracket === 'orb' ? 'ORB+' : o.tp != null ? fmt(o.tp) : '—'}</td><td class="num">${o.bracket === 'orb' ? 'ORB+' : o.sl != null ? fmt(o.sl) : '—'}</td><td>Working</td><td>${tm(o.placed_ts)}</td>
        <td class="act"><button data-a="q-" data-id="${o.id}" data-q="${o.qty}">−1</button><button data-a="q+" data-id="${o.id}" data-q="${o.qty}">+1</button><button class="x" data-a="cx" data-id="${o.id}" title="Cancel">×</button></td></tr>`).join('') + '</tbody></table>'
      : '<div class="empty">No working orders.</div>';
  } else if (S.amTab === 'fill') {
    h = st.fills.length ? `<table class="tbl"><thead><tr><th>Time</th><th>Symbol</th><th>Side</th><th class="num">Qty</th><th class="num">Price</th><th>Type</th></tr></thead><tbody>` +
      [...st.fills].reverse().map(f => `<tr><td>${tm(f.ts)}</td><td>MNQ1!</td><td class="${f.side > 0 ? 'side-b' : 'side-s'}">${f.side > 0 ? 'Buy' : 'Sell'}</td><td class="num">${f.qty}</td><td class="num">${fmt(f.px)}</td><td>${esc(f.why)}</td></tr>`).join('') + '</tbody></table>'
      : '<div class="empty">No executions yet.</div>';
  } else {
    h = st.trades.length ? `<table class="tbl"><thead><tr><th>#</th><th>Side</th><th class="num">Max qty</th><th>Entry time</th><th class="num">Entry</th><th>Exit time</th><th class="num">Exit</th><th>Exit by</th><th class="num">Net P&L</th></tr></thead><tbody>` +
      st.trades.map((t, i) => `<tr><td>${i + 1}</td><td class="${t.side > 0 ? 'side-b' : 'side-s'}">${t.side > 0 ? 'Long' : 'Short'}</td><td class="num">${t.max_qty}</td><td>${tm(t.entry_ts)}</td><td class="num">${fmt(t.entry)}</td>
        <td>${t.exit_ts ? tm(t.exit_ts) : 'open'}</td><td class="num">${t.exit != null ? fmt(t.exit) : '—'}</td><td>${esc(t.why || '')}</td><td class="num ${pnlCls(t.pnl - t.fees)}">${t.exit_ts ? susd(t.pnl - t.fees) : '—'}</td></tr>`).join('') + '</tbody></table>'
      : '<div class="empty">No trades yet today.</div>';
  }
  if (force || h !== amHtml) { $('amBody').innerHTML = h; amHtml = h; }
}
$('amBody').addEventListener('pointerdown', e => {
  const b = e.target.closest('button[data-a]'); if (!b) return; e.preventDefault();
  const a = b.dataset.a, p = S.st.position;
  if (a === 'close') send('/api/close', {}); else if (a === 'close1') send('/api/close', {qty: 1});
  else if (a === 'rev') send('/api/reverse', {}); else if (a === 'be') send('/api/modify', {sl: snap(p.avg + Math.sign(p.qty) * 0)});
  else if (a === 'cx') send('/api/cancel', {id: +b.dataset.id});
  else if (a === 'q-') send('/api/order/modify', {id: +b.dataset.id, qty: Math.max(1, +b.dataset.q - 1)});
  else if (a === 'q+') send('/api/order/modify', {id: +b.dataset.id, qty: +b.dataset.q + 1});
});

// ------------------------------------------------------------------ notifications and sound
function toast(title, msg, kind = '', ms = 3200) {
  const t = document.createElement('div'); t.className = 'toast ' + kind;
  t.innerHTML = `<b>${esc(title)}</b><span>${esc(msg)}</span>`;
  const box = $('toasts'); box.appendChild(t);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms);
}
let actx;
function ding(up) {
  if (!S.meta?.settings?.sounds) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'sine'; o.frequency.value = up ? 880 : 660;
    g.gain.setValueAtTime(0.0001, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.12, actx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.22);
    o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.25);
  } catch {}
}

// ------------------------------------------------------------------ apply a state from the engine
async function send(path, body, after) {
  const st = await api(path, body);
  apply(st);
  if (after) after();
  return st;
}
function apply(st) {
  if (!st) return;
  if (st.error) { toast('Error', st.error, 'bad'); return; }
  if (st.result && !st.result.ok) toast('Order rejected', st.result.msg, 'bad');
  if (st.full) {
    S.b1 = []; S.fillsN = -1; S.marksN = -1; S.lvKey = null; vwPool.clear(); lvPool.clear(); S.hlines = [];
    for (const k of Object.keys(PL)) { candles.removePriceLine(PL[k].line); delete PL[k]; }
  }
  for (const b of st.bars || []) {
    const L = S.b1[S.b1.length - 1];
    if (L && L[0] === b[0]) S.b1[S.b1.length - 1] = b; else if (!L || b[0] > L[0]) S.b1.push(b);
  }
  for (const e of st.events || []) {
    if (e.type === 'fill') {
      const closing = e.pnl !== 0;
      toast('Order executed', `${e.side > 0 ? 'Bought' : 'Sold'} ${e.qty} MNQ1! @ ${fmt(e.px)} · ${e.why}${closing ? `  ·  ${susd(e.pnl)}` : ''}`, e.side > 0 ? '' : 'bad');
      ding(e.side > 0);
    } else if (e.type === 'placed') toast('Order placed', 'Working on the chart. Drag it to move, × to cancel.', '', 2200);
    else if (e.type === 'alert') toast('Risk', e.msg, 'warn', 6000);
  }
  const prevDone = S.st?.done;
  S.st = st; S.live = st.live;
  if (S.touching && !st.full) S.chartDirty = true;   // finger on the chart: keep it still, catch up when you let go
  else if (SMALL && !st.full && st.bars?.length && S.base.length && !S.chartDirty && performance.now() - (S.rebuiltAt || 0) < 12000) { fastAppend(); drawLevels(); drawMarkers(); }
  else if (st.full || (st.bars && st.bars.length) || !S.base.length || S.chartDirty) { S.chartDirty = false; rebuild(); } else { updateLive(); drawLevels(); drawMarkers(); }
  if (st.full) { resetView(); delete $('oprice').dataset.touched; $('oprice').value = ''; S.tl0 = st.sim; tlKey = null; }
  $('clk').textContent = st.clock;
  $('dateChip').textContent = st.date ? niceDate(st) : `${st.weekday} · date hidden`;
  if (!SMALL || shown('panel')) drawPanel();
  if (!SMALL || shown('side')) drawTicket();
  drawSummary();
  if (!SMALL || shown('bottom')) drawAM();
  drawLegend();
  if (!S.touching) drawLabels();
  if (!SMALL || shown('pane-dom')) drawDOM();
  if (S.dirtyProfile++ % (SMALL ? 60 : 20) === 0) buildProfile();
  if (st.done) { pause(); if (!prevDone && st.report) showReport(st.report); }
}
S.dirtyProfile = 0;
function niceDate(st) { const [y, m, d] = st.date.split('-').map(Number); return `${st.weekday}, ${MON[m - 1]} ${d}, ${y}`; }

// ------------------------------------------------------------------ playback: real time, ticking candles
const SPEEDS = [1, 2, 3, 5, 10, 20, 30, 60, 120, 300, 600];
function setSpeed(v) {
  S.speed = v; store.set('speed', v); $('speedTxt').textContent = v + 'x';
  $('speedMenu').innerHTML = SPEEDS.map(s => `<button class="${s === v ? 'on' : ''}" data-s="${s}">${s}x<span class="k">${s === 1 ? 'real time' : s === 60 ? '1 bar / sec' : ''}</span></button>`).join('');
}
$('bSpeed').onclick = () => { $('speedMenu').hidden = !$('speedMenu').hidden; };
$('bTf').onclick = () => { drawTfMenu(); $('tfMenu').hidden = !$('tfMenu').hidden; };
$('tfMenu').onclick = e => { const b = e.target.closest('button'); if (b) { setTf(+b.dataset.tf); $('tfMenu').hidden = true; } };
$('speedMenu').onclick = e => { const b = e.target.closest('button'); if (b) { setSpeed(+b.dataset.s); $('speedMenu').hidden = true; } };
function play() { if (!S.st || S.st.done) return; S.playing = true; lastWall = Date.now(); $('bPlay').classList.add('playing'); $('playIcon').setAttribute('d', 'M9 7h3.5v14H9zM15.5 7H19v14h-3.5z'); }
function pause() { S.playing = false; $('bPlay').classList.remove('playing'); $('playIcon').setAttribute('d', 'M10 7.5v13l10-6.5z'); }
$('bPlay').onclick = () => S.playing ? pause() : play();
$('bStep').onclick = () => { pause(); send('/api/step', {n: 1}); };
document.querySelectorAll('.jump .tb').forEach(b => b.onclick = () => { pause(); send('/api/jump', {hhmm: +b.dataset.j}); });
$('bEnd').onclick = () => { pause(); send('/api/end', {}); };
let lastWall = 0, waiting = false;
function tweenFrame(now) {
  const w = S.tw; if (!w) return;
  const k = Math.min(1, (now - w.t0) / 140), e = 1 - Math.pow(1 - k, 3), v = w.from + (w.bar.close - w.from) * e;
  S.twv = v;
  candles.update({time: w.bar.time, open: w.bar.open, high: Math.max(w.bar.high, v), low: Math.min(w.bar.low, v), close: k >= 1 ? w.bar.close : snapish(v)});
  if (k >= 1) S.tw = null;
}
const snapish = v => Math.round(v * 100) / 100;
function renderPulse() {
  const el = $('pulse'); if (!el) return;
  if (!S.st || S.st.done || !S.disp) { el.hidden = true; return; }
  const x = chart.timeScale().timeToCoordinate(S.disp.time), y = candles.priceToCoordinate(S.twv ?? S.st.price);
  if (x == null || y == null) { el.hidden = true; return; }
  el.hidden = false; el.style.transform = `translate(${x}px, ${y}px)`;
  el.classList.toggle('dn', S.disp.close < S.disp.open);
}
const TL_MARKS = [[1080, '6p'], [1200, 'Asia'], [120, 'London'], [570, '9:30'], [630, '10:30'], [690, '11:30'], [835, '1:55']];
const tod = t => ((t % 86400) + 86400) % 86400;
function tlRange() {
  if (!S.tl0) return null;
  const t0 = S.tl0, base = Math.floor(t0 / 86400) * 86400, t1 = tod(t0) >= 960 * 60 ? base + 86400 + 960 * 60 : base + 960 * 60;
  return [t0, t1];
}
function tlTime(t) { const m = Math.floor(tod(t) / 60), h = Math.floor(m / 60) % 24, mm = m % 60; return `${h % 12 || 12}:${String(mm).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`; }
let tlKey = null;
function renderTimeline() {
  const el = $('timeline'); if (!el) return;
  const r = tlRange(); if (!r || !S.st) { el.hidden = true; return; }
  el.hidden = false;
  const [t0, t1] = r, W = el.querySelector('.tl-track').clientWidth || 1, f = t => Math.max(0, Math.min(1, (t - t0) / (t1 - t0)));
  const key = t0 + ':' + W;
  if (key !== tlKey) {
    tlKey = key;
    const marks = [];
    for (const [m, lab] of TL_MARKS) for (const day of [Math.floor(t1 / 86400) * 86400 - 86400, Math.floor(t1 / 86400) * 86400]) {
      const t = day + m * 60; if (t > t0 && t < t1) marks.push(`<span class="tl-m${/^\d/.test(lab) ? ' k' : ''}" style="left:${f(t) * 100}%"><i></i><em>${lab}</em></span>`);
    }
    el.querySelector('.tl-marks').innerHTML = marks.join('');
  }
  const p = f(S.st.sim) * 100;
  el.querySelector('.tl-fill').style.width = p + '%';
  const h = el.querySelector('.tl-head'); h.style.left = p + '%'; h.querySelector('b').textContent = tlTime(S.st.sim);
}
let viewKey = '', slowAt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (!S.st || document.hidden) return;
  tweenFrame(now);
  const lr = chart.timeScale().getVisibleLogicalRange(), y = candles.priceToCoordinate(S.twv ?? S.st.price ?? 0);
  const k = (lr ? lr.from.toFixed(2) + ':' + lr.to.toFixed(2) : '') + ':' + (y == null ? '' : y.toFixed(1)) + ':' + S.st.clock + ':' + (S.st.orders?.length || 0) + ':' + (S.st.position?.qty || 0) + ':' + (S.drag ? 1 : 0) + ':' + chart.timeScale().width();
  if (k !== viewKey) { viewKey = k; renderLines(); if (window.FUTURA) renderPulse(); }
  if (now - slowAt > (SMALL ? 250 : 0)) { slowAt = now; renderCountdown(); if (window.FUTURA) renderTimeline(); }
}
requestAnimationFrame(frame);
// the replay clock runs on wall time, like a real market: it keeps going on other tabs, behind other
// windows and while the screen sleeps, and catches up exactly (fills and stops included) when you look again
function drive() {
  const now = Date.now();
  if (!S.playing || waiting || !S.st || S.st.done) { if (!S.playing) lastWall = now; return; }
  const el = now - lastWall;
  if (el < (SMALL ? 220 : 80)) return;
  lastWall = now; waiting = true;
  api('/api/advance', {dt: el / 1000 * S.speed}).then(apply).finally(() => { waiting = false; });
}
setInterval(drive, 100);

function resetView() {
  chart.priceScale('right').applyOptions({autoScale: true});
  chart.timeScale().resetTimeScale(); chart.timeScale().scrollToRealTime();
}
// ------------------------------------------------------------------ timeframe
document.querySelectorAll('#tfs .tb').forEach(b => b.onclick = () => setTf(+b.dataset.tf));
const TFS = [1, 2, 3, 5, 10, 15, 30, 60, 240];
const tfName = tf => tf % 60 === 0 ? tf / 60 + 'h' : tf + 'm';
function drawTfMenu() {
  $('tfMenu').innerHTML = TFS.map(t => `<button class="${t === S.tf ? 'on' : ''}" data-tf="${t}">${tfName(t)}<span class="k">${t}</span></button>`).join('') +
    '<hr><div class="mi k2">or just type the minutes</div>';
}
function setTf(tf) {
  tf = Math.round(+tf);
  if (!(tf >= 1 && tf <= 1440)) return;
  S.tf = tf; store.set('tf', tf);
  document.querySelectorAll('#tfs .tb').forEach(x => x.classList.toggle('on', +x.dataset.tf === tf));
  if ($('tfTxt')) { $('tfTxt').textContent = tfName(tf); drawTfMenu(); }
  $('wmTf').textContent = tf; $('lgTf').textContent = tf;
  vwPool.clear(); lvPool.clear(); rebuild(); chart.timeScale().scrollToRealTime(); drawPanel(); drawLabels(); drawLegend();
}

// ------------------------------------------------------------------ new day
let startSel = '0900';
document.querySelectorAll('#starts button').forEach(b => b.onclick = () => { startSel = b.dataset.s; document.querySelectorAll('#starts button').forEach(x => x.classList.toggle('on', x === b)); });
$('bNew').onclick = () => { pause(); $('dNew').showModal(); };
$('newCancel').onclick = () => $('dNew').close();
$('pickDate').onfocus = () => { document.querySelector('input[name=pm][value=date]').checked = true; };
$('fNew').onsubmit = async e => {
  e.preventDefault();
  const mode = document.querySelector('input[name=pm]:checked').value;
  const body = {mode, start: startSel}; if (mode === 'date') body.date = $('pickDate').value;
  $('dNew').close(); await startDay(body);
};
async function startDay(body) {
  S.lastNew = body; pause();
  if (window.FuturaTravel) {
    const p = api('/api/new', body);
    $('chartArea').classList.remove('arrive'); $('chartArea').classList.add('leave');
    await window.FuturaTravel({start: body.start, date: body.mode === 'date' ? body.date : null});
    const st = await p; S.tl0 = null; apply(st);
    $('chartArea').classList.remove('leave'); void $('chartArea').offsetWidth; $('chartArea').classList.add('arrive');
    return;
  }
  toast('Bar replay', 'Loading a day…', '', 1200); apply(await api('/api/new', body));
}
if ($('timeline')) {
  const tr = $('timeline').querySelector('.tl-track'), tip = $('timeline').querySelector('.tl-tip');
  const at = e => { const r = tlRange(), b = tr.getBoundingClientRect(); if (!r) return null; return r[0] + Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * (r[1] - r[0]); };
  tr.addEventListener('pointermove', e => { const t = at(e); if (t == null) return; const b = tr.getBoundingClientRect(); tip.hidden = false; tip.style.left = (e.clientX - b.left) + 'px'; tip.textContent = (t > S.st.sim ? 'travel to ' : '') + tlTime(t); tip.classList.toggle('past', t <= S.st.sim); });
  tr.addEventListener('pointerleave', () => { tip.hidden = true; });
  tr.addEventListener('click', e => { const t = at(e); if (t == null || !S.st || S.st.done) return; if (t <= S.st.sim + 5) return toast('Replay', 'You can only travel forward in a replay', 'warn', 1800); pause(); window.FUTURA_SOUND?.tick?.(0.05); send('/api/advance', {dt: t - S.st.sim}); });
}

// ------------------------------------------------------------------ report, journal
function showReport(r) {
  if (!r) return;
  const st = S.st;
  $('rDate').textContent = st.date ? niceDate(st) : '';
  $('rVerdict').textContent = r.verdict;
  const b = $('rBadge'); b.textContent = r.followed ? 'Followed the rules' : 'Broke a rule'; b.className = `badge ${r.followed ? 'ok' : 'no'}`;
  const rule = r.rule;
  $('rRule').innerHTML = `<div class="big">${esc(r.answer)}</div>` + (rule ? `<dl>
      <dt>Entry</dt><dd>${fmt(rule.entry)}</dd><dt>Stop</dt><dd>${fmt(rule.stop)}</dd><dt>Target</dt><dd>${fmt(rule.target)}</dd>
      <dt>Exit</dt><dd>${fmt(rule.exit)} · ${esc(rule.why)}</dd><dt>Result, ${rule.qty} MNQ</dt><dd class="${pnlCls(rule.pnl)}">${susd(rule.pnl)}</dd></dl>` : '<dl><dt>Result</dt><dd>No trade</dd></dl>');
  const tm = x => hm(x + st.offset);
  $('rYou').innerHTML = `<div class="big ${pnlCls(r.your_pnl)}">${susd(r.your_pnl)}</div><dl>` +
    (r.trades.length ? r.trades.map((t, i) => `<dt>${i + 1}. ${t.side > 0 ? 'Long' : 'Short'} ${t.max_qty} · ${tm(t.entry_ts)}</dt><dd>${fmt(t.entry)} → ${fmt(t.exit)} · ${susd(t.pnl - t.fees)}</dd>`).join('') : '<dt>Trades</dt><dd>None</dd>') + '</dl>';
  $('rNotes').innerHTML = (r.notes || []).map(n => `<li>${esc(n)}</li>`).join('');
  $('dReport').showModal();
}
$('rReview').onclick = () => $('dReport').close();
$('rSame').onclick = async () => { $('dReport').close(); const d = S.st?.date; if (d) await startDay({mode: 'date', date: d, start: S.lastNew?.start || '0900'}); };
$('rNext').onclick = async () => { $('dReport').close(); await startDay({mode: 'random', start: S.lastNew?.start || '0900'}); };
$('bJournal').onclick = async () => {
  pause(); const j = await api('/api/journal');
  $('jTiles').innerHTML = [['Days replayed', j.days], ['Followed the rules', j.follow_pct == null ? '—' : j.follow_pct + '%'],
    ['Your P&L', susd(j.pnl)], ['ORB+ P&L same days', susd(j.rule_pnl)]].map(([k, v]) => `<div class="tile"><small>${k}</small><b>${esc(v)}</b></div>`).join('');
  $('jRows').innerHTML = j.recent.map(x => `<tr><td>${esc(x.date)}</td><td>${esc(x.orb)}</td><td>${esc(x.verdict)}</td><td class="num ${pnlCls(x.pnl)}">${susd(x.pnl)}</td><td class="num">${x.rule_pnl == null ? '—' : susd(x.rule_pnl)}</td></tr>`).join('')
    || '<tr><td colspan="5" class="empty">No days yet. Finish a day and it lands here.</td></tr>';
  $('dJournal').showModal();
};
$('jClose').onclick = () => $('dJournal').close();

// ------------------------------------------------------------------ indicators dialog
const IND = [['vol', 'Volume', () => T.vUp], ['ny', 'VWAP · New York session', () => T.ny], ['lon', 'VWAP · London session', () => T.lon], ['asia', 'VWAP · Asia session', () => T.asia],
  ['or', 'Opening range (9:30 to 10:30)', () => T.or], ['on', 'Overnight high / low', () => T.on], ['sig', 'ORB+ signals', () => T.up], ['panel', 'ORB+ status table', () => T.txt]];
$('bInd').onclick = () => {
  $('indList').innerHTML = IND.map(([k, n, c]) => `<label><input type="checkbox" data-k="${k}" ${S.ind[k] ? 'checked' : ''}><span class="sw" style="background:${c()}"></span>${n}</label>`).join('');
  $('dInd').showModal();
};
$('indList').onchange = e => { const k = e.target.dataset.k; if (k) toggleInd(k, e.target.checked); };
$('indClose').onclick = () => $('dInd').close();

// ------------------------------------------------------------------ settings
$('bSettings').onclick = () => {
  pause(); const s = S.meta.settings;
  $('sTheme').value = store.get('theme', s.theme || 'mine'); $('sSounds').checked = !!s.sounds; $('sBlind').checked = s.blind;
  $('sMode').value = s.account_mode; $('sQty').value = s.default_qty; $('sFee').value = s.fee_per_side; $('sSlip').value = s.slippage_ticks;
  $('sMSlip').value = s.market_slip_ticks; $('sLim').value = s.limit_fill; $('sCap').value = s.stop_cap_usd; $('sCapMode').value = s.stop_cap_mode; $('sR').value = s.target_r;
  $('sFlat').checked = s.auto_flat_1355; $('sReset').textContent = 'Reset eval account'; delete $('sReset').dataset.arm;
  $('dSettings').showModal();
};
$('sTheme').onchange = e => applyTheme(e.target.value);
$('sClose').onclick = () => { applyTheme(S.meta.settings.theme || store.get('theme', 'mine')); $('dSettings').close(); };
$('sSave').onclick = async () => {
  S.meta = await api('/api/settings', {theme: $('sTheme').value, sounds: $('sSounds').checked, blind: $('sBlind').checked, account_mode: $('sMode').value,
    default_qty: +$('sQty').value, fee_per_side: +$('sFee').value, slippage_ticks: +$('sSlip').value, market_slip_ticks: +$('sMSlip').value,
    limit_fill: $('sLim').value, stop_cap_usd: +$('sCap').value, stop_cap_mode: $('sCapMode').value, target_r: +$('sR').value, auto_flat_1355: $('sFlat').checked});
  $('qty').value = S.meta.settings.default_qty; $('dSettings').close(); drawSummary(); drawTicket(); toast('Settings', 'Saved', 'ok', 1500);
  if (S.st) apply(await api('/api/state', {}));
};
$('sReset').onclick = async () => {
  const b = $('sReset');
  if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = 'Click again to reset'; return; }
  S.meta = await api('/api/account/reset', {}); b.textContent = 'Account reset'; delete b.dataset.arm; drawSummary();
};

// ------------------------------------------------------------------ full screen replay
function setFull(on) {
  on = on ?? !document.body.classList.contains('fs');
  if (on === document.body.classList.contains('fs')) return;
  document.body.classList.toggle('fs', on);
  $('fullIcon').setAttribute('d', on ? 'M11 6v5H6M22 11h-5V6M17 22v-5h5M6 17h5v5' : 'M6 11V6h5M17 6h5v5M22 17v5h-5M11 22H6v-5');
  if (window.FUTURA_PY) {
    // never fight macOS: only take the window full screen if it isn't already, and only undo what we did
    const nativeFull = () => Math.abs(innerHeight - screen.height) < 4 && Math.abs(innerWidth - screen.width) < 4;
    if (on && !nativeFull()) { S.fsNative = true; fetch('/api/futura/fullscreen', {method: 'POST', body: '{}'}).catch(() => {}); }
    else if (!on && S.fsNative && nativeFull()) { S.fsNative = false; fetch('/api/futura/fullscreen', {method: 'POST', body: '{}'}).catch(() => {}); }
    else if (!on) S.fsNative = false;
  }
  else { try { on ? document.documentElement.requestFullscreen?.() : (document.fullscreenElement && document.exitFullscreen()); } catch (_) {} }
  setTimeout(() => { try { chart.applyOptions({}); } catch (_) {} window.dispatchEvent(new Event('resize')); }, 380);
}
$('bFull').onclick = () => setFull();
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('fs') && !window.FUTURA_PY) { document.body.classList.remove('fs'); $('fullIcon').setAttribute('d', 'M6 11V6h5M17 6h5v5M22 17v5h-5M11 22H6v-5'); } });

// ------------------------------------------------------------------ keyboard (TradingView style: type 1, 5 or 15 to change the timeframe)
let tfBuf = '', tfTimer;
function tfShow(v) { const box = $('tfType'); if (!box) return; box.hidden = !v; $('tfTypeV').textContent = v; }
function tfCommit() { clearTimeout(tfTimer); const v = +tfBuf; tfBuf = ''; tfShow(''); if (v) setTf(v); }
$('chartArea').addEventListener('pointerdown', () => { const x = document.activeElement; if (x && x.matches && x.matches('input,select,textarea')) x.blur(); }, true);
window.addEventListener('keydown', e => {
  if (window.FUTURA && !document.body.classList.contains('v-replay')) return;
  // a hidden input (like the login box after unlocking) must not swallow chart keys
  const fx = document.getElementById('fx');
  if (window.FUTURA && fx && !fx.classList.contains('gone')) return;   // locked: keys belong to the password box
  if ((e.target.matches('input,select,textarea') && !e.target.closest('#fx')) || document.querySelector('dialog[open]')) return;
  const k = e.key.toLowerCase();
  if (/^[0-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    tfBuf = (tfBuf + e.key).slice(-4); clearTimeout(tfTimer); tfShow(tfBuf);
    tfTimer = setTimeout(tfCommit, 1100); return;
  }
  if (e.key === 'Escape' && tfBuf) { clearTimeout(tfTimer); tfBuf = ''; tfShow(''); return; }
  if (e.key === 'Backspace' && tfBuf) { e.preventDefault(); tfBuf = tfBuf.slice(0, -1); clearTimeout(tfTimer); tfShow(tfBuf); if (tfBuf) tfTimer = setTimeout(tfCommit, 1100); return; }
  if (e.key === 'Escape' && document.body.classList.contains('fs')) { setFull(false); return; }
  if (e.key === 'Enter' && tfBuf) { e.preventDefault(); tfCommit(); return; }
  if (k === ' ') { e.preventDefault(); S.playing ? pause() : play(); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); pause(); send('/api/step', {n: e.shiftKey ? 1 : 1}); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); const i = SPEEDS.indexOf(S.speed); setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, i + 1)]); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); const i = SPEEDS.indexOf(S.speed); setSpeed(SPEEDS[Math.max(0, i - 1)]); }
  else if (e.altKey && (k === 'h' || e.code === 'KeyH')) { e.preventDefault(); setTool('hline'); }
  else if (e.altKey && (k === 'r' || e.code === 'KeyR')) { e.preventDefault(); resetView(); }
  else if (e.metaKey || e.ctrlKey || e.altKey) return;
  else if (k === 'b') placeOrder(1, 'market'); else if (k === 's') placeOrder(-1, 'market');
  else if (k === 'f') send('/api/flatten', {}); else if (k === 'r') send('/api/reverse', {});
  else if (k === 'n') $('bNew').click();
  else if (k === 'o') setPanel(!SIDE.open);
  else if (e.key === 'Escape') { hideCtx(); setTool('cross'); }
});

// ------------------------------------------------------------------ phone
const PHONE = window.matchMedia('(max-width: 760px)').matches;
if (PHONE) {
  document.body.classList.add('phone');
  chart.applyOptions({handleScroll: {mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: true},
    handleScale: {axisPressedMouseMove: {time: true, price: true}, axisDoubleClickReset: {time: true, price: true}, mouseWheel: true, pinch: true},
    kineticScroll: {touch: true, mouse: false}, rightPriceScale: {minimumWidth: 50, scaleMargins: {top: .12, bottom: .08}}, timeScale: {rightOffset: 5, barSpacing: 10, minBarSpacing: 2},
    crosshair: {mode: LC.CrosshairMode ? LC.CrosshairMode.Normal : 0}});
  // while a finger is down the chart holds still (no new candles pushing it around); it catches up when you let go
  let fingers = 0;
  const down = e => { if (e.pointerType === 'touch') { fingers++; S.touching = true; } };
  const up = e => { if (e.pointerType !== 'touch') return; fingers = Math.max(0, fingers - 1); if (!fingers) { S.touching = false; if (S.chartDirty) { S.chartDirty = false; rebuild(); drawLabels(); } } };
  area.addEventListener('pointerdown', down, true);
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => addEventListener(ev, up, true));
  const strip = document.createElement('div'); strip.id = 'mpanel';
  $('chartArea').after(strip); strip.appendChild($('panel'));
  let lp = null;
  area.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch' || e.target.closest('.tl, #qt, #ctx, #lgToggle')) return;
    const x0 = e.clientX, y0 = e.clientY;
    lp = {x0, y0, timer: setTimeout(() => {
      lp = null; if (!S.st) return;
      const r = area.getBoundingClientRect(), p = yToPrice(y0);
      if (navigator.vibrate) navigator.vibrate(12);
      showCtx(Math.max(4, x0 - r.left - 120), y0 - r.top + 8, orderMenuItems(p) + '<hr>' +
        `<button data-a="hl" data-p="${p}">Horizontal line at ${fmt(p)}</button><button data-a="reset">Reset chart view</button>`);
    }, 520)};
  });
  area.addEventListener('pointermove', e => { if (lp && Math.hypot(e.clientX - lp.x0, e.clientY - lp.y0) > 10) { clearTimeout(lp.timer); lp = null; } });
  ['pointerup', 'pointercancel'].forEach(ev => area.addEventListener(ev, () => { if (lp) { clearTimeout(lp.timer); lp = null; } }));
}

// ------------------------------------------------------------------ boot
const replayBoot = async () => {
  applyTheme(window.FUTURA ? 'fog' : store.get('theme', 'mine'));
  setSpeed(S.speed); setBrk(S.brk); setTf(S.tf);
  S.meta = await api('/api/meta');
  if (!window.FUTURA && S.meta.settings.theme && S.meta.settings.theme !== store.get('theme', null)) applyTheme(S.meta.settings.theme);
  $('qty').value = S.meta.settings.default_qty;
  $('newSub').textContent = `${S.meta.days.toLocaleString()} real MNQ sessions, ${S.meta.first} to ${S.meta.last}. The date stays hidden until the day is graded.`;
  $('pickDate').min = S.meta.first; $('pickDate').max = S.meta.last;
  drawSummary(); drawLegend();
  $('dNew').showModal();
};
let booted = false;
window.ReplayBoot = () => { if (!booted) { booted = true; replayBoot(); } else chart.timeScale().applyOptions({}); };
window.ReplayPause = () => pause();
// the phone layout (phone.js) drives the replay through these
window.ReplayAPI = {chart, S, placeOrder, send, api, play, pause, setSpeed, SPEEDS, setTf, resetView, qty, fmt, usd, susd, drawTicket};
window.ReplayLive = () => ({playing: S.playing, clock: S.st?.clock || '', pnl: S.st && !S.st.done ? S.st.day_pnl : null, qty: S.st?.position?.qty || 0});
window.ReplayMeta = async () => { S.meta = await api('/api/meta', {}); drawSummary(); };
if (!window.FUTURA) window.ReplayBoot();
}
