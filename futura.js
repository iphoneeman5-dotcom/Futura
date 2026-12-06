{
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const num = (x, d = 2) => x == null || isNaN(x) ? '—' : Number(x).toLocaleString('en-US', {minimumFractionDigits: d, maximumFractionDigits: d});
const usd = (x, d = 2) => x == null || isNaN(x) ? '—' : (x < 0 ? '−$' : '$') + num(Math.abs(x), d);
const susd = (x, d = 2) => x == null || isNaN(x) ? '—' : (x > 0.004 ? '+$' : x < -0.004 ? '−$' : '$') + num(Math.abs(x), d);
const cls = x => x > 0.004 ? 'up2' : x < -0.004 ? 'dn2' : '';
const L = {get(k, d) { try { const v = localStorage.getItem('futura.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('futura.' + k, JSON.stringify(v)); } catch {} }};
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const PREF = Object.assign({sound: true}, L.get('prefs', {}));
const PY = !!window.FUTURA_PY;   // Mac app: a local Python engine serves data and checks the password
const post = (p, b) => fetch(p, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(b || {})}).then(r => r.json());

// ------------------------------------------------------------------ New York time
function nyParts(d = new Date()) {
  const f = new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', hour12: false, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'});
  const p = Object.fromEntries(f.formatToParts(d).map(x => [x.type, x.value]));
  const h = +p.hour % 24, m = +p.minute;
  return {wd: p.weekday, date: `${p.year}-${p.month}-${p.day}`, h, m, mins: h * 60 + m};
}
function session(n = nyParts()) {
  const wkend = n.wd === 'Sat' || (n.wd === 'Sun' && n.mins < 1080) || (n.wd === 'Fri' && n.mins >= 1020);
  if (wkend) return {name: 'Market closed', live: false};
  if (n.mins >= 1020 && n.mins < 1080) return {name: 'Daily break', live: false};
  if (n.mins >= 570 && n.mins < 960) return {name: n.mins < 630 ? 'NY open · range forming' : n.mins < 690 ? 'NY · ORB+ window' : 'NY session', live: true};
  if (n.mins >= 120 && n.mins < 570) return {name: 'London session', live: true};
  if (n.mins >= 1200 || n.mins < 120) return {name: 'Asia session', live: true};
  return {name: 'Overnight', live: true};
}

// ------------------------------------------------------------------ sound (Web Audio, all synthesized)
const SND = {ctx: null, master: null, pad: null};
function audioInit() {
  if (SND.ctx || !PREF.sound) return;
  try {
    const C = new (window.AudioContext || window.webkitAudioContext)();
    const m = C.createGain(); m.gain.value = 0.9; m.connect(C.destination);
    SND.ctx = C; SND.master = m;
  } catch {}
}
function padStart() {
  const C = SND.ctx; if (!C || SND.pad) return;
  const g = C.createGain(); g.gain.value = 0.0001;
  const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380; lp.Q.value = 0.4;
  lp.connect(g); g.connect(SND.master);
  const oscs = [[110, 0], [164.81, 4], [220, -3], [329.63, 6]].map(([f, det], i) => {
    const o = C.createOscillator(); o.type = i === 3 ? 'triangle' : 'sine'; o.frequency.value = f; o.detune.value = det;
    const og = C.createGain(); og.gain.value = i === 3 ? 0.05 : 0.22; o.connect(og); og.connect(lp); o.start(); return o;
  });
  // wind: soft filtered noise
  const buf = C.createBuffer(1, C.sampleRate * 2, C.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.6;
  const ns = C.createBufferSource(); ns.buffer = buf; ns.loop = true;
  const bp = C.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 0.7;
  const ng = C.createGain(); ng.gain.value = 0.05; ns.connect(bp); bp.connect(ng); ng.connect(g); ns.start();
  SND.pad = {g, lp, oscs, ns, bp};
}
function padTo(vol, sec, cutoff) {
  const p = SND.pad, C = SND.ctx; if (!p || !C) return;
  p.g.gain.cancelScheduledValues(C.currentTime); p.g.gain.setTargetAtTime(Math.max(0.0001, vol), C.currentTime, sec / 3);
  if (cutoff) p.lp.frequency.setTargetAtTime(cutoff, C.currentTime, sec / 3);
}
function bell(freqs, vol = 0.08, dur = 2.2, delay = 0) {
  const C = SND.ctx; if (!C) return;
  freqs.forEach((f, i) => {
    const t = C.currentTime + delay + i * 0.07, o = C.createOscillator(), g = C.createGain();
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(SND.master); o.start(t); o.stop(t + dur + 0.1);
  });
}
function tick(v = 0.05) {
  const C = SND.ctx; if (!C) return;
  const t = C.currentTime, len = 0.035, buf = C.createBuffer(1, Math.floor(C.sampleRate * len), C.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 4);
  const s = C.createBufferSource(); s.buffer = buf;
  const f = C.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = 1.4;
  const g = C.createGain(); g.gain.value = v; s.connect(f); f.connect(g); g.connect(SND.master); s.start(t);
}
function lowTone() { const C = SND.ctx; if (!C) return; const o = C.createOscillator(), g = C.createGain(), t = C.currentTime;
  o.type = 'sine'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.25);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  o.connect(g); g.connect(SND.master); o.start(t); o.stop(t + 0.4); }
window.FUTURA_SOUND = {tick, bell, on: () => !!SND.ctx};

// ------------------------------------------------------------------ intro: ink trees in fog that grow faster and faster, then become candles
class Intro {
  constructor(cv) {
    this.cv = cv; this.c = cv.getContext('2d');
    this.mode = 'fog'; this.t = 0; this.last = 0; this.dur = null; this.onDone = null; this.fx = 1;
    this.resize(); addEventListener('resize', () => this.resize());
    requestAnimationFrame(n => this.loop(n));
  }
  resize() {
    const small = innerWidth < 760;
    this.dpr = Math.min(small ? 1.5 : 2, devicePixelRatio || 1);
    this.W = innerWidth; this.H = innerHeight;
    this.cv.width = Math.round(this.W * this.dpr); this.cv.height = Math.round(this.H * this.dpr);
    this.c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.build();
  }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return (this.seed - 1) / 2147483646; }
  build() {
    this.seed = 20261205;
    const W = this.W, H = this.H, n = W < 760 ? 9 : 15, sc = Math.min(1.25, Math.max(.6, H / 860));
    // fog banks
    this.blobs = Array.from({length: 9}, (_, i) => ({x: this.rnd() * W, y: H * (0.25 + this.rnd() * 0.75), r: (0.28 + this.rnd() * 0.35) * Math.max(W, H),
      a: 0.35 + this.rnd() * 0.4, v: (this.rnd() - .5) * 14, front: i > 5}));
    // trees, then the candles they become (sorted left to right)
    const trees = [];
    for (let i = 0; i < n; i++) {
      const z = this.rnd();
      const x = W * (0.03 + 0.94 * (i + 0.1 + this.rnd() * 0.8) / n), base = H * (0.66 + 0.2 * z);
      const s = (0.42 + 0.78 * z) * sc, segs = [];
      const grow = (x1, y1, ang, len, w, lvl) => {
        const x2 = x1 + Math.cos(ang) * len, y2 = y1 + Math.sin(ang) * len;
        segs.push({x1, y1, x2, y2, w, lvl});
        if (lvl >= 7 || len < 5) return;
        const k = lvl === 0 ? 2 + (this.rnd() < 0.6 ? 1 : 0) : 2 + (this.rnd() < 0.22 ? 1 : 0);
        for (let j = 0; j < k; j++) {
          if (lvl > 2 && this.rnd() < 0.12) continue;
          const spread = 0.22 + this.rnd() * 0.5, a2 = ang + (j - (k - 1) / 2) * spread + (this.rnd() - .5) * 0.38 - 0.06 * Math.sign(ang + Math.PI / 2);
          grow(x2, y2, a2, len * (0.6 + this.rnd() * 0.2), w * (0.6 + this.rnd() * 0.1), lvl + 1);
        }
      };
      grow(x, base, -Math.PI / 2 + (this.rnd() - .5) * 0.22, 72 * s * (0.8 + this.rnd() * 0.5), 6.5 * s, 0);
      let top = base; for (const g of segs) top = Math.min(top, g.y2);
      trees.push({x, base, top, z, segs, order: this.rnd()});
    }
    // growth order: random; later trees grow faster ("rapid and more rapid")
    [...trees].sort((a, b) => a.order - b.order).forEach((t, k) => { t.start = 0.62 * Math.pow(k / n, 0.75); t.len = 0.52 - 0.36 * (k / n); });
    const row = [...trees].sort((a, b) => a.x - b.x), sp = Math.min(70, W * 0.84 / n), mid = H * (W < 760 ? 0.72 : 0.7), k2 = 1.7;
    let p = 0, path = [];
    row.forEach((t, k) => {
      const o = p, c = p + (this.rnd() - 0.36) * 46 * sc * k2, hi = Math.max(o, c) + (6 + this.rnd() * 22) * sc * k2, lo = Math.min(o, c) - (6 + this.rnd() * 20) * sc * k2;
      p = c; path.push(c);
      t.cd = {x: W / 2 + (k - (n - 1) / 2) * sp, o, c, hi, lo, up: c >= o, bw: Math.max(9, sp * 0.46)};
    });
    // center the price path vertically
    const all = row.flatMap(t => [t.cd.hi, t.cd.lo]), mx = Math.max(...all), mn = Math.min(...all), off = (mx + mn) / 2;
    for (const t of row) for (const k of ['o', 'c', 'hi', 'lo']) t.cd[k] = mid - (t.cd[k] - off);
    this.trees = trees.sort((a, b) => a.z - b.z); this.row = row;
  }
  start(full, onDone) {
    this.mode = 'play'; this.t = 0; this.onDone = onDone;
    this.T1 = full ? 4.8 : 1.5; this.T2 = this.T1 + (full ? 2.1 : 0.9); this.T3 = this.T2 + (full ? 1.3 : 0.5);
  }
  skip() { if (this.mode === 'play') this.t = this.T3; }
  loop(now) {
    requestAnimationFrame(n => this.loop(n));
    if (this.paused) return;
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000); this.last = now;
    if (this.mode === 'play') {
      this.t += dt;
      if (this.t >= this.T3 && this.onDone) { const f = this.onDone; this.onDone = null; this.mode = 'rest'; f(); }
    }
    this.draw(dt);
  }
  fog(dt, front) {
    const c = this.c, W = this.W, H = this.H;
    for (const b of this.blobs) {
      if (b.front !== front) continue;
      b.x += b.v * dt; if (b.x - b.r > W) b.x = -b.r; if (b.x + b.r < 0) b.x = W + b.r;
      const g = c.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
      g.addColorStop(0, `rgba(250,251,249,${b.a * (front ? 0.55 : 0.9)})`); g.addColorStop(1, 'rgba(250,251,249,0)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    }
  }
  draw(dt) {
    const c = this.c, W = this.W, H = this.H;
    const sky = c.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#F4F5F3'); sky.addColorStop(0.55, '#E9EBE8'); sky.addColorStop(1, '#F2F3F1');
    c.fillStyle = sky; c.fillRect(0, 0, W, H);
    this.fog(dt, false);
    if (this.mode !== 'fog') {
      const t = this.t;
      const tau = this.mode === 'rest' ? 1 : Math.pow(clamp(t / this.T1), 1.55);
      const m = this.mode === 'rest' ? 1 : ease(clamp((t - this.T1) / (this.T2 - this.T1)));
      const settle = this.mode === 'rest' ? 1 : ease(clamp((t - this.T2) / (this.T3 - this.T2)));
      const dim = this.mode === 'rest' ? lerp(1, 0.32, clamp(this.restT = (this.restT || 0) + dt, 0, 1.2) / 1.2) : 1;
      for (const tr of this.trees) this.tree(tr, tau, m, dim);
      if (m > 0) this.priceLine(settle, dim);
      const mist = c.createLinearGradient(0, H * 0.6, 0, H);
      const ma = 0.92 * (1 - (this.mode === 'rest' ? 1 : m));
      mist.addColorStop(0, 'rgba(241,242,240,0)'); mist.addColorStop(0.45, `rgba(241,242,240,${ma})`); mist.addColorStop(1, `rgba(241,242,240,${ma})`);
      c.fillStyle = mist; c.fillRect(0, H * 0.6, W, H * 0.4);
    }
    this.fog(dt, true);
  }
  tree(tr, tau, m, dim) {
    const c = this.c, u = clamp((tau - tr.start) / tr.len);
    if (u <= 0 && m <= 0) return;
    const grown = m > 0 ? 8 : u * 8, cd = tr.cd;
    const inkA = (0.16 + 0.72 * tr.z) * (1 - m) + m * 0.92;
    const mapY = y => lerp(cd.hi, cd.lo, clamp((y - tr.top) / Math.max(1, tr.base - tr.top)));
    c.lineCap = 'round';
    for (const s of tr.segs) {
      if (s.lvl === 0) continue;
      if (s.lvl > grown) continue;
      const part = clamp(grown - s.lvl);
      let x1 = s.x1, y1 = s.y1, x2 = lerp(s.x1, s.x2, part), y2 = lerp(s.y1, s.y2, part);
      if (m > 0) { x1 = lerp(x1, cd.x, m); x2 = lerp(x2, cd.x, m); y1 = lerp(y1, mapY(y1), m); y2 = lerp(y2, mapY(y2), m); }
      const a = inkA * (1 - m) * dim;
      if (a < 0.01) continue;
      c.strokeStyle = `rgba(22,24,26,${a})`; c.lineWidth = Math.max(0.6, s.w * (1 - m * 0.8));
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
      if (tr.z > 0.55 && s.lvl < 3) { c.strokeStyle = `rgba(22,24,26,${a * 0.12})`; c.lineWidth = s.w * 2.4; c.stroke(); }
    }
    // trunk becomes the candle body, a wick appears
    const t0 = tr.segs[0], tp = Math.min(1, grown);
    const tx = lerp(t0.x1, cd.x, m), tw = lerp(t0.w, cd.bw, m);
    const ty1 = lerp(t0.y1, Math.max(cd.o, cd.c), m), ty2 = lerp(lerp(t0.y1, t0.y2, tp), Math.min(cd.o, cd.c), m);
    if (m > 0) {
      c.strokeStyle = `rgba(31,28,25,${0.9 * m * dim})`; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(cd.x, cd.hi); c.lineTo(cd.x, cd.lo); c.stroke();
    }
    const top = Math.min(ty1, ty2), h = Math.max(1.5, Math.abs(ty1 - ty2));
    if (m > 0 && !cd.up) {
      const f = Math.round(lerp(22, 251, m)), ink = `rgba(31,28,25,${inkA * dim})`;
      c.fillStyle = `rgba(${f},${Math.round(lerp(24, 250, m))},${Math.round(lerp(26, 247, m))},${dim})`;
      c.fillRect(tx - tw / 2, top, tw, h); c.strokeStyle = ink; c.lineWidth = 1.2; c.strokeRect(tx - tw / 2, top, tw, h);
    } else {
      const r = Math.round(lerp(22, 47, m)), g = Math.round(lerp(24, 107, m)), b = Math.round(lerp(26, 83, m));
      c.fillStyle = `rgba(${r},${g},${b},${inkA * dim})`;
      if (m <= 0) { c.strokeStyle = c.fillStyle; c.lineWidth = t0.w; c.beginPath(); c.moveTo(t0.x1, t0.y1); c.lineTo(lerp(t0.x1, t0.x2, tp), lerp(t0.y1, t0.y2, tp)); c.stroke(); }
      else c.fillRect(tx - tw / 2, top, tw, h);
    }
  }
  priceLine(s, dim) {
    if (s <= 0) return;
    const c = this.c, pts = this.row.map(t => [t.cd.x, (t.cd.o + t.cd.c) / 2]), n = pts.length, upto = s * (n - 1);
    c.strokeStyle = `rgba(166,124,46,${0.75 * dim})`; c.lineWidth = 1.6; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1] - 26);
    for (let i = 1; i <= Math.floor(upto); i++) c.lineTo(pts[i][0], pts[i][1] - 26);
    const f = upto - Math.floor(upto), i0 = Math.floor(upto);
    if (i0 < n - 1) c.lineTo(lerp(pts[i0][0], pts[i0 + 1][0], f), lerp(pts[i0][1], pts[i0 + 1][1], f) - 26);
    c.stroke();
  }
}

