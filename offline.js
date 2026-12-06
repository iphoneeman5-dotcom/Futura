// Futura offline: quietly saves every price month to the phone (about 34 MB) so any day replays with no signal.
// The app itself, the news and your synced progress are already kept by the service worker and the sync.
(() => {
'use strict';
if (!('caches' in window)) return;
const $ = id => document.getElementById(id);
const months = () => {
  const out = [], now = new Date();
  for (let y = 2021, m = 11; y < now.getFullYear() || (y === now.getFullYear() && m <= now.getMonth() + 1); m++) {
    if (m > 12) { m = 1; y++; if (y > now.getFullYear()) break; }
    out.push(`data/${y}${String(m).padStart(2, '0')}.txt`);
  }
  return out;
};
const state = {have: 0, total: 0, busy: false};
async function count() {
  const c = await caches.open('futura-data'), list = months();
  let have = 0;
  for (const f of list) if (await c.match(new URL(f, location.href).href)) have++;
  state.have = have; state.total = list.length; draw();
  return {c, list};
}
async function fill() {
  if (state.busy || !navigator.onLine) return;
  state.busy = true;
  try {
    const {c, list} = await count();
    for (const f of list) {
      if (!navigator.onLine || document.hidden) break;
      const url = new URL(f, location.href).href;
      if (await c.match(url)) continue;
      try { const r = await fetch(url, {cache: 'no-store'}); if (r.ok) { await c.put(url, r); state.have++; draw(); } } catch { break; }
      await new Promise(r => setTimeout(r, 250));   // gentle: never fights the chart for the connection
    }
  } finally { state.busy = false; draw(); }
}
// Settings > Offline
const set = $('fset'); let row = null;
if (set) {
  row = document.createElement('div'); row.className = 'rowx';
  const lock = [...set.querySelectorAll('.rowx')].find(r => /Lock now/.test(r.textContent));
  set.insertBefore(row, lock || set.lastElementChild);
}
function draw() {
  if (!row) return;
  const done = state.total && state.have >= state.total;
  row.innerHTML = `<div>Offline<small>${!state.total ? 'Checking…' : done ? `Every day is saved on this phone (${state.total} months)` : `${state.have} of ${state.total} months saved${state.busy ? ', saving…' : navigator.onLine ? '' : ', waiting for signal'}`}</small></div>
    ${done ? '' : `<button class="btn2" id="offGo">${state.busy ? 'Saving' : 'Save now'}</button>`}`;
  row.querySelector('#offGo')?.addEventListener('click', fill);
}
draw();
setTimeout(() => { count().then(() => fill()); }, 8000);
addEventListener('online', () => setTimeout(fill, 3000));
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(fill, 5000); });
// a small banner when there is no signal, so the app never looks broken
const tag = document.createElement('div'); tag.id = 'offTag'; tag.textContent = 'Offline · replay, journal and saved news still work';
document.body.append(tag);
const net = () => tag.classList.toggle('on', !navigator.onLine);
addEventListener('online', net); addEventListener('offline', net); net();
})();
