// Futura world: a living ink forest in fog behind the whole app, and the time travel (forest rush + time dial).
(function () {
'use strict';
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

// light by session, New York time: Asia night, London dawn, NY day, evening dusk
function nyMinutes() {
  const p = new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', hour12: false, hour: '2-digit', minute: '2-digit', weekday: 'short'}).formatToParts(new Date());
  const o = Object.fromEntries(p.map(x => [x.type, x.value]));
  return {m: (+o.hour % 24) * 60 + +o.minute, wd: o.weekday};
}
const MOODS = {
  //        sky top     sky mid      ground       ink              glow (sun / moon)
  night: {top: [214, 221, 232], mid: [200, 208, 222], low: [226, 230, 236], ink: [18, 24, 38], glow: [235, 240, 255], ga: .55, name: 'Asia'},
  dawn: {top: [238, 233, 228], mid: [233, 222, 210], low: [242, 238, 232], ink: [32, 26, 22], glow: [255, 214, 170], ga: .5, name: 'London'},
  day: {top: [244, 245, 243], mid: [233, 235, 232], low: [242, 243, 241], ink: [22, 24, 26], glow: [255, 255, 250], ga: .45, name: 'New York'},
  dusk: {top: [230, 228, 234], mid: [220, 216, 224], low: [236, 234, 238], ink: [28, 24, 34], glow: [255, 226, 214], ga: .45, name: 'After hours'},
};
function moodNow() {
  const {m, wd} = nyMinutes();
  if (wd === 'Sat' || (wd === 'Sun' && m < 1080)) return 'dusk';
  if (m >= 1200 || m < 120) return 'night';
  if (m >= 120 && m < 570) return 'dawn';
  if (m >= 570 && m < 960) return 'day';
  return 'dusk';
}

class World {
  constructor(cv) {
    this.cv = cv; this.c = cv.getContext('2d');
    this.speed = 0.05; this.target = 0.05; this.rushT = 0; this.paused = false; this.fps = 30; this.last = 0; this.acc = 0;
    this.seed = 777; this.mood = MOODS[moodNow()]; this.moodKey = moodNow(); this.focusDim = 0; this.focusTarget = 0;
    this.resize(); addEventListener('resize', () => this.resize());
    setInterval(() => { const k = moodNow(); if (k !== this.moodKey) { this.moodKey = k; this.mood = MOODS[k]; } }, 60000);
    requestAnimationFrame(t => this.loop(t));
  }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return (this.seed - 1) / 2147483646; }
  resize() {
    const small = innerWidth < 760;
    this.small = small;
    this.dpr = Math.min(small ? 1.25 : 1.5, devicePixelRatio || 1);
    this.W = innerWidth; this.H = innerHeight;
    this.cv.width = Math.round(this.W * this.dpr); this.cv.height = Math.round(this.H * this.dpr);
    this.c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (!this.templates) this.build();
  }
  build() {
    // a few tree shapes in unit space (base at 0,0, growing up)
    this.templates = Array.from({length: 7}, () => {
      const segs = [];
      const grow = (x1, y1, ang, len, w, lvl) => {
        const x2 = x1 + Math.cos(ang) * len, y2 = y1 + Math.sin(ang) * len;
        segs.push([x1, y1, x2, y2, w, lvl]);
        if (lvl >= (this.small ? 6 : 7) || len < 0.018) return;
        const k = lvl === 0 ? 2 + (this.rnd() < 0.6 ? 1 : 0) : 2 + (this.rnd() < 0.2 ? 1 : 0);
        for (let j = 0; j < k; j++) {
          if (lvl > 2 && this.rnd() < 0.12) continue;
          const a2 = ang + (j - (k - 1) / 2) * (0.24 + this.rnd() * 0.46) + (this.rnd() - .5) * 0.36;
          grow(x2, y2, a2, len * (0.6 + this.rnd() * 0.2), w * (0.62 + this.rnd() * 0.08), lvl + 1);
        }
      };
      grow(0, 0, -Math.PI / 2 + (this.rnd() - .5) * 0.2, 0.3 + this.rnd() * 0.12, 0.035, 0);
      return segs;
    });
    const n = this.small ? 22 : 38;
    this.trees = Array.from({length: n}, () => this.spawn(0.5 + this.rnd() * 7));
    this.blobs = Array.from({length: 8}, () => ({x: this.rnd(), y: 0.3 + this.rnd() * 0.7, r: 0.25 + this.rnd() * 0.4, a: 0.3 + this.rnd() * 0.45, v: (this.rnd() - .5) * 0.006}));
  }
  spawn(z) { return {x: (this.rnd() * 2 - 1) * 2.4, z, t: Math.floor(this.rnd() * 7), s: 0.75 + this.rnd() * 0.6}; }
  rush(ms, peak = 3.2) { this.rushT = performance.now(); this.rushMs = ms; this.rushPeak = peak; }
  focus(v) { this.focusTarget = v; }   // 0 = full forest, 1 = calm behind work (replay)
  loop(now) {
    requestAnimationFrame(t => this.loop(t));
    if (this.paused || document.hidden) { this.last = now; return; }
    const rushing = this.rushT && now - this.rushT < this.rushMs;
    if (!isFinite(this.speed)) this.speed = 0.05;
    const fps = rushing ? 60 : this.fps * (this.focusDim > 0.5 ? 0.5 : 1);
    if (now - this.last < 1000 / fps - 2) return;
    const dt = Math.min(0.1, (now - (this.last || now)) / 1000); this.last = now;
    if (rushing) { const p = clamp((now - this.rushT) / this.rushMs); this.target = lerp(0.05, this.rushPeak, Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, p * 1.15))), 1.4)); }
    else if (this.rushT) { this.rushT = 0; this.target = 0.05; }
    this.speed += (this.target - this.speed) * Math.min(1, dt * 4);
    this.focusDim += (this.focusTarget - this.focusDim) * Math.min(1, dt * 2);
    for (const t of this.trees) { t.z -= this.speed * dt; if (t.z < 0.18) Object.assign(t, this.spawn(6.5 + this.rnd() * 1.5)); }
    this.draw(dt);
  }
  draw(dt) {
    const c = this.c, W = this.W, H = this.H, M = this.mood, sp = this.speed;
    const rgb = (a, al = 1) => `rgba(${a[0]},${a[1]},${a[2]},${al})`;
    // sky; while rushing it isn't fully cleared, which leaves light trails
    const sky = c.createLinearGradient(0, 0, 0, H);
    const trail = sp > 0.4 ? clamp(1 - (sp - 0.4) / 3.2, 0.22, 1) : 1;
    sky.addColorStop(0, rgb(M.top, trail)); sky.addColorStop(0.58, rgb(M.mid, trail)); sky.addColorStop(1, rgb(M.low, trail));
    c.fillStyle = sky; c.fillRect(0, 0, W, H);
    // soft light source behind the forest
    const gx = W * 0.62, gy = H * 0.36, gr = Math.max(W, H) * 0.55;
    const g = c.createRadialGradient(gx, gy, 0, gx, gy, gr);
    g.addColorStop(0, rgb(M.glow, M.ga * trail)); g.addColorStop(1, rgb(M.glow, 0));
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    // trees, far to near
    const horizon = H * 0.6, cx = W / 2, fov = Math.min(W, H) * 0.9;
    const order = this.trees.slice().sort((a, b) => b.z - a.z);
    c.lineCap = 'round';
    let fogDone = false;
    for (const t of order) {
      if (!fogDone && t.z < 2.2) { this.fogLayer(0.55); fogDone = true; }
      const p = 1 / t.z, X = cx + t.x * fov * p, Y = horizon + H * 0.55 * p * 0.42, S = H * 0.62 * p * t.s;
      if (X < -S || X > W + S) continue;
      const depth = clamp((7 - t.z) / 6.5);
      const al = (0.08 + 0.8 * depth * depth) * (1 - this.focusDim * 0.45);
      const segs = this.templates[t.t];
      const stretch = sp > 0.5 ? 1 + (sp - 0.5) * 0.12 * p : 1;   // streak when rushing
      c.strokeStyle = rgb(M.ink, al);
      for (const s of segs) {
        if (S * s[4] < 0.25 && s[5] > 4) continue;
        c.lineWidth = Math.max(0.5, S * s[4]);
        c.beginPath();
        c.moveTo(X + s[0] * S, Y + s[1] * S * stretch);
        c.lineTo(X + s[2] * S, Y + s[3] * S * stretch);
        c.stroke();
      }
    }
    if (!fogDone) this.fogLayer(0.55);
    // ground mist so trunks dissolve into fog
    const mist = c.createLinearGradient(0, horizon - H * 0.02, 0, H);
    mist.addColorStop(0, rgb(M.low, 0)); mist.addColorStop(0.35, rgb(M.low, 0.82)); mist.addColorStop(1, rgb(M.low, 0.96));
    c.fillStyle = mist; c.fillRect(0, horizon - H * 0.02, W, H);
    this.fogLayer(0.35, true, dt);
    // calm veil behind work views
    if (this.focusDim > 0.01) { c.fillStyle = rgb(M.low, 0.5 * this.focusDim); c.fillRect(0, 0, W, H); }
  }
  fogLayer(k, move, dt = 0) {
    const c = this.c, W = this.W, H = this.H, M = this.mood;
    for (const b of this.blobs) {
      if (move) { b.x += b.v * dt * (1 + this.speed * 3); if (b.x > 1.4) b.x = -0.4; if (b.x < -0.4) b.x = 1.4; }
      const x = b.x * W, y = b.y * H, r = b.r * Math.max(W, H);
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${M.low[0]},${M.low[1]},${M.low[2]},${b.a * k})`); g.addColorStop(1, `rgba(${M.low[0]},${M.low[1]},${M.low[2]},0)`);
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    }
  }
}

// ------------------------------------------------------------------ the time dial: rings spin back through the years, then click onto a moment
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
function travel({years = [2021, 2026], land, sub, ms = 2600, world, sound}) {
  return new Promise(res => {
    const ov = document.getElementById('dial');
    const yEl = ov.querySelector('.dy'), dEl = ov.querySelector('.dd'), sEl = ov.querySelector('.ds');
    ov.hidden = false; ov.classList.remove('out'); void ov.offsetWidth; ov.classList.add('on');
    world?.rush(ms + 400);
    sound?.('start');
    const t0 = performance.now();
    let lastTick = 0;
    const step = now => {
      const p = clamp((now - t0) / ms), e = ease(p);
      if (p < 0.86) {
        const span = years[1] - years[0];
        const y = Math.round(years[1] - Math.abs(Math.sin(e * Math.PI * 1.5)) * span);
        yEl.textContent = y;
        dEl.textContent = `${MON[Math.floor(Math.random() * 12)]} ${String(1 + Math.floor(Math.random() * 28)).padStart(2, '0')}`;
        sEl.textContent = `${String(Math.floor(Math.random() * 24)).padStart(2, '0')}:${String(Math.floor(Math.random() * 60)).padStart(2, '0')}`;
        if (now - lastTick > 70 + 140 * e) { sound?.('tick'); lastTick = now; }
      } else {
        yEl.textContent = land.year; dEl.textContent = land.date; sEl.textContent = land.time;
      }
      ov.style.setProperty('--spin', (e * 720).toFixed(1) + 'deg');
      if (p < 1) requestAnimationFrame(step);
      else {
        sound?.('land');
        ov.querySelector('.dsub').textContent = sub || '';
        setTimeout(() => { ov.classList.add('out'); setTimeout(() => { ov.hidden = true; ov.classList.remove('on', 'out'); ov.querySelector('.dsub').textContent = ''; res(); }, 650); }, 650);
      }
    };
    requestAnimationFrame(step);
  });
}
window.FWorld = {World, travel, moodNow, MOODS};
})();