// ------------------------------------------------------------------ data: the artifact's database (synced between Mac and phone)
const F = {db: null, auth: null, store: null, live: null, accts: [], trades: [], sync: null, ready: false};
const dbReady = (async () => {
  try {
    if (PY) return null;
    if (window.FUTURA_DB) { const own = await window.FUTURA_DB(); if (own) { F.db = own; return own; } }   // home screen app: synced through GitHub
    if (!window.claude?.use) return null;
    const db = await window.claude.use('db');
    F.db = db;
    return db;
  } catch { return null; }
})();
async function getDoc(path) { try { const s = await F.db.doc(path).get(); return s.exists ? s.data() : null; } catch { return undefined; } }
async function loadAuth() {
  if (PY) { try { const r = await fetch('/api/futura/auth').then(x => x.json()); return r.exists ? {py: true} : null; } catch { return null; } }
  const db = await dbReady;
  if (db) { const a = await getDoc('private/auth'); if (a) { L.set('auth', a); return a; } if (a === null) return L.get('auth', null); }
  return L.get('auth', null);
}
async function saveAuth(a) { L.set('auth', a); const db = await dbReady; if (db) { try { await db.doc('private/auth').set(a); } catch {} } }
async function hash(salt, pw) {
  const data = new TextEncoder().encode(salt + '::futura::' + pw);
  if (crypto?.subtle) { const h = await crypto.subtle.digest('SHA-256', data); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); }
  let h = 5381; for (const b of data) h = ((h << 5) + h + b) >>> 0; return 'x' + h.toString(16);
}

