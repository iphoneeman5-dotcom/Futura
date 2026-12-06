// ORB Replay engine, phone edition. Same rules and fills as the Mac app (engine.py), running in the browser.
// Answers the same /api/... calls the Mac app's server does, so the screen code is shared.
(function () {
'use strict';
const TICK = 0.25, PV = 2;
const DEFAULT_SETTINGS = {
  fee_per_side: 1.24, slippage_ticks: 1, market_slip_ticks: 0, theme: window.FUTURA ? 'fog' : 'mine', sounds: true, limit_fill: 'through',
  stop_cap_usd: 150.0, stop_cap_mode: 'per_contract', target_r: 2.0, default_qty: 2, max_contracts: 5, blind: true, auto_flat_1355: false,
  account_mode: 'lucid25k', use_overnight_rule: false, use_trend: true, use_gap: true, skip_fed: true,
};
const LUCID = {start: 25000, target: 1700, mll: 1000, lock_at: 1100, lock_floor: 100, dll: 600, consistency: 0.5, max_micros: 20};   // LucidFlex 25K: 2 minis or 20 micros max
const rtick = x => Math.round(x / TICK) * TICK;
const r2 = x => Math.round(x * 100) / 100;
const barPath = (o, h, l, c) => (h - o) <= (o - l) ? [o, h, l, c] : [o, l, h, c];
// storage: Futura plugs in its synced store (window.FUTURA_STORE); otherwise this device's localStorage
const LS = {
  get(k, d) { if (window.FUTURA_STORE) return window.FUTURA_STORE.get(k, d); try { const v = localStorage.getItem('orbm.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { if (window.FUTURA_STORE) return window.FUTURA_STORE.set(k, v); try { localStorage.setItem('orbm.' + k, JSON.stringify(v)); } catch {} },
};
const now = () => Date.now() / 1000;

// New York clock: US daylight saving (second Sunday of March to first Sunday of November, 2 AM local)
function nthSunday(y, m, n) { const first = new Date(Date.UTC(y, m, 1)).getUTCDay(); return 1 + ((7 - first) % 7) + 7 * (n - 1); }
const dstCache = {};
function etOffset(ts) {
  const y = new Date(ts * 1000).getUTCFullYear();
  let r = dstCache[y];
  if (!r) r = dstCache[y] = [Date.UTC(y, 2, nthSunday(y, 2, 2), 7) / 1000, Date.UTC(y, 10, nthSunday(y, 10, 1), 6) / 1000];
  return ts >= r[0] && ts < r[1] ? -14400 : -18000;
}

// small fast seeded random (same role as random.Random(seed) in the Mac engine)
function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// ------------------------------------------------------------------ data
const BASE = (window.ORB_DATA_BASE || 'data/');
const monthCache = new Map();
async function loadMonth(key) {
  if (monthCache.has(key)) return monthCache.get(key);
  const p = fetch(BASE + key + '.txt').then(r => { if (!r.ok) throw new Error('data ' + key); return r.text(); }).then(b64 => {
    const bin = atob(b64.trim()), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const dv = new DataView(u8.buffer);
    let t = dv.getInt32(0, true), pc = dv.getInt32(4, true);
    const n = dv.getUint32(8, true);
    const T = new Float64Array(n), O = new Float64Array(n), H = new Float64Array(n), L = new Float64Array(n), C = new Float64Array(n), V = new Float64Array(n);
    let p = 12;
    for (let i = 0; i < n; i++, p += 14) {
      t += dv.getUint16(p, true) * 60;
      const o = pc + dv.getInt16(p + 2, true), h = o + dv.getUint16(p + 4, true), l = o - dv.getUint16(p + 6, true), c = l + dv.getUint16(p + 8, true);
      T[i] = t; O[i] = o * TICK; H[i] = h * TICK; L[i] = l * TICK; C[i] = c * TICK; V[i] = dv.getUint32(p + 10, true);
      pc = c;
    }
    return {T, O, H, L, C, V};
  });
  monthCache.set(key, p);
  p.catch(() => monthCache.delete(key));
  return p;
}
function monthsBetween(t0, t1) {
  const out = []; const a = new Date(t0 * 1000), b = new Date(t1 * 1000);
  let y = a.getUTCFullYear(), m = a.getUTCMonth();
  while (y < b.getUTCFullYear() || (y === b.getUTCFullYear() && m <= b.getUTCMonth())) { out.push(y * 100 + m + 1); m++; if (m > 11) { m = 0; y++; } }
  return out;
}
async function loadWindow(t0, t1) {
  const parts = await Promise.all(monthsBetween(t0, t1).map(loadMonth));
  const t = [], o = [], h = [], l = [], c = [], v = [], off = [];
  for (const P of parts) for (let i = 0; i < P.T.length; i++) {
    const ts = P.T[i]; if (ts < t0 || ts > t1) continue;
    t.push(ts); o.push(P.O[i]); h.push(P.H[i]); l.push(P.L[i]); c.push(P.C[i]); v.push(P.V[i]); off.push(etOffset(ts));
  }
  return {t, o, h, l, c, v, off};
}
let INDEX = null;
async function loadIndex() { if (!INDEX) INDEX = await fetch(BASE + 'days.json').then(r => r.json()); return INDEX; }

// ------------------------------------------------------------------ one day
class Day {
  constructor(info, mk, s) {
    this.info = info; this.mk = mk; this.s = s;
    this.ts_open = info.ts_open; this.on_hi = info.on_hi; this.on_lo = info.on_lo;
    this.w0 = 0; this.w1 = mk.t.length;
    const a = {...info.ans};
    const idx = ts => { const i = idxAt(mk.t, ts); return mk.t[i] === ts ? i : Math.max(0, i - 1); };
    if (a.signal) a.signal_bar = {start: a.signal.end - 300, end: a.signal.end, last_i: idx(a.signal.last_ts), side: a.signal.side, close: a.signal.close};
    if (a.trade) a.entry_i = idx(a.entry_last_ts);
    this.answer = a;
    this.hist_levels = info.hl; this.hist_marks = info.hm;
  }
  answer_levels(qty) {
    const a = this.answer; if (!a.trade) return null;
    const side = a.side, e = a.entry;
    let stop = side === 1 ? a.or_lo : a.or_hi;
    const ppd = PV * (this.s.stop_cap_mode === 'per_contract' ? 1 : Math.max(1, qty));
    if (this.s.stop_cap_usd > 0 && Math.abs(e - stop) * ppd > this.s.stop_cap_usd) stop = rtick(e - side * this.s.stop_cap_usd / ppd);
    return {side, entry: e, stop, target: rtick(e + side * Math.abs(e - stop) * this.s.target_r)};
  }
  answer_outcome(qty) {
    const lv = this.answer_levels(qty); if (!lv) return null;
    const mk = this.mk, s = this.s, {side, entry: e, stop, target: tgt} = lv;
    const slip = s.slippage_ticks * TICK, fill = e + side * slip, flat_ts = this.ts_open + 265 * 60;
    let i = this.answer.entry_i + 1, exit = null, why = '';
    while (i < this.w1) {
      if (mk.t[i] >= flat_ts) { exit = mk.o[i] - side * slip; why = 'Flat by 1:55'; break; }
      let hit = null;
      if ((side === 1 && mk.o[i] <= stop) || (side === -1 && mk.o[i] >= stop)) hit = ['stop', mk.o[i] - side * slip];
      else if ((side === 1 && mk.o[i] >= tgt) || (side === -1 && mk.o[i] <= tgt)) hit = ['target', mk.o[i]];
      else {
        const pts = barPath(mk.o[i], mk.h[i], mk.l[i], mk.c[i]);
        for (let k = 0; k < 3 && !hit; k++) {
          const p0 = pts[k], p1 = pts[k + 1], lo = Math.min(p0, p1), hi = Math.max(p0, p1), cand = [];
          if (lo <= stop && stop <= hi) cand.push([Math.abs(stop - p0), 'stop', stop - side * slip]);
          const tt = tgt + side * (s.limit_fill === 'through' ? TICK : 0);
          if (lo <= tt && tt <= hi) cand.push([Math.abs(tt - p0), 'target', tgt]);
          if (cand.length) { cand.sort((x, y) => x[0] - y[0] || (x[1] < y[1] ? -1 : 1)); hit = [cand[0][1], cand[0][2]]; }
        }
      }
      if (hit) { exit = hit[1]; why = hit[0] === 'target' ? 'Target hit' : 'Stopped out'; break; }
      i++;
    }
    if (exit == null) { exit = mk.c[this.w1 - 1]; why = 'Day end'; }
    const pnl = (exit - fill) * side * PV * qty - 2 * s.fee_per_side * qty;
    return {...lv, fill, exit, why, pnl: r2(pnl), qty};
  }
}
function idxAt(arr, ts) { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < ts) lo = m + 1; else hi = m; } return lo; }

// ------------------------------------------------------------------ account
class Account {
  constructor(s) { this.s = s; this.data = LS.get('account', null) || this.fresh(); }
  fresh() { return {mode: this.s.account_mode, balance: LUCID.start, peak_eod: LUCID.start, floor: LUCID.start - LUCID.mll, status: 'Active', days: [], created: now()}; }
  save() { LS.set('account', this.data); }
  history() { const h = LS.get('accounts_history', []); return Array.isArray(h) ? h : []; }
  snapshot(ended = null) { const d = this.data; return {created: d.created, ended, status: d.status, balance: r2(d.balance), profit: r2(d.balance - LUCID.start), days: d.days.length, best_day: r2(Math.max(0, ...d.days.map(x => x.pnl)))}; }
  reset() {
    if (this.data.days.length || this.data.status !== 'Active') { const h = this.history(); h.push(this.snapshot(now())); LS.set('accounts_history', h); }
    this.data = this.fresh(); this.save();
  }
  get lucid() { return (this.data.mode || 'lucid25k') === 'lucid25k'; }
  summary() {
    const d = this.data, profit = d.balance - LUCID.start, best = Math.max(0, ...d.days.map(x => x.pnl));
    const cons = profit > 0 ? best / profit : null;
    return {mode: d.mode, balance: r2(d.balance), profit: r2(profit), floor: r2(d.floor), status: d.status, target: LUCID.target,
      best_day: r2(best), consistency: cons == null ? null : Math.round(cons * 1000) / 1000, days: d.days.length, dll: LUCID.dll};
  }
  close_day(pnl, rec) {
    const d = this.data;
    d.balance = r2(d.balance + pnl);
    d.days.push({...rec, pnl: r2(pnl), balance: d.balance});
    if (this.lucid && d.status === 'Active') {
      if (d.balance <= d.floor + 1e-9) d.status = 'Failed';
      else {
        d.peak_eod = Math.max(d.peak_eod, d.balance);
        d.floor = Math.max(d.floor, Math.min(d.peak_eod - LUCID.mll, LUCID.start + LUCID.lock_floor));
        const profit = d.balance - LUCID.start, best = Math.max(...d.days.map(x => x.pnl));
        if (profit >= LUCID.target && best <= LUCID.consistency * profit + 1e-9) d.status = 'Passed';
      }
    }
    this.save();
  }
}

// ------------------------------------------------------------------ ticks inside a bar
function walk(a, b, rnd) {
  const out = []; if (Math.abs(b - a) < 1e-9) return out;
  const d = b > a ? 1 : -1, lo = Math.min(a, b), hi = Math.max(a, b), pr = Math.abs(b - a) > 4 * TICK ? 0.32 : 0.12;
  let cur = a, n = 0;
  while (Math.abs(cur - b) > 1e-9 && n < 6000) {
    n++;
    let nxt;
    if (rnd() < pr) { nxt = cur - d * TICK; if (nxt < lo - 1e-9 || nxt > hi + 1e-9) nxt = cur + d * TICK; }
    else nxt = cur + d * (rnd() < 0.82 ? TICK : 2 * TICK);
    if ((nxt - b) * d > 0) nxt = b;
    cur = Math.round(nxt * 4) / 4; out.push(cur);
  }
  if (!out.length || out[out.length - 1] !== b) out.push(b);
  return out;
}
function barTicks(mk, i) {
  const o = mk.o[i], h = mk.h[i], l = mk.l[i], c = mk.c[i], rnd = rng((mk.t[i] / 60) * 2654435761 + 97);
  const pts = barPath(o, h, l, c), lens = [0, 1, 2].map(k => Math.abs(pts[k + 1] - pts[k])), tot = lens[0] + lens[1] + lens[2];
  const w = lens.map(ln => ln + (tot / 3 + TICK) * (0.2 + 0.8 * rnd())), W = w.reduce((x, y) => x + y, 0) || 1;
  let t = 0.05 + 0.55 * rnd();
  const out = [[t, o]], span = 59.4 - t;
  for (let k = 0; k < 3; k++) {
    const dur = span * w[k] / W, prices = walk(pts[k], pts[k + 1], rnd);
    if (prices.length) {
      const times = prices.map(() => t + dur * rnd()).sort((x, y) => x - y);
      times[times.length - 1] = Math.max(times[times.length - 1], t + dur * 0.9);
      prices.forEach((p, j) => out.push([times[j], p]));
    }
    t += dur;
  }
  return out;
}

// ------------------------------------------------------------------ the replay
const START_TIMES = {'0930': 930, '0900': 900, '0200': 200, '2000': 2000, '1800': 1800};
class Replay {
  constructor(s, acct) { this.s = s; this.acct = acct; this.day = null; }
  async new_day(mode, date, start) {
    const idx = await loadIndex();
    let info;
    if (mode === 'date' && date) {
      const key = +String(date).replace(/-/g, '');
      info = idx.find(d => d.key >= key) || idx[idx.length - 1];
    } else {
      const seen = new Set(LS.get('seen', []));
      let pool = idx.filter(d => !seen.has(d.key)); if (!pool.length) pool = idx;
      info = pool[Math.floor(Math.random() * pool.length)];
      seen.add(info.key); LS.set('seen', [...seen]);
    }
    const mk = await loadWindow(info.t0, info.t1);
    this.mk = mk;
    this.day = new Day(info, mk, this.s);
    const d = this.day, hhmm = START_TIMES[start] || 900;
    const hh = Math.floor(hhmm / 100), mm = hhmm % 100;
    const ts = hhmm >= 1800 ? d.ts_open - (9 * 3600 + 1800) - (86400 - (hh * 3600 + mm * 60)) : d.ts_open - (9 * 3600 + 1800) + hh * 3600 + mm * 60;
    this.cursor = Math.max(30, idxAt(mk.t, ts) - 1);
    this.start_cursor = this.cursor;
    this._begin_bar(this.cursor + 1);
    this.last = mk.c[this.cursor];
    this.last_dir = mk.c[this.cursor] >= mk.o[this.cursor] ? 1 : -1;
    this.position = {qty: 0, avg: 0}; this.orders = []; this.brackets = {sl: null, tp: null};
    this.fills = []; this.trades = []; this.realized = 0; this.fees = 0;
    this.day_locked = false; this.lock_reason = ''; this.events = []; this.next_oid = 1; this.done = false;
    this.sent = null; this.report = null;
    return this.state(true);
  }
  _begin_bar(i) { this.i = i; this.ticks = null; this.j = 0; this.sim = i < this.mk.t.length ? this.mk.t[i] : this.mk.t[this.mk.t.length - 1] + 60; this.fo = this.fh = this.fl = this.fc = null; }
  get bid() { return this.last_dir < 0 ? this.last : this.last - TICK; }
  get ask() { return this.last_dir > 0 ? this.last : this.last + TICK; }
  now_ts() { return Math.floor(this.sim); }
  unrealized(px) { const q = this.position.qty; if (!q) return 0; px = px == null ? this.last : px; return (px - this.position.avg) * q * PV; }
  day_pnl(px) { return this.realized - this.fees + this.unrealized(px); }
  _new_trade(side, qty, px) { this.trades.push({side, qty, entry: px, entry_ts: this.now_ts(), max_qty: qty, exit: null, exit_ts: null, pnl: 0, fees: 0}); }
  _apply_fill(side, qty, px, why) {
    px = rtick(px);
    const q0 = this.position.qty, avg = this.position.avg, signed = side * qty, fee = this.s.fee_per_side;
    this.fees += fee * qty;
    let realized_here = 0;
    if (q0 === 0 || (q0 > 0) === (signed > 0)) {
      const newq = q0 + signed;
      this.position.avg = (avg * Math.abs(q0) + px * qty) / Math.abs(newq); this.position.qty = newq;
      if (q0 === 0) this._new_trade(side, qty, px);
      else { const t = this.trades[this.trades.length - 1]; t.max_qty = Math.max(t.max_qty, Math.abs(newq)); }
      this.trades[this.trades.length - 1].fees += fee * qty;
    } else {
      const close_q = Math.min(Math.abs(q0), qty);
      realized_here = (px - avg) * (q0 > 0 ? 1 : -1) * close_q * PV;
      this.realized += realized_here;
      const t = this.trades[this.trades.length - 1];
      t.pnl += realized_here; t.fees += fee * close_q;
      const rem = qty - close_q, newq = q0 + side * close_q;
      this.position.qty = newq;
      if (newq === 0) { this.position.avg = 0; t.exit = px; t.exit_ts = this.now_ts(); t.why = why; this.brackets = {sl: null, tp: null}; }
      if (rem > 0) {
        this.position = {qty: side * rem, avg: px}; this._new_trade(side, rem, px);
        this.trades[this.trades.length - 1].fees += fee * rem; this.brackets = {sl: null, tp: null};
      }
    }
    this.fills.push({ts: this.now_ts(), side, qty, px, why});
    this.events.push({type: 'fill', ts: this.now_ts(), side, qty, px, why, pnl: r2(realized_here), pos: this.position.qty});
  }
  _can_trade() {
    if (this.done) return 'The day is over';
    if (this.day_locked) return this.lock_reason || 'Trading is locked';
    if (this.acct.lucid && this.acct.data.status === 'Failed') return 'Account failed. Reset it in Settings to keep going.';
    return null;
  }
  _sameSideAfter(was, side) { return was === 0 || (was > 0) === (side > 0) || this.position.qty * side > 0; }
  place(side, qty, otype = 'market', price = null, sl = null, tp = null, bracket = 'none') {
    const why = this._can_trade(); if (why) return {ok: false, msg: why};
    qty = Math.max(1, Math.min(50, parseInt(qty) || 1));
    if (this.acct.lucid) {   // like the real account: total size on one side can't pass 20 MNQ, working orders included
      const pos = this.position.qty, same = this.orders.filter(w => w.side === side).reduce((a, w) => a + w.qty, 0);
      const after = Math.abs(pos + side * qty) + (otype === 'market' ? 0 : same);
      const cap = +this.s.max_contracts || LUCID.max_micros;
      if (after > cap && Math.abs(pos + side * qty) > Math.abs(pos)) return {ok: false, msg: `Your max is ${cap} MNQ. That would put you at ${after}.`};
    }
    const num = x => (x == null || x === '') ? null : rtick(+x);
    const o = {id: this.next_oid, side, qty, type: otype, price: num(price), bracket, sl: num(sl), tp: num(tp), placed_ts: this.now_ts()};
    if (otype === 'market') {
      this.next_oid++;
      const px = (side === 1 ? this.ask : this.bid) + side * (this.s.market_slip_ticks || 0) * TICK, ref = this.last, was = this.position.qty;
      this._apply_fill(side, qty, px, 'Market');
      if (this._sameSideAfter(was, side)) this._attach_bracket(o, ref);
      this._check_risk_at(this.last);
      return {ok: true};
    }
    if (o.price == null) return {ok: false, msg: 'Enter a price'};
    if (otype === 'stop' && ((side === 1 && o.price <= this.last) || (side === -1 && o.price >= this.last)))
      return {ok: false, msg: `Rejected: a ${side === 1 ? 'buy' : 'sell'} stop has to be ${side === 1 ? 'above' : 'below'} the market (${this.last.toFixed(2)})`};
    this.next_oid++;
    if (otype === 'limit' && ((side === 1 && o.price >= this.ask) || (side === -1 && o.price <= this.bid))) {
      const px = side === 1 ? this.ask : this.bid, was = this.position.qty;
      this._apply_fill(side, qty, px, 'Limit');
      if (this._sameSideAfter(was, side)) this._attach_bracket(o, px);
      this._check_risk_at(this.last);
      return {ok: true};
    }
    this.orders.push(o); this.events.push({type: 'placed', id: o.id});
    return {ok: true};
  }
  modify_order(oid, price, qty, sl = 'keep', tp = 'keep') {
    const o = this.orders.find(x => x.id === +oid); if (!o) return {ok: false, msg: 'That order is gone'};
    if (price != null && price !== '') {
      const p = rtick(+price);
      if (o.type === 'stop' && ((o.side === 1 && p <= this.last) || (o.side === -1 && p >= this.last))) return {ok: false, msg: "A stop can't sit on the wrong side of the market"};
      if (o.type === 'limit' && ((o.side === 1 && p >= this.ask) || (o.side === -1 && p <= this.bid))) {
        this.orders = this.orders.filter(x => x !== o);
        const px = o.side === 1 ? this.ask : this.bid, was = this.position.qty;
        this._apply_fill(o.side, o.qty, px, 'Limit');
        if (this._sameSideAfter(was, o.side)) this._attach_bracket(o, px);
        return {ok: true};
      }
      const shift = p - o.price; o.price = p;
      if (o.bracket === 'custom') { if (o.sl != null) o.sl = rtick(o.sl + shift); if (o.tp != null) o.tp = rtick(o.tp + shift); }
    }
    if (qty != null && qty !== '') o.qty = Math.max(1, Math.min(50, parseInt(qty)));
    if (sl !== 'keep') { o.sl = sl == null || sl === '' ? null : rtick(+sl); o.bracket = 'custom'; }
    if (tp !== 'keep') { o.tp = tp == null || tp === '' ? null : rtick(+tp); o.bracket = 'custom'; }
    return {ok: true};
  }
  _attach_bracket(o, fill_px) {
    if (!this.position.qty) return;
    const side = this.position.qty > 0 ? 1 : -1;
    if (o.bracket === 'orb') { const lv = this._orb_bracket(side, fill_px, Math.abs(this.position.qty)); if (lv) this.brackets = {sl: lv[0], tp: lv[1]}; }
    else if (o.bracket === 'custom') { if (o.sl != null) this.brackets.sl = o.sl; if (o.tp != null) this.brackets.tp = o.tp; }
  }
  _orb_bracket(side, entry, qty) {
    const d = this.day, ans = d.answer, mk = this.mk;
    if (ans.or_hi == null) return null;
    let stop = side === 1 ? ans.or_lo : ans.or_hi;
    if (this.sim < d.ts_open + 3600) { const [hi, lo] = this._or_now(); if (hi != null) stop = side === 1 ? lo : hi; }
    if ((side === 1 && stop >= entry) || (side === -1 && stop <= entry)) stop = entry - side * 10;
    const ppd = PV * (this.s.stop_cap_mode === 'per_contract' ? 1 : Math.max(1, qty));
    if (this.s.stop_cap_usd > 0 && Math.abs(entry - stop) * ppd > this.s.stop_cap_usd) stop = entry - side * this.s.stop_cap_usd / ppd;
    stop = rtick(stop);
    return [stop, rtick(entry + side * Math.abs(entry - stop) * this.s.target_r)];
  }
  modify(sl, tp, clear_sl, clear_tp) {
    const q = this.position.qty; if (!q) return {ok: false, msg: 'No position'};
    if (clear_sl) this.brackets.sl = null; if (clear_tp) this.brackets.tp = null;
    if (sl != null && sl !== '') {
      const p = rtick(+sl);
      if ((q > 0 && p >= this.last) || (q < 0 && p <= this.last)) return {ok: false, msg: 'Stop loss would trigger right away. Close the position instead.'};
      this.brackets.sl = p;
    }
    if (tp != null && tp !== '') {
      const p = rtick(+tp);
      if ((q > 0 && p <= this.last) || (q < 0 && p >= this.last)) return {ok: false, msg: 'Take profit is past the market. Close the position instead.'};
      this.brackets.tp = p;
    }
    return {ok: true};
  }
  cancel(oid) { if (oid == null || oid === '' || oid === 'all') this.orders = []; else this.orders = this.orders.filter(o => o.id !== +oid); return {ok: true}; }
  close_position(qty, why = 'Close') {
    const q = this.position.qty; if (!q) return {ok: false, msg: 'No position'};
    const n = !qty ? Math.abs(q) : Math.min(Math.abs(q), parseInt(qty)), side = q > 0 ? -1 : 1;
    this._apply_fill(side, n, (side === 1 ? this.ask : this.bid) + side * (this.s.market_slip_ticks || 0) * TICK, why);
    this._check_risk_at(this.last);
    return {ok: true};
  }
  flatten(why = 'Flatten') { if (this.position.qty) this.close_position(null, why); this.orders = []; return {ok: true}; }
  reverse() {
    const q = this.position.qty; if (!q) return {ok: false, msg: 'No position'};
    const why = this._can_trade(); if (why) return {ok: false, msg: why};
    const side = q > 0 ? -1 : 1;
    this._apply_fill(side, 2 * Math.abs(q), (side === 1 ? this.ask : this.bid) + side * (this.s.market_slip_ticks || 0) * TICK, 'Reverse');
    this._check_risk_at(this.last);
    return {ok: true};
  }
  advance(dt) {
    if (this.done) return this.state();
    const target = this.sim + Math.max(0, +dt), mk = this.mk, d = this.day, flat_ts = d.ts_open + 265 * 60;
    let guard = 0;
    while (!this.done && guard++ < 400000) {
      const i = this.i;
      if (i >= d.w1) { this.end_day(); break; }
      const t0 = mk.t[i], busy = this.position.qty !== 0 || this.orders.length > 0;
      if (this.j === 0 && !busy && target >= t0 + 60) { this.last_dir = mk.c[i] >= mk.o[i] ? 1 : -1; this.last = mk.c[i]; this._finish_bar(); continue; }
      if (!this.ticks) this.ticks = barTicks(mk, i);
      if (this.j < this.ticks.length && t0 + this.ticks[this.j][0] <= target) {
        const [sec, p] = this.ticks[this.j];
        this.sim = Math.max(this.sim, t0 + sec);
        if (this.s.auto_flat_1355 && this.position.qty && this.sim >= flat_ts && t0 - 60 < flat_ts) this.close_position(null, 'Flat by 1:55');
        this._tick(p, this.j === 0); this.j++; continue;
      }
      if (this.j >= this.ticks.length && target >= t0 + 60) { this._finish_bar(); continue; }
      break;
    }
    if (!this.done) this.sim = Math.max(this.sim, Math.min(target, this.i < mk.t.length ? mk.t[this.i] + 59.99 : target));
    return this.state();
  }
  _finish_bar() {
    const mk = this.mk;
    this.cursor = this.i; this.last = mk.c[this.i];
    const nxt = this.i + 1;
    if (nxt >= this.day.w1) { this.sim = mk.t[this.i] + 60; this.end_day(); return; }
    const gap = mk.t[nxt] - (mk.t[this.i] + 60);
    this._begin_bar(nxt);
    if (gap > 0 && gap <= 300) this.sim = mk.t[nxt];
  }
  _tick(p, is_gap) {
    const a = this.last;
    if (this.fo == null) this.fo = this.fh = this.fl = p;
    this._move(a, p, is_gap);
    if (p !== a) this.last_dir = p > a ? 1 : -1;
    this.last = p; this.fh = Math.max(this.fh, p); this.fl = Math.min(this.fl, p); this.fc = p;
    if (!this.done) this._check_risk_at(p);
  }
  step(n = 1) { if (this.done) return this.state(); const k = Math.min(this.i + n - 1, this.day.w1 - 1); return this.advance(Math.max(0, this.mk.t[k] + 60 - this.sim)); }
  jump(hhmm) {
    const ts = this.day.ts_open - (9 * 3600 + 1800) + Math.floor(hhmm / 100) * 3600 + (hhmm % 100) * 60;
    return ts <= this.sim ? this.state() : this.advance(ts - this.sim);
  }
  _move(a, b, is_gap) {
    const slip = this.s.slippage_ticks * TICK, through = this.s.limit_fill === 'through' ? TICK : 0;
    let guard = 0;
    while (guard++ < 40) {
      const trig = this._next_trigger(a, b, through); if (!trig) break;
      const [tpx, kind, obj] = trig;
      if (kind === 'sl') { const side = this.position.qty > 0 ? -1 : 1; this._apply_fill(side, Math.abs(this.position.qty), (is_gap ? b : this.brackets.sl) + side * slip, 'Stop loss'); }
      else if (kind === 'tp') { const side = this.position.qty > 0 ? -1 : 1; this._apply_fill(side, Math.abs(this.position.qty), is_gap ? b : this.brackets.tp, 'Take profit'); }
      else {
        this.orders = this.orders.filter(x => x !== obj);
        const px = obj.type === 'limit' ? (is_gap ? b : obj.price) : (is_gap ? b : obj.price) + obj.side * slip, was = this.position.qty;
        this._apply_fill(obj.side, obj.qty, px, obj.type[0].toUpperCase() + obj.type.slice(1));
        if (this._sameSideAfter(was, obj.side)) this._attach_bracket(obj, obj.price);
      }
      a = is_gap ? b : tpx;
      if (this._check_risk_at(a)) return true;
    }
    return false;
  }
  _next_trigger(a, b, through) {
    if (a === b) return null;
    const up = b > a, lo = Math.min(a, b), hi = Math.max(a, b), c = [], q = this.position.qty, E = 1e-9;
    if (q) {
      const sl = this.brackets.sl, tp = this.brackets.tp;
      if (sl != null && ((q > 0 && !up && lo <= sl && sl <= hi && sl < a + E) || (q < 0 && up && lo <= sl && sl <= hi && sl > a - E))) c.push([Math.abs(sl - a), sl, 'sl', null]);
      if (tp != null) { const tt = tp + (q > 0 ? through : -through); if ((q > 0 && up && lo <= tt && tt <= hi && tt > a - E) || (q < 0 && !up && lo <= tt && tt <= hi && tt < a + E)) c.push([Math.abs(tt - a), tt, 'tp', null]); }
    }
    for (const o of this.orders) {
      const p = o.price;
      if (o.type === 'limit') { const tt = o.side === 1 ? p - through : p + through; if ((o.side === 1 && !up && lo <= tt && tt <= hi && tt <= a + E) || (o.side === -1 && up && lo <= tt && tt <= hi && tt >= a - E)) c.push([Math.abs(tt - a), tt, 'order', o]); }
      else if ((o.side === 1 && up && lo <= p && p <= hi && p >= a - E) || (o.side === -1 && !up && lo <= p && p <= hi && p <= a + E)) c.push([Math.abs(p - a), p, 'order', o]);
    }
    if (!c.length) return null;
    c.sort((x, y) => x[0] - y[0]);
    return [c[0][1], c[0][2], c[0][3]];
  }
  _check_risk_at(px) {
    if (!this.position.qty || !this.acct.lucid) return false;
    const acct = this.acct.data, pnl = this.day_pnl(px), q = this.position.qty, side = q > 0 ? -1 : 1;
    const priceFor = loss => this.position.avg + (-loss - (this.realized - this.fees - this.s.fee_per_side * Math.abs(q))) / (q * PV);
    if (acct.status === 'Active' && acct.balance + pnl <= acct.floor) {
      this._apply_fill(side, Math.abs(q), priceFor(acct.balance - acct.floor) + side * this.s.slippage_ticks * TICK, 'Max loss limit hit');
      acct.status = 'Failed'; this.acct.save(); this.day_locked = true; this.lock_reason = 'Account failed: trailing drawdown hit'; this.orders = [];
      this.events.push({type: 'alert', msg: this.lock_reason}); return true;
    }
    if (pnl <= -LUCID.dll) {
      this._apply_fill(side, Math.abs(q), priceFor(LUCID.dll) + side * this.s.slippage_ticks * TICK, 'Daily loss limit');
      this.day_locked = true; this.lock_reason = 'Daily loss limit hit: done for today'; this.orders = [];
      this.events.push({type: 'alert', msg: this.lock_reason}); return true;
    }
    return false;
  }
  end_day() {
    if (this.done) return this.state();
    if (this.position.qty) this.close_position(null, 'Day end');
    this.orders = []; this.done = true;
    const pnl = this.realized - this.fees, report = this.grade(), d = this.day;
    const rec = {date: d.info.iso, start: 0, trades: this.trades.length, followed: report.followed, verdict: report.verdict, rule_pnl: report.rule_pnl, orb: d.answer.reason || ''};
    this.acct.close_day(pnl, rec);
    const j = LS.get('journal', []); j.push({...rec, pnl: r2(pnl), ts: now()}); LS.set('journal', j);
    this.report = report;
    return this.state();
  }
  grade() {
    const d = this.day, ans = d.answer, lo_ts = d.ts_open + 3600, hi_ts = d.ts_open + 265 * 60;
    const ny = this.trades.filter(t => t.entry_ts >= lo_ts && t.entry_ts <= hi_ts), early = this.trades.filter(t => t.entry_ts >= d.ts_open && t.entry_ts < lo_ts);
    const qty = ny.length ? ny[0].max_qty : +this.s.default_qty, rule = d.answer_outcome(qty);
    const notes = []; let followed = true, verdict;
    if (ans.trade) {
      if (!ny.length) { verdict = 'Missed the signal'; followed = false; }
      else {
        const t = ny[0];
        if (t.side !== ans.side) { verdict = 'Wrong side'; followed = false; }
        else if (Math.abs(t.entry_ts - ans.entry_ts) > 300) { verdict = 'Right side, wrong timing'; followed = false; }
        else verdict = 'On the signal';
        if (ny.length > 1) { notes.push('More than one trade (ORB+ takes one)'); followed = false; }
      }
    } else if (ny.length) { verdict = 'Traded a sit-out day'; followed = false; } else verdict = 'Correctly sat out';
    if (early.length) { notes.push('Traded before the range was done (10:30)'); followed = false; }
    if (ny.some(t => t.exit_ts && t.exit_ts > hi_ts + 60)) { notes.push('Held past 1:55'); followed = false; }
    if (ans.trade && ny.length && rule) { const t = ny[0]; if (t.why === 'Stop loss' && t.exit != null && Math.abs(t.exit - rule.stop) > 2 && t.side === rule.side) notes.push(`Your stop ${t.exit.toFixed(2)} vs rule stop ${rule.stop.toFixed(2)}`); }
    return {answer: ans.reason || '', verdict, followed, notes, rule, rule_pnl: rule ? rule.pnl : null, your_pnl: r2(this.realized - this.fees), trades: this.trades.map(t => ({...t}))};
  }
  _or_now() {
    const d = this.day, mk = this.mk, a = idxAt(mk.t, d.ts_open), b = idxAt(mk.t, d.ts_open + 3600);
    let hi = null, lo = null;
    if (this.cursor >= a) { const e = Math.min(this.cursor + 1, b); for (let k = a; k < e; k++) { hi = hi == null ? mk.h[k] : Math.max(hi, mk.h[k]); lo = lo == null ? mk.l[k] : Math.min(lo, mk.l[k]); } }
    if (this.i >= a && this.i < b && this.fh != null) { hi = hi == null ? this.fh : Math.max(hi, this.fh); lo = lo == null ? this.fl : Math.min(lo, this.fl); }
    return [hi, lo];
  }
  status_panel() {
    const d = this.day, mk = this.mk, nowT = mk.t[this.cursor], dd = d.info;
    let call = {1: 'Longs only', '-1': 'Shorts only', 0: 'Both sides'}[this.s.use_trend ? dd.allowed : 0];
    if (this.s.skip_fed && dd.fed) call = 'Fed day: sit out';
    const [hi, lo] = this._or_now(), rng_ = hi == null ? null : hi - lo, forming = this.sim < d.ts_open + 3600;
    let on = null;
    if (this.sim >= d.ts_open && d.on_hi != null) { const px = this.last; const where = px > d.on_hi ? 'above' : px < d.on_lo ? 'below' : 'inside'; on = `${fmt(d.on_hi)} / ${fmt(d.on_lo)}  ·  ${where}`; }
    let status = 'Waiting for 9:30';
    const ans = d.answer, sb = ans.signal_bar;
    if (this.sim >= d.ts_open) status = forming ? 'Range forming until 10:30' : 'Waiting for a 5 min close outside';
    if (this.s.skip_fed && dd.fed && !forming) status = 'Sit out: Fed day';
    else if (sb && this.cursor >= sb.last_i) status = ans.reason;
    else if (!forming && nowT + 60 >= d.ts_open + 7200 && !sb) status = 'No break before 11:30';
    let lv = null;
    if (ans.trade && this.cursor >= ans.entry_i) lv = d.answer_levels(Math.max(1, Math.abs(this.position.qty) || +this.s.default_qty));
    return {call, gap: dd.gap == null || this.sim < d.ts_open ? null : Math.round(dd.gap * 100) / 100, range: rng_ == null ? null : r2(rng_), forming,
      overnight: on, status, stop_target: lv ? `${fmt(lv.stop)} / ${fmt(lv.target)}` : null};
  }
  state(full = false) {
    const d = this.day, mk = this.mk, cur = this.cursor, off = mk.off[Math.min(this.i, mk.t.length - 1)];
    const loc = Math.floor(this.sim) + off, p2 = x => String(x).padStart(2, '0');
    const key = d.info.key;
    const out = {
      sim: this.sim + off, offset: off, price: this.last, bid: this.bid, ask: this.ask,
      clock: `${p2(Math.floor(loc / 3600) % 24)}:${p2(Math.floor(loc / 60) % 60)}:${p2(((loc % 60) + 60) % 60)}`,
      position: {qty: this.position.qty, avg: Math.round(this.position.avg * 10000) / 10000, upnl: r2(this.unrealized())},
      brackets: {...this.brackets}, orders: this.orders.map(o => ({...o})), day_pnl: r2(this.day_pnl()), realized: r2(this.realized), fees: r2(this.fees),
      account: this.acct.summary(), locked: this.day_locked, lock_reason: this.lock_reason, done: this.done, events: this.events,
      panel: this.status_panel(), date: this.s.blind && !this.done ? null : d.info.iso,
      weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.UTC(Math.floor(key / 10000), Math.floor(key / 100) % 100 - 1, key % 100)).getUTCDay()],
      trades: this.trades.map(t => ({...t})), fills: this.fills.slice(-200),
    };
    this.events = [];
    const start_i = (full || this.sent == null) ? d.w0 : this.sent + 1;
    out.full = full || this.sent == null;
    const bars = []; for (let k = start_i; k <= cur; k++) bars.push([mk.t[k] + mk.off[k], mk.o[k], mk.h[k], mk.l[k], mk.c[k], mk.v[k]]);
    out.bars = bars;
    let live = null;
    if (!this.done && this.fo != null && this.i < mk.t.length) {
      const n = this.ticks ? this.ticks.length : 1;
      live = [mk.t[this.i] + mk.off[this.i], this.fo, this.fh, this.fl, this.fc, Math.floor(mk.v[this.i] * Math.min(1, this.j / n))];
    }
    out.live = live; out.ind = this.indicators(); this.sent = cur;
    if (this.done) out.report = this.report;
    return out;
  }
  indicators() {
    const d = this.day, mk = this.mk;
    const levels = d.hist_levels.map(lv => this._level_draw(lv, null));
    if (this.sim >= d.ts_open) { const [hi, lo] = this._or_now(); levels.push(this._level_draw({key: d.info.key, ts_open: d.ts_open, on_hi: d.on_hi, on_lo: d.on_lo, or_hi: hi, or_lo: lo}, Math.floor(this.sim))); }
    const marks = d.hist_marks.slice(), sb = d.answer.signal_bar;
    if (sb && this.cursor >= sb.last_i) { const k = sb.last_i; marks.push({ts: mk.t[k] + mk.off[k], side: sb.side, skip: !!d.answer.skip, text: d.answer.skip ? 'skip' : (sb.side === 1 ? 'LONG' : 'SHORT'), reason: d.answer.reason || ''}); }
    return {levels, marks};
  }
  _level_draw(lv, nowT) {
    const off = etOffset(lv.ts_open), t_open = lv.ts_open + off, t_flat = lv.ts_open + 265 * 60 + off;
    return {key: lv.key, t0: t_open, t1: nowT == null ? t_flat : Math.min(t_flat, nowT + off), or_hi: lv.or_hi, or_lo: lv.or_lo, on_hi: lv.on_hi, on_lo: lv.on_lo, or_done: nowT == null || nowT >= lv.ts_open + 3600};
  }
}
const fmt = x => Number(x).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});

