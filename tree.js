// Futura money tree, drawn only from your own numbers (no illustrations):
//   the trunk/branch is your replay account balance day by day,
//   each day hangs off it as a candle (green day, red day),
//   gold marks the days that set a new high,
//   and from today it forks into the future: where the account likely goes next, from your own day to day results.
(() => {
'use strict';
const $ = id => document.getElementById(id);
const hud = document.querySelector('#v-command .hud'); if (!hud) return;
const box = document.createElement('div'); box.id = 'tree';
box.innerHTML = `<canvas id="treeCv"></canvas><div class="tr-lab" id="trLab"></div>`;
hud.after(box);
const cv = $('treeCv'), lab = $('trLab');
const C = {ink: '#15171A', mute: 'rgba(21,23,26,.42)', faint: 'rgba(21,23,26,.10)', up: '#1F8A5B', dn: '#C8463D', gold: '#B98A2E', fut: 'rgba(31,138,91,.16)'};
const usd = x => (x < 0 ? '−$' : '$') + Math.abs(Math.round(x)).toLocaleString('en-US');
const susd = x => (x > 0 ? '+$' : x < 0 ? '−$' : '$') + Math.abs(Math.round(x)).toLocaleString('en-US');

function data() {
  const a = window.FUTURA_STORE?.get('account', null);
  const days = (a?.days || []).filter(d => d.balance != null);
  return {start: 25000, target: 26700, floor: a?.floor ?? 24000, days, mode: a?.mode};
}
// likely paths from your own days: middle, a good run and a bad run (resampled from your real day results)
function future(days, last, n) {
  const pn = days.map(d => d.pnl || 0); if (pn.length < 3) return null;
  const runs = [];
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let k = 0; k < 800; k++) { let b = last; const p = [b]; for (let i = 0; i < n; i++) { b += pn[Math.floor(rnd() * pn.length)]; p.push(b); } runs.push(p); }
  const q = (i, f) => { const v = runs.map(r => r[i]).sort((x, y) => x - y); return v[Math.floor(f * (v.length - 1))]; };
  return [0.15, 0.5, 0.85].map(f => Array.from({length: n + 1}, (_, i) => q(i, f)));
}

function draw() {
  const W = box.clientWidth, H = box.clientHeight; if (!W || !H) return;
  const dpr = Math.min(3, devicePixelRatio || 1);
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  const {start, target, days} = data();
  const pts = [start, ...days.map(d => d.balance)];
  const FUT = Math.max(8, Math.round(pts.length * .45)), fut = future(days, pts[pts.length - 1], FUT);
  const N = pts.length - 1 + (fut ? FUT : 0) || 1;
  let lo = Math.min(...pts, start), hi = Math.max(...pts, target);
  if (fut) { lo = Math.min(lo, ...fut[0]); hi = Math.max(hi, ...fut[2]); }
  const pad = (hi - lo) * .06; lo -= pad; hi += pad;
  const L = 8, R = W - 54, T = 92, B = H - 10;
  const x = i => L + (R - L) * i / N, y = v => B - (B - T) * (v - lo) / (hi - lo);
  c.font = '500 10px Inter, -apple-system, sans-serif'; c.textBaseline = 'middle';
  // target and start: quiet reference lines
  const ref = (v, col, txt, dash) => { c.strokeStyle = col; c.lineWidth = 1; c.setLineDash(dash); c.beginPath(); c.moveTo(L, y(v)); c.lineTo(R, y(v)); c.stroke(); c.setLineDash([]); c.fillStyle = col; c.fillText(txt, R + 6, y(v)); };
  ref(target, C.gold, 'Target', [2, 4]);
  ref(start, C.faint, '25K', [1, 3]);
  if (pts.length < 2) {
    lab.innerHTML = '<b>Your money tree</b><span>grows with every day you replay</span>'; return;
  }
  // the future: three soft branches forking from today
  if (fut) {
    const i0 = pts.length - 1;
    c.fillStyle = C.fut; c.beginPath();
    fut[2].forEach((v, k) => c.lineTo(x(i0 + k), y(v))); for (let k = FUT; k >= 0; k--) c.lineTo(x(i0 + k), y(fut[0][k])); c.closePath(); c.fill();
    fut.forEach((p, j) => { c.strokeStyle = j === 1 ? 'rgba(31,138,91,.45)' : 'rgba(31,138,91,.22)'; c.lineWidth = j === 1 ? 1.4 : 1; c.setLineDash(j === 1 ? [] : [3, 4]);
      c.beginPath(); p.forEach((v, k) => k ? c.lineTo(x(i0 + k), y(v)) : c.moveTo(x(i0), y(v))); c.stroke(); });
    c.setLineDash([]);
  }
  // each day as a candle: opens at yesterday's balance, closes at today's
  const cw = Math.max(3, Math.min(12, (R - L) / N * .55));
  for (let i = 1; i < pts.length; i++) {
    const o = pts[i - 1], cl = pts[i], col = cl >= o ? C.up : C.dn, yt = y(Math.max(o, cl)), yb = y(Math.min(o, cl));
    c.fillStyle = col; c.globalAlpha = .9; c.fillRect(x(i) - cw / 2, yt, cw, Math.max(1.5, yb - yt)); c.globalAlpha = 1;
  }
  // the branch: your balance, one smooth stroke
  c.strokeStyle = C.ink; c.lineWidth = 1.6; c.lineJoin = 'round'; c.beginPath();
  // monotone curve (never swings past a real balance)
  const P = pts.map((v, i) => [x(i), y(v)]), m = P.map((p, i) => { const a = P[i - 1], b = P[i + 1];
    if (!a || !b) return 0; const d0 = (p[1] - a[1]) / (p[0] - a[0]), d1 = (b[1] - p[1]) / (b[0] - p[0]); return d0 * d1 <= 0 ? 0 : 2 / (1 / d0 + 1 / d1); });
  P.forEach((p, i) => { if (!i) return c.moveTo(p[0], p[1]); const a = P[i - 1], h = (p[0] - a[0]) / 3; c.bezierCurveTo(a[0] + h, a[1] + m[i - 1] * h, p[0] - h, p[1] - m[i] * h, p[0], p[1]); });
  c.stroke();
  // gold: every new high
  let best = start;
  pts.forEach((v, i) => { if (i && v > best) { best = v; c.fillStyle = C.gold; c.beginPath(); c.arc(x(i), y(v), 3.2, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.2; c.stroke(); } });
  // today
  const lx = x(pts.length - 1), ly = y(pts[pts.length - 1]);
  c.fillStyle = C.ink; c.beginPath(); c.arc(lx, ly, 4.2, 0, 7); c.fill();
  const last = pts[pts.length - 1], mid = fut ? fut[1][FUT] : null;
  lab.innerHTML = `<b>${usd(last)}</b><span class="${last >= start ? 'g' : 'r'}">${susd(last - start)} since 25K · ${days.length} day${days.length === 1 ? '' : 's'}</span>` +
    (mid != null ? `<span class="f">likely ${usd(mid)} in ${FUT} more days</span>` : '');
}
addEventListener('resize', () => requestAnimationFrame(draw));
document.addEventListener('visibilitychange', () => { if (!document.hidden) draw(); });
new MutationObserver(() => draw()).observe(document.body, {attributes: true, attributeFilter: ['class']});
setInterval(draw, 30000);
setTimeout(draw, 300); setTimeout(draw, 2500);
window.FuturaTree = {draw};
})();