// replay progress store (account, journal, settings, seen days): local first, mirrored to the database
const STORE = {cache: L.get('replay', {}), writing: false, again: false, timer: null};
if (!PY) window.FUTURA_STORE = {
  get(k, d) { return k in STORE.cache ? JSON.parse(JSON.stringify(STORE.cache[k])) : d; },
  set(k, v) { STORE.cache[k] = v; STORE.cache._at = Date.now(); L.set('replay', STORE.cache); clearTimeout(STORE.timer); STORE.timer = setTimeout(pushStore, 1200); renderPractice(); },
};
async function pushStore() {
  const db = await dbReady; if (!db) return;
  if (STORE.writing) { STORE.again = true; return; }
  STORE.writing = true;
  try { await db.doc('private/replay').set(STORE.cache); } catch {}
  STORE.writing = false;
  if (STORE.again) { STORE.again = false; pushStore(); }
}
async function pullStore() {
  if (PY) return;
  const db = await dbReady; if (!db) return;
  const r = await getDoc('private/replay');
  if (r && (r._at || 0) > (STORE.cache._at || 0)) {
    // newer from the other device: take it, but never drop a journal day or seen day saved here
    const k = x => (x.date || '') + '|' + (x.ts || ''), mine = STORE.cache;
    const j = [...(r.journal || [])], have = new Set(j.map(k));
    for (const x of mine.journal || []) if (!have.has(k(x))) j.push(x);
    const seen = [...new Set([...(r.seen || []), ...(mine.seen || [])])];
    // puzzle mode (climb) and anything else only this device knows about are kept too; climb keeps whichever is newer
    const climb = (mine.climb?.at || 0) > (r.climb?.at || 0) ? mine.climb : r.climb;
    const extra = j.length > (r.journal || []).length || seen.length > (r.seen || []).length || Object.keys(mine).some(k => !(k in r)) || (climb && climb !== r.climb);
    STORE.cache = {...mine, ...r, journal: j.sort((a, b) => (a.ts || 0) - (b.ts || 0)), seen, ...(climb ? {climb} : {})};
    if (extra) STORE.cache._at = Date.now();
    L.set('replay', STORE.cache); if (extra) pushStore();
  }
  else if ((STORE.cache._at || 0) > ((r && r._at) || 0)) pushStore();
}