// ------------------------------------------------------------------ the /api/... surface the screen talks to
let settings, account, R;
function init() { if (R) return; settings = Object.assign({}, DEFAULT_SETTINGS, LS.get('settings', {})); account = new Account(settings); R = new Replay(settings, account); }
function journalStats() {
  const data = LS.get('journal', []), n = data.length, fol = data.filter(x => x.followed).length;
  return {days: n, followed: fol, follow_pct: n ? Math.round(fol / n * 1000) / 10 : null, pnl: r2(data.reduce((a, x) => a + (x.pnl || 0), 0)),
    rule_pnl: r2(data.reduce((a, x) => a + (x.rule_pnl || 0), 0)), traded_days: data.filter(x => x.trades > 0).length,
    win_days: data.filter(x => x.pnl > 0).length, recent: data.slice(-40).reverse()};
}
function recordStats() {
  const days = LS.get('journal', []), traded = days.filter(x => (x.trades || 0) > 0);
  const wins = traded.filter(x => x.pnl > 0).map(x => x.pnl), losses = traded.filter(x => x.pnl < 0).map(x => x.pnl);
  let streak = 0, kind = null;
  for (const x of [...traded].reverse()) { const k = x.pnl > 0 ? 'w' : x.pnl < 0 ? 'l' : null; if (!k) continue; if (!kind) kind = k; if (k !== kind) break; streak++; }
  const cur = account.data, accts = account.history().concat(cur.days.length || cur.status !== 'Active' ? [account.snapshot()] : []);
  const blown = accts.filter(a => a.status === 'Failed').length, passed = accts.filter(a => a.status === 'Passed').length, n = Math.max(accts.length, 1);
  const sum = a => a.reduce((x, y) => x + y, 0);
  return {days: days.length, traded: traded.length, wins: wins.length, losses: losses.length,
    win_rate: wins.length + losses.length ? Math.round(wins.length / (wins.length + losses.length) * 1000) / 10 : null,
    pnl: r2(sum(days.map(x => x.pnl || 0))), avg_win: wins.length ? r2(sum(wins) / wins.length) : 0, avg_loss: losses.length ? r2(sum(losses) / losses.length) : 0,
    best: wins.length ? r2(Math.max(...wins)) : 0, worst: losses.length ? r2(Math.min(...losses)) : 0, streak, streak_kind: kind,
    accounts: n, blown, passed, alive: n - blown, current: {status: cur.status, balance: r2(cur.balance), days: cur.days.length}, history: accts.slice(-30).reverse()};
}
async function meta() {
  const idx = await loadIndex();
  return {days: idx.length, first: idx[0].iso, last: idx[idx.length - 1].iso, settings, account: account.summary(), journal: journalStats()};
}
async function handle(path, b = {}) {
  b = b || {}; init();
  if (path === '/api/meta') return meta();
  if (path === '/api/new') return R.new_day(b.mode || 'random', b.date, b.start || '0900');
  if (path === '/api/settings') {
    for (const [k, v] of Object.entries(b)) if (k in DEFAULT_SETTINGS) settings[k] = typeof DEFAULT_SETTINGS[k] === 'boolean' ? !!v : typeof DEFAULT_SETTINGS[k] === 'number' ? +v : String(v);
    LS.set('settings', settings);
    if ('account_mode' in b) { account.data.mode = settings.account_mode; account.save(); }
    return meta();
  }
  if (path === '/api/account/reset') { account.reset(); return meta(); }
  if (path === '/api/journal') return journalStats();
  if (path === '/api/record') return recordStats();
  if (!R.day) return {error: 'Start a day first'};
  const withResult = res => { const st = R.state(); st.result = res; return st; };
  switch (path) {
    case '/api/state': return R.state(!!b.full);
    case '/api/advance': return R.advance(Math.min(86400, +b.dt || 0));
    case '/api/step': return R.step(+b.n || 1);
    case '/api/jump': return R.jump(+b.hhmm || 930);
    case '/api/order': return withResult(R.place(+b.side, b.qty || 1, b.type || 'market', b.price, b.sl, b.tp, b.bracket || 'none'));
    case '/api/order/modify': return withResult(R.modify_order(b.id, b.price, b.qty, 'sl' in b ? b.sl : 'keep', 'tp' in b ? b.tp : 'keep'));
    case '/api/modify': return withResult(R.modify(b.sl, b.tp, b.clear_sl, b.clear_tp));
    case '/api/cancel': return withResult(R.cancel(b.id));
    case '/api/close': return withResult(R.close_position(b.qty));
    case '/api/reverse': return withResult(R.reverse());
    case '/api/flatten': return withResult(R.flatten());
    case '/api/end': return R.end_day();
  }
  return {error: 'unknown'};
}
window.ORB_LOCAL = {handle, journalStats: () => { init(); return journalStats(); }, account: () => { init(); return account.summary(); }, _Day: Day, _loadWindow: loadWindow, _loadIndex: loadIndex, _loadMonth: loadMonth, _etOffset: etOffset, _barTicks: barTicks};
})();