// ------------------------------------------------------------------ boot: wake, intro, password
const intro = new Intro($('intro'));
const world = new FWorld.World($('world')); world.paused = true;
function whoosh(sec = 2.4) {
  const C = SND.ctx; if (!C) return;
  const t = C.currentTime, len = sec, buf = C.createBuffer(1, Math.floor(C.sampleRate * len), C.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = C.createBufferSource(); s.buffer = buf;
  const f = C.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9; f.frequency.setValueAtTime(260, t); f.frequency.exponentialRampToValueAtTime(2600, t + len * 0.55); f.frequency.exponentialRampToValueAtTime(380, t + len);
  const g = C.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.14, t + len * 0.45); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(f); f.connect(g); g.connect(SND.master); s.start(t); s.stop(t + len);
}
const travelSound = k => { if (k === 'start') whoosh(2.6); else if (k === 'tick') tick(0.018); else if (k === 'land') bell([523.25, 659.25, 987.77], 0.045, 2.4); };
const MONS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
function todayLand() {
  const d = new Date(), o = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: '2-digit', weekday: 'short', hour: 'numeric', minute: '2-digit'}).formatToParts(d).map(x => [x.type, x.value]));
  return {year: o.year, date: `${o.weekday.toUpperCase()} ${MONS[+o.month - 1]} ${o.day}`, time: `${o.hour}:${o.minute} ${o.dayPeriod || ''}`.trim()};
}
// replay: travel back to a hidden day
window.FuturaTravel = async ({start, date}) => {
  const t = {'0900': '9:00 AM', '0200': '2:00 AM', '2000': '8:00 PM', '1800': '6:00 PM', '0930': '9:30 AM'}[start] || '9:00 AM';
  let land = {year: '20··', date: 'DAY HIDDEN', time: t};
  if (date) { const [y, m, dd] = date.split('-'); land = {year: y, date: `${MONS[+m - 1]} ${dd}`, time: t}; }
  world.paused = false;
  await FWorld.travel({years: [2021, 2026], land, sub: '', ms: 2100, world, sound: travelSound});
};
let introDone = false;
function firstToday() { const d = nyParts().date; const was = L.get('introDay', null); L.set('introDay', d); return was !== d; }
async function wake() {
  if (!$('wake') || $('wake').classList.contains('out')) return;
  audioInit(); padStart(); padTo(0.05, 1.2, 420);
  $('wake').classList.add('out'); $('skip').hidden = false;
  const full = firstToday();
  intro.start(full, showLogin);
  if (SND.ctx) {
    const C = SND.ctx, T1 = intro.T1;
    SND.pad.lp.frequency.setValueAtTime(380, C.currentTime); SND.pad.lp.frequency.linearRampToValueAtTime(1400, C.currentTime + T1);
    SND.pad.g.gain.setTargetAtTime(0.11, C.currentTime, T1 / 2.5);
    setTimeout(() => { if (!introDone) bell([523.25, 783.99, 1046.5], 0.05, 2.6); }, T1 * 1000);
  }
  setTimeout(() => { $('mark').classList.add('on'); }, intro.T2 * 1000 - 200);
}
$('wake').addEventListener('pointerdown', wake);
addEventListener('keydown', e => { if (!$('wake').classList.contains('out') && !e.metaKey) wake(); });
$('skip').onclick = () => { tick(); intro.skip(); $('mark').classList.add('on'); };
let authMode = 'check', firstPw = null;
async function showLogin() {
  introDone = true; $('skip').hidden = true;
  $('mark').classList.add('on', 'up'); padTo(0.035, 2, 600);
  F.auth = await loadAuth();
  authMode = F.auth ? 'check' : 'create';
  $('greet').textContent = authMode === 'check' ? 'Welcome back, Eman' : 'Welcome, Eman. Create your password';
  $('pw').placeholder = authMode === 'check' ? 'Password' : 'New password';
  $('forgot').hidden = authMode !== 'check';
  $('login').classList.add('on'); setTimeout(() => $('pw').focus({preventScroll: true}), 350);
}
$('pw').addEventListener('input', () => tick(0.025));
$('lf').addEventListener('submit', async e => {
  e.preventDefault();
  const pw = $('pw').value, hint = $('lhint');
  if (!pw) return;
  hint.classList.remove('bad');
  if (authMode === 'create') {
    if (pw.length < 4) { hint.textContent = 'Use at least 4 characters'; hint.classList.add('bad'); return fail(); }
    firstPw = pw; authMode = 'confirm'; $('pw').value = ''; $('pw').placeholder = 'Type it once more';
    $('greet').textContent = 'One more time to confirm'; hint.textContent = ''; tick(); return;
  }
  if (authMode === 'confirm') {
    if (pw !== firstPw) { authMode = 'create'; firstPw = null; $('pw').value = ''; $('pw').placeholder = 'New password'; $('greet').textContent = "They didn't match. Create your password"; return fail(); }
    if (PY) { const r = await post('/api/futura/auth', {action: 'set', pw}); if (!r.ok) { hint.textContent = r.msg || 'Try again'; hint.classList.add('bad'); return fail(); } F.auth = {py: true}; return unlock(); }
    const salt = [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
    F.auth = {salt, hash: await hash(salt, pw), created: new Date().toISOString()};
    await saveAuth(F.auth); return unlock();
  }
  if (PY ? (await post('/api/futura/auth', {action: 'check', pw})).ok : (await hash(F.auth.salt, pw)) === F.auth.hash) unlock();
  else { hint.textContent = 'Not quite. Try again'; hint.classList.add('bad'); $('pw').value = ''; fail(); }
});
function fail() { lowTone(); $('login').classList.remove('shake'); void $('login').offsetWidth; $('login').classList.add('shake'); }
$('forgot').onclick = () => { $('lhint').classList.remove('bad'); $('lhint').textContent = PY ? 'Delete auth.json in Downloads > Futura > my_progress, or ask Claude. Your data stays.' : 'Ask Claude to reset your Futura password. Your data stays.'; };
let unlocked = false;
async function unlock() {
  unlocked = true; $('pw').blur();
  bell([392, 587.33, 783.99, 1174.66], 0.05, 3.2); padTo(0.0001, 1.6);
  world.paused = false; $('world').classList.add('on');
  $('fx').classList.add('gone');
  setTimeout(() => { intro.paused = true; if (unlocked) $('fx').style.display = 'none'; }, 1200);   // fully off the page once faded: no hidden layers repainting behind the chart
  pullStore().then(startData);
  // time travel: the forest rushes past and the dial lands on now
  setTimeout(() => { $('shell').hidden = false; go(L.get('view', 'command'), true); requestAnimationFrame(() => $('shell').classList.add('on')); }, 1500);
  await FWorld.travel({years: [2021, +todayLand().year], land: todayLand(), ms: 2300, world, sound: travelSound});
}
function lock() {
  unlocked = false; if (PY) post('/api/futura/auth', {action: 'lock'});
  $('fx').style.display = ''; $('fx').classList.remove('gone'); intro.paused = false; intro.mode = 'rest';
  $('pw').value = ''; $('lhint').textContent = ''; authMode = 'check';
  $('greet').textContent = 'Welcome back, Eman'; $('pw').placeholder = 'Password';
  $('shell').classList.remove('on'); setTimeout(() => { if (!unlocked) $('shell').hidden = true; }, 700);
  setTimeout(() => $('pw').focus({preventScroll: true}), 400);
}
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => { if (document.hidden) hiddenAt = Date.now(); else if (unlocked && hiddenAt && Date.now() - hiddenAt > 15 * 60e3) lock(); else if (unlocked) pullStore(); });   // back in the app: grab anything the other device saved

// ------------------------------------------------------------------ navigation
let curView = null;
function go(v, silent) {
  if (!['command', 'replay', 'lab'].includes(v)) v = 'command';
  if (curView && curView !== v && !silent) { world.rush(700, 0.9); whoosh(0.7); }
  curView = v;
  world.focus(v === 'replay' ? 1 : 0);
  if (Math.min(screen.width, screen.height) <= 540 || innerWidth <= 760) world.paused = v === 'replay';   // phone: the replay covers the forest, save the battery for the chart
  document.querySelectorAll('.view').forEach(x => x.classList.toggle('on', x.id === 'v-' + v));
  document.querySelectorAll('.nv[data-v]').forEach(x => x.classList.toggle('on', x.dataset.v === v));
  for (const c of [...document.body.classList]) if (c.startsWith('v-')) document.body.classList.remove(c);
  document.body.classList.add('v-' + v);
  L.set('view', v);
  if (v === 'replay') window.ReplayBoot?.();   // leaving replay doesn't stop it: the market keeps moving
  if (v === 'command') renderCommand();
  if (v === 'lab') renderLab();
  if (innerWidth < 760) scrollTo(0, 0);
}
document.querySelectorAll('.nv[data-v]').forEach(b => b.addEventListener('click', () => { tick(0.04); go(b.dataset.v); }));
document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { tick(0.04); go(b.dataset.go); }));
document.querySelectorAll('.nv[data-act=lock]').forEach(b => b.onclick = () => { tick(); lock(); });
document.querySelectorAll('.nv[data-act=set]').forEach(b => b.onclick = () => { tick(); openSettings(); });

// ------------------------------------------------------------------ live data from the database
let dataStarted = false, liveTimer;
async function startData() {
  if (dataStarted) return; dataStarted = true;
  if (PY) {
    const pull = async () => {
      try {
        const d = await fetch('/api/futura/data').then(r => r.json());
        const prev = F.live; F.live = d.live; F.accts = d.accounts || []; F.trades = d.trades || []; F.sync = d.sync; F.jstats = d.journal; F.offline = false;
        if (F.live?.signal && (!prev?.signal || prev.signal.time !== F.live.signal.time) && prev !== undefined) signalChime();
      } catch { F.offline = true; }
      renderCommand(); renderLab();
    };
    await pull(); setInterval(pull, 20000); return;
  }
  const db = await dbReady;
  renderCommand();
  if (!db && window.FUTURA_LIVE_URL) {
    // home screen app: no database, so the Mac's sync drops a live.json next to the app and we read that
    const pull = async () => {
      try {
        const d = await fetch(window.FUTURA_LIVE_URL + '?t=' + Date.now(), {cache: 'no-store'}).then(r => { if (!r.ok) throw 0; return r.json(); });
        const prev = F.live; F.live = d.live || null; F.accts = d.accounts || []; F.trades = d.trades || []; F.sync = d.sync || null; F.offline = false;
        if (F.live?.signal && prev?.signal?.time !== F.live.signal.time && prev !== undefined) signalChime();
      } catch { F.offline = true; }
      renderCommand(); renderLab();
    };
    await pull(); setInterval(pull, 30000); return;
  }
  if (!db) { F.offline = true; renderCommand(); return; }
  liveTimer = setTimeout(() => { F.slow = true; renderCommand(); }, 10000);
  const done = () => { clearTimeout(liveTimer); F.slow = false; };
  const err = () => { done(); F.offline = true; renderCommand(); };
  db.doc('live/orb').onSnapshot(s => { done(); const prev = F.live; F.live = s.exists ? s.data() : null; if (F.live?.signal && (!prev?.signal || prev.signal.time !== F.live.signal.time)) signalChime(); renderCommand(); }, err);
  db.collection('accounts').onSnapshot(s => { done(); F.accts = s.docs.map(d => ({id: d.id, ...d.data()})); renderCommand(); renderLab(); }, err);
  db.collection('trades').orderBy('ts', 'desc').limit(500).onSnapshot(s => { done(); F.trades = s.docs.map(d => ({id: d.id, ...d.data()})); renderCommand(); renderLab(); }, err);
  db.doc('meta/sync').onSnapshot(s => { F.sync = s.exists ? s.data() : null; renderCommand(); }, () => {});
}
function signalChime() { if (unlocked) bell([659.25, 987.77], 0.05, 1.8); }
setInterval(() => { if (unlocked && document.body.classList.contains('v-command')) renderHeader(); }, 5000);
$('hRep').onclick = () => { tick(0.04); go('replay'); };
$('travelBtn').onclick = () => { tick(0.04); go('replay'); setTimeout(() => { if (!document.getElementById('dNew').open) document.getElementById('bNew').click(); }, 350); };

// ------------------------------------------------------------------ home: a calm HUD, almost no words
const ago = iso => { if (!iso) return ''; const s = (Date.now() - new Date(iso)) / 1000; if (s < 60) return 'now'; if (s < 3600) return Math.round(s / 60) + 'm'; if (s < 86400) return Math.round(s / 3600) + 'h'; return Math.round(s / 86400) + 'd'; };
function renderHeader() {
  const d = new Date(), ses = session();
  const t = d.toLocaleTimeString('en-US', {timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit'}).split(' ');
  $('hClock').textContent = t[0]; $('hAmpm').textContent = t[1] || '';
  $('hDay').textContent = d.toLocaleDateString('en-US', {timeZone: 'America/New_York', weekday: 'long', month: 'short', day: 'numeric'});
  $('hSes').innerHTML = `<i class="${ses.live ? 'on' : ''}"></i>${esc(ses.name)}`;
  const liveOk = F.live?.updated_at && (Date.now() - new Date(F.live.updated_at)) < 20 * 60e3;
  $('hSync').innerHTML = `<i class="${liveOk ? 'on' : ''}"></i>${F.offline ? 'offline' : F.live?.updated_at ? 'synced ' + ago(F.live.updated_at) : 'not synced'}`;
  renderRep();
}
// replay keeps running when you leave it: a quiet line on home shows it, tap to go back
function renderRep() {
  const r = window.ReplayLive?.(), b = $('hRep'); if (!b) return;
  if (!r || !r.playing) { b.hidden = true; return; }
  b.hidden = false;
  const pn = r.pnl == null ? '' : ` · ${r.pnl < 0 ? '−' : '+'}$${Math.abs(r.pnl).toFixed(0)}`;
  b.innerHTML = `<i class="on"></i>replay ${esc(String(r.clock).replace(/ ?ET$/, ''))}${r.qty ? ` · ${r.qty > 0 ? '↑' : '↓'}${Math.abs(r.qty)}` : ''}${pn}`;
}
setInterval(() => { if (document.body.classList.contains('v-command')) renderRep(); }, 1000);
function liveFresh() { return F.live && F.live.date === nyParts().date; }
function renderCommand() {
  if (!$('v-command')) return;
  renderHeader(); renderOrb(); renderEval(); renderAccounts(); renderTrades(); renderPractice();
}
// ORB+ as a branch: six nodes that light up through the morning
function orbNodes(lv) {
  const n = nyParts(), m = n.mins, wk = !['Sat', 'Sun'].includes(n.wd), fresh = lv && liveFresh();
  const sig = fresh && lv.signal, fed = (lv?.call || '').startsWith('Fed');
  const st = (cond, now) => cond ? 'ok' : (now ? 'now' : '');
  return [
    ['Range', fresh ? st(m >= 630, m >= 570 && m < 630 && wk) : '', fresh && lv.range != null ? Math.round(lv.range) : '9:30'],
    ['Trend', fresh ? (fed ? 'no' : 'ok') : '', fresh ? ({'Longs only': '↑', 'Shorts only': '↓', 'Both sides': '↕'}[lv.call] || '·') : '·'],
    ['Gap', fresh && lv.gap != null ? 'ok' : '', fresh && lv.gap != null ? (lv.gap > 0 ? '+' : '') + num(lv.gap, 1) + '%' : '·'],
    ['Break', sig ? (lv.signal.skip ? 'no' : 'ok') : (fresh && m >= 630 && m < 690 && wk ? 'now' : ''), sig ? esc(lv.signal.time || '') : '≤11:30'],
    ['Entry', sig && !lv.signal.skip ? 'ok' : '', sig && !lv.signal.skip ? num(lv.signal.price, 0) : '·'],
    ['Flat', sig && !lv.signal.skip && m >= 835 ? 'ok' : '', '1:55'],
  ];
}
function branchSVG(nodes) {
  const W = innerWidth < 760 ? 380 : 640, H = 120, xs = nodes.map((_, i) => 40 + i * (W - 80) / (nodes.length - 1));
  const y = i => 66 - Math.sin(i / (nodes.length - 1) * Math.PI) * 18;
  let d = `M8 ${y(0) + 10}`; xs.forEach((x, i) => { d += ` Q ${x - 40} ${y(i) + (i % 2 ? -6 : 6)} ${x} ${y(i)}`; });
  d += ` Q ${W - 10} ${y(5) - 8} ${W} ${y(5) - 20}`;
  const lit = nodes.reduce((k, n, i) => (n[1] === 'ok' ? i : k), -1);
  const twigs = xs.map((x, i) => `<path d="M${x} ${y(i)} q ${i % 2 ? 10 : -10} -16 ${i % 2 ? 22 : -18} -24" class="tw ${i <= lit ? 'lit' : ''}"/>`).join('');
  const dots = nodes.map(([lab, s, val], i) => `<g class="nd ${s}" transform="translate(${xs[i]} ${y(i)})"><circle r="11" class="halo"/><circle r="5.5" class="core"/>` +
    `<text y="32" class="nv1">${esc(val)}</text><text y="48" class="nl">${lab}</text></g>`).join('');
  const litX = lit >= 0 ? xs[lit] : 0;
  return `<svg viewBox="0 0 ${W} ${H + 8}" class="branch"><defs><linearGradient id="bg1" x1="0" x2="1"><stop offset="0" stop-color="var(--f-green)"/><stop offset="${litX / W}" stop-color="var(--f-green)"/><stop offset="${Math.min(1, litX / W + 0.001)}" stop-color="rgba(20,23,26,.22)"/><stop offset="1" stop-color="rgba(20,23,26,.22)"/></linearGradient></defs>` +
    `<path d="${d}" class="stem" stroke="url(#bg1)"/>${twigs}${dots}</svg>`;
}
function renderOrb() {
  const lv = F.live, fresh = liveFresh(), box = $('orb');
  box.classList.remove('sig', 'short', 'skip');
  let word = 'Waiting', sub = '', tone = '';
  if (!lv) { word = 'No read yet'; sub = '9:36 AM'; }
  else if (!fresh) { word = 'Closed'; sub = lv.date ? 'last · ' + lv.date : ''; }
  else if (lv.signal && !lv.signal.skip) { word = `${lv.signal.side > 0 ? 'Long' : 'Short'} ${num(lv.signal.price)}`; tone = lv.signal.side > 0 ? 'g' : 'r'; sub = lv.stop_target ? 'stop / target · ' + lv.stop_target : ''; box.classList.add('sig'); if (lv.signal.side < 0) box.classList.add('short'); }
  else if (lv.signal?.skip) { word = 'Skip'; tone = 'o'; sub = lv.signal.reason || ''; box.classList.add('skip'); }
  else { const m = nyParts().mins; word = m < 570 ? 'Pre-market' : m < 630 ? 'Range forming' : m < 690 ? 'Watching' : 'No trade'; sub = lv.call || ''; }
  $('orbWord').className = 'oword ' + tone; $('orbWord').textContent = word; $('orbSub').textContent = sub;
  $('orbBranch').innerHTML = branchSVG(orbNodes(lv));
  $('orbMeta').textContent = lv?.updated_at ? ago(lv.updated_at) : '';
}
function evalAcct() { return F.accts.find(a => a.kind === 'eval') || F.accts.find(a => a.id === 'lucid25k') || null; }
function ring(frac, color, r = 54, w = 5) {
  const c = 2 * Math.PI * r, f = clamp(frac), S = (r + w) * 2;
  return `<svg viewBox="0 0 ${S} ${S}"><circle cx="${S / 2}" cy="${S / 2}" r="${r}" fill="none" stroke="rgba(20,23,26,.08)" stroke-width="${w}"/>` +
    `<circle cx="${S / 2}" cy="${S / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - f)}" transform="rotate(-90 ${S / 2} ${S / 2})" style="transition:stroke-dashoffset 1.2s cubic-bezier(.2,.7,.2,1)"/></svg>`;
}
function meter(label, frac, val, cls = '') { return `<div class="mt ${cls}"><span>${label}</span><div class="mtt"><i style="width:${clamp(frac) * 100}%"></i></div><b>${val}</b></div>`; }
function renderEval() {
  const a = evalAcct(), box = $('evalBody');
  if (!a) {
    box.innerHTML = `<div class="evring dim">${ring(0, 'var(--f-green)')}<div class="evc"><b>25K</b><small>eval</small></div></div><div class="evside"><div class="evbal dim">—</div>` +
      `<div class="hint2">${F.sync?.eval === 'needs_signin' ? 'Sign in to Tradovate in Chrome' : 'Syncs 4:21 PM'}</div></div>`;
    return;
  }
  const start = a.start ?? 25000, profit = a.balance - start, tgt = a.target ?? 1700, room = a.balance - a.floor, cons = a.consistency;
  box.innerHTML = `<div class="evring">${ring(profit / tgt, profit >= 0 ? 'var(--f-green)' : 'var(--f-red)')}<div class="evc"><b>${Math.round(clamp(profit / tgt) * 100)}%</b><small>to pass</small></div></div>` +
    `<div class="evside"><div class="evbal">${usd(a.balance, 0)}</div><div class="evday ${cls(a.day_pnl)}">${susd(a.day_pnl, 0)}</div>` +
    meter('room', room / 1000, usd(room, 0), room < 300 ? 'bad' : room < 600 ? 'warn' : '') + meter('best day', cons ?? 0, cons == null ? '—' : Math.round(cons * 100) + '%', cons > .5 ? 'bad' : cons > .4 ? 'warn' : '') + `</div>`;
}
function renderAccounts() {
  const box = $('acctBody'), list = F.accts.filter(a => a.kind !== 'eval');
  box.innerHTML = list.length ? list.map(a => { const p = a.balance - (a.start ?? 0);
    return `<div class="pillc"><small>${esc(a.name || a.id)}</small><b>${usd(a.balance, 0)}</b><span class="${cls(a.day_pnl)}">${susd(a.day_pnl, 0)}</span></div>`; }).join('')
    : `<div class="pillc dim"><small>paper</small><b>—</b></div>`;
}
function gradeKind(g) { return /^On the signal|Correctly/.test(g || '') ? 'ok' : /Wrong|sit-out|Missed/.test(g || '') ? 'no' : /timing/.test(g || '') ? 'mid' : 'off'; }
function gradeBadge(g) { if (!g) return ''; return `<span class="grade ${gradeKind(g) === 'off' ? '' : gradeKind(g)}">${esc(g)}</span>`; }
function renderTrades() {
  const box = $('tradeBody'), list = F.trades.slice(0, 5);
  box.innerHTML = list.length ? list.map(t => `<div class="tdot" title="${esc(t.grade || '')}"><i class="${gradeKind(t.grade)}"></i><span class="sd">${t.side > 0 ? '↑' : '↓'}${t.qty || ''}</span><span class="dt">${esc((t.date || '').slice(5))}</span><b class="${cls(t.pnl)}">${susd(t.pnl, 0)}</b></div>`).join('')
    : `<div class="tdot dim"><i></i><span>no trades</span></div>`;
}
function practiceStats() {
  if (PY) { const s = F.jstats || {}; return {n: s.days || 0, fol: s.follow_pct == null ? null : Math.round(s.follow_pct), pnl: s.pnl || 0, rule: s.rule_pnl || 0, wins: s.win_days || 0, traded: s.traded_days || 0, j: s.recent || []}; }
  const j = window.FUTURA_STORE?.get('journal', []) || [], n = j.length, fol = j.filter(x => x.followed).length;
  return {n, fol: n ? Math.round(fol / n * 100) : null, pnl: j.reduce((s, x) => s + (x.pnl || 0), 0), rule: j.reduce((s, x) => s + (x.rule_pnl || 0), 0),
    wins: j.filter(x => x.pnl > 0).length, traded: j.filter(x => x.trades > 0).length, j};
}
function renderPractice() {
  if (!$('pracBody')) return;
  if (PY && !renderPractice.busy && document.body.classList.contains('v-command')) { renderPractice.busy = true; fetch('/api/journal').then(r => r.json()).then(j => { F.jstats = j; }).catch(() => {}).finally(() => { setTimeout(() => { renderPractice.busy = false; }, 4000); }); }
  const p = practiceStats();
  $('pracBody').innerHTML = `<div class="pnum"><b>${p.n}</b><small>days</small></div><div class="pnum"><b>${p.fol == null ? '—' : p.fol + '%'}</b><small>on plan</small></div>`;
}

// ------------------------------------------------------------------ ORB Lab: few words, the picture does the talking
let labTab = 'eval';
document.querySelectorAll('#labSeg button').forEach(b => b.onclick = () => { tick(0.03); labTab = b.dataset.t; document.querySelectorAll('#labSeg button').forEach(x => x.classList.toggle('on', x === b)); renderLab(); });
function renderLab() {
  if (!$('labBody') || !document.body.classList.contains('v-lab')) return;
  if (labTab === 'eval') labEval(); else if (labTab === 'journal') labJournal(); else labVs();
}
function labEval() {
  const a = evalAcct();
  if (!a) { $('labBody').innerHTML = `<div class="glass lab1"><div class="evring dim big">${ring(0, 'var(--f-green)', 80, 6)}<div class="evc"><b>25K</b><small>${F.sync?.eval === 'needs_signin' ? 'sign in to Tradovate' : 'waiting for sync'}</small></div></div></div>`; return; }
  const curve = (a.curve || []).filter(x => x && x.length >= 2);
  $('labBody').innerHTML = `<div class="glass lab1"><div class="fig" id="eqFig"><svg id="eqSvg"></svg></div><div class="legend2"><span><i style="background:var(--f-ink)"></i>balance</span><span><i style="background:var(--f-red)"></i>floor</span><span><i style="background:var(--f-gold)"></i>target</span></div></div>` +
    `<div class="glass lab1"><div class="scroll2"><table class="tbl2"><thead><tr><th>day</th><th class="n">P&L</th><th class="n">balance</th><th class="n">floor</th></tr></thead><tbody>` +
    (curve.slice().reverse().map(r => `<tr><td>${esc(r[0])}</td><td class="n ${cls(r[2])}">${susd(r[2], 0)}</td><td class="n">${usd(r[1], 0)}</td><td class="n">${usd(r[3], 0)}</td></tr>`).join('') || '<tr><td colspan="4" class="dim">—</td></tr>') + `</tbody></table></div></div>`;
  const svg = $('eqSvg'), fig = $('eqFig');
  const draw = () => {
    const W = fig.clientWidth, H = fig.clientHeight, pad = {l: 56, r: 14, t: 14, b: 22};
    const start = a.start ?? 25000, tgt = start + (a.target ?? 1700);
    const pts = curve.length ? curve : [[a.updated_at?.slice(0, 10) || '', a.balance, 0, a.floor]];
    const vals = pts.flatMap(r => [r[1], r[3] ?? a.floor]).concat([tgt, start]);
    const lo = Math.min(...vals) - 100, hi = Math.max(...vals) + 100;
    const X = i => pad.l + (pts.length < 2 ? (W - pad.l - pad.r) / 2 : i / (pts.length - 1) * (W - pad.l - pad.r)), Y = v => pad.t + (hi - v) / (hi - lo) * (H - pad.t - pad.b);
    const line = (f, col, w, dash = '') => `<path d="${pts.map((r, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(f(r)).toFixed(1)).join(' ')}" fill="none" stroke="${col}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ''} stroke-linejoin="round"/>`;
    let g = '';
    for (let k = 0; k <= 3; k++) { const v = lo + (hi - lo) * k / 3; g += `<text x="${pad.l - 8}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="#8A918E">${W < 520 ? '' : usd(v, 0)}</text>`; }
    g += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${Y(tgt)}" y2="${Y(tgt)}" stroke="var(--f-gold)" stroke-dasharray="4 6"/>`;
    g += line(r => r[3] ?? a.floor, 'var(--f-red)', 1.2, '2 5') + line(r => r[1], 'var(--f-ink)', 1.8);
    pts.forEach((r, i) => { g += `<circle cx="${X(i)}" cy="${Y(r[1])}" r="3.2" fill="var(--f-ink)"/>`; });
    svg.innerHTML = g;
  };
  draw(); new ResizeObserver(draw).observe(fig);
}
function labJournal() {
  const list = F.trades;
  $('labBody').innerHTML = `<div class="glass lab1">` + (list.length ? `<div class="scroll2"><table class="tbl2"><thead><tr><th></th><th>day</th><th>time</th><th>acct</th><th class="n">qty</th><th class="n">in</th><th class="n">out</th><th class="n">P&L</th><th>ORB+</th></tr></thead><tbody>` +
    list.map(t => `<tr><td><i class="gd ${gradeKind(t.grade)}"></i></td><td>${esc(t.date)}</td><td>${esc(t.time || '')}</td><td>${esc(t.account_name || t.account || '')}</td><td class="n ${t.side > 0 ? 'up2' : 'dn2'}">${t.side > 0 ? '↑' : '↓'}${t.qty ?? ''}</td>` +
      `<td class="n">${num(t.entry)}</td><td class="n">${num(t.exit)}</td><td class="n ${cls(t.pnl)}">${susd(t.pnl, 0)}</td><td>${gradeBadge(t.grade)}</td></tr>`).join('') + `</tbody></table></div>` : `<div class="dim" style="padding:30px;text-align:center">—</div>`) + `</div>`;
}
function labVs() {
  const p = practiceStats(), real = F.trades;
  const days = new Map(); for (const t of real) { const d = days.get(t.date) || {pnl: 0}; d.pnl += t.pnl || 0; days.set(t.date, d); }
  const rd = [...days.values()], rN = rd.length, rP = rd.reduce((s, d) => s + d.pnl, 0), rW = rd.filter(d => d.pnl > 0).length;
  const rF = real.length ? Math.round(real.filter(t => /^On the signal/.test(t.grade || '')).length / real.length * 100) : null;
  const rows = [['on plan', rF, p.fol, v => v == null ? '—' : v + '%', 100], ['green days', rN ? Math.round(rW / rN * 100) : null, p.n ? Math.round(p.wins / p.n * 100) : null, v => v == null ? '—' : v + '%', 100],
    ['avg day', rN ? rP / rN : null, p.n ? p.pnl / p.n : null, v => susd(v, 0)], ['days', rN, p.n, v => v ?? 0]];
  $('labBody').innerHTML = `<div class="glass lab1"><div class="legend2" style="margin-bottom:18px"><span><i style="background:rgba(47,107,83,.45)"></i>real</span><span><i style="background:rgba(20,23,26,.2)"></i>replay</span></div><div class="vs">` +
    rows.map(([k, r, q, f, mx]) => { const m = mx || Math.max(1, Math.abs(r || 0), Math.abs(q || 0)), w = v => v == null ? 0 : clamp(Math.abs(v) / m) * 100;
      return `<div class="row"><span>${k}</span><div class="bar real"><i style="width:${w(r)}%"></i><b>${f(r)}</b></div><div class="bar rep"><i style="width:${w(q)}%"></i><b>${f(q)}</b></div></div>`; }).join('') + `</div></div>`;
}

// ------------------------------------------------------------------ settings
function openSettings() {
  $('sndTg').classList.toggle('on', PREF.sound);
  $('npw').value = ''; $('npw2').value = ''; $('pwMsg').textContent = '';
  $('recBox').hidden = true; $('recBtn').textContent = 'Show';
  $('fset').showModal();
}
// private record: replay wins and how many accounts lived or blew
const rapi = p => window.ORB_LOCAL ? window.ORB_LOCAL.handle(p, {}) : post(p, {});
const usd0 = v => (v < 0 ? '−$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US');
async function renderRecord() {
  const r = await rapi('/api/record'), box = $('recBox');
  if (!r || r.error) { box.innerHTML = '<p class="rmsg">No record yet</p>'; return; }
  const cell = (v, l, c = '') => `<div class="rc ${c}"><b>${v}</b><small>${l}</small></div>`;
  const st = r.streak ? `${r.streak} ${r.streak_kind === 'w' ? 'W' : 'L'}` : '—';
  const dots = r.history.map(a => `<i class="ad ${a.status === 'Failed' ? 'no' : a.status === 'Passed' ? 'ok' : ''}" title="${a.status} · ${usd0(a.profit)} · ${a.days}d"></i>`).join('');
  box.innerHTML = `<div class="rgrid">` +
    cell(r.wins, 'wins', 'g') + cell(r.losses, 'losses', 'r') + cell(r.win_rate == null ? '—' : r.win_rate + '%', 'win rate') + cell(st, 'streak') +
    cell(r.alive, 'alive', 'g') + cell(r.blown, 'blown', 'r') + cell(r.passed, 'passed', 'o') + cell(usd0(r.pnl), 'replay P&L', (r.pnl >= 0 ? 'g' : 'r') + (Math.abs(r.pnl) >= 1000 ? ' sm' : '')) +
    `</div><div class="rmeta"><span>avg win <b>${usd0(r.avg_win)}</b></span><span>avg loss <b>${usd0(r.avg_loss)}</b></span><span>best <b>${usd0(r.best)}</b></span><span>worst <b>${usd0(r.worst)}</b></span></div>` +
    `<div class="rrow"><div class="adots">${dots || '<span class="rmsg">accounts show here</span>'}</div><button class="btn2" id="newAcct">${r.current.status === 'Failed' ? 'New account' : 'Start over'}</button></div>`;
  $('newAcct').onclick = async e => {
    const b = e.currentTarget;
    if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = r.current.status === 'Active' && r.current.days ? 'Retire this one?' : 'Sure?'; return; }
    await rapi('/api/account/reset'); window.ReplayMeta?.();
    renderRecord();
  };
}
$('recBtn').onclick = () => { const b = $('recBox'); b.hidden = !b.hidden; $('recBtn').textContent = b.hidden ? 'Show' : 'Hide'; if (!b.hidden) renderRecord(); };
$('sndTg').onclick = () => { PREF.sound = !PREF.sound; L.set('prefs', PREF); $('sndTg').classList.toggle('on', PREF.sound); if (PREF.sound) audioInit(); else if (SND.ctx) { SND.ctx.close(); SND.ctx = null; SND.pad = null; } };
$('replayIntro').onclick = () => { L.set('introDay', null); $('fset').close(); lock(); intro.paused = false; intro.restT = 0; intro.start(true, showLogin); $('login').classList.remove('on'); $('mark').classList.remove('up'); };
$('savePw').onclick = async () => {
  const a = $('npw').value, b = $('npw2').value;
  if (a.length < 4) { $('pwMsg').textContent = 'Use at least 4 characters'; return; }
  if (a !== b) { $('pwMsg').textContent = "They don't match"; return; }
  const salt = [...crypto.getRandomValues(new Uint8Array(12))].map(x => x.toString(16).padStart(2, '0')).join('');
  if (PY) { const r = await post('/api/futura/auth', {action: 'set', pw: a}); $('pwMsg').textContent = r.ok ? 'Password changed' : (r.msg || 'Could not change it'); if (r.ok) bell([784, 1175], 0.04, 1.4); return; }
  F.auth = {salt, hash: await hash(salt, a), created: new Date().toISOString()}; await saveAuth(F.auth);
  $('pwMsg').textContent = 'Password changed'; bell([784, 1175], 0.04, 1.4);
};
$('closeSet').onclick = () => $('fset').close();
if (!PY) (async () => {
  try {
    const desk = await window.claude?.use?.('desktop');
    const st = await desk?.install?.state?.();
    const req = async () => { try { await desk.install.request(); } catch {} };
    if (st === 'available') { $('instRow').hidden = false; $('instBtn').onclick = req; $('instFx').hidden = false; $('instFx').onclick = e => { e.stopPropagation(); req(); }; $('instFx').onpointerdown = e => e.stopPropagation(); }
    else if (st === 'installed') { $('instRow').hidden = false; $('instBtn').textContent = 'Open'; $('instBtn').onclick = () => desk.install.open?.();
      if (!desk.fs) { $('instFx').hidden = false; $('instFx').textContent = 'Open the Futura app'; $('instFx').onclick = e => { e.stopPropagation(); desk.install.open?.(); }; $('instFx').onpointerdown = e => e.stopPropagation(); } }
  } catch {}
})();
}
