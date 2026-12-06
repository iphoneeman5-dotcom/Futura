// Futura news: headlines (markets, big tech, trading world) and this week's US economic calendar.
// A free GitHub job refreshes news.json every 20 minutes; the app keeps the last copy for offline.
(() => {
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const SRCS = ['news.json', 'https://iphoneeman5-dotcom.github.io/Futura/news.json'];   // the app's own copy first, the public one for the Mac app
const CATS = [['all', 'All'], ['markets', 'Markets'], ['tech', 'Big tech'], ['trading', 'Trading'], ['cal', 'Calendar']];
let N = null, cat = 'all';
try { N = JSON.parse(localStorage.getItem('futura.news') || 'null'); } catch {}

const ago = ts => { const m = Math.max(0, Math.round((Date.now() / 1000 - ts) / 60)); return m < 1 ? 'now' : m < 60 ? m + 'm' : m < 1440 ? Math.round(m / 60) + 'h' : Math.round(m / 1440) + 'd'; };
const et = (ts, o) => new Date(ts * 1000).toLocaleString('en-US', {timeZone: 'America/New_York', ...o});
const evTime = ts => et(ts, {hour: 'numeric', minute: '2-digit'});
const evDay = ts => et(ts, {weekday: 'short', month: 'short', day: 'numeric'});
const todayKey = () => et(Date.now() / 1000, {year: 'numeric', month: '2-digit', day: '2-digit'});

async function load() {
  for (const src of SRCS) {
    try {
      const r = await fetch(src + (src.startsWith('http') ? '?t=' + Math.floor(Date.now() / 60000) : ''), {cache: 'no-store'});
      if (!r.ok) continue;
      const d = await r.json(); if (!d?.items) continue;
      N = d; localStorage.setItem('futura.news', JSON.stringify(N)); break;
    } catch {}
  }
  drawCard(); if (!view.hidden) drawView();
}

// ---- Home card: 3 freshest headlines and the next big report
const card = document.createElement('div');
card.className = 'glass newscard'; card.id = 'newsCard';
const anchor = $('orb');
if (anchor) anchor.after(card);
function nextEvent() {
  const now = Date.now() / 1000;
  return (N?.calendar || []).find(e => e.ts > now - 1800 && e.impact === 'High') || (N?.calendar || []).find(e => e.ts > now - 1800);
}
function drawCard() {
  if (!anchor) return;
  const items = (N?.items || []).slice(0, 3), ev = nextEvent();
  card.innerHTML = `<div class="caprow"><small class="cap">News</small><button class="lnk" id="newsAll">all news</button></div>
    ${ev ? `<button class="nw-ev ${ev.impact === 'High' ? 'hi' : ''}" data-open="cal"><i></i><span>${esc(ev.t)}</span><em>${evDay(ev.ts) === evDay(Date.now() / 1000) ? 'Today' : evDay(ev.ts)} · ${evTime(ev.ts)}</em></button>` : ''}
    ${items.length ? items.map(x => `<a class="nw" href="${esc(x.url)}" target="_blank" rel="noopener"><span>${esc(x.t)}</span><em>${esc(x.src)} · ${ago(x.ts)}</em></a>`).join('')
      : `<div class="nw-empty">${navigator.onLine ? 'Loading the news…' : 'Offline. News shows up next time you have signal.'}</div>`}`;
  card.querySelector('#newsAll').onclick = () => openView('all');
  card.querySelector('[data-open]')?.addEventListener('click', () => openView('cal'));
}

// ---- full news screen
const view = document.createElement('section');
view.id = 'newsView'; view.hidden = true;
view.innerHTML = `<header class="nv-top"><button class="pbtn" id="nvBack" aria-label="Back"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M15 5l-7 7 7 7"/></svg></button>
  <h2>News</h2><small id="nvUpd"></small></header>
  <nav class="nv-cats">${CATS.map(([k, l]) => `<button data-c="${k}">${l}</button>`).join('')}</nav>
  <div class="nv-list" id="nvList"></div>`;
document.body.append(view);
view.querySelector('#nvBack').onclick = () => { view.hidden = true; document.body.classList.remove('news-open'); };
view.querySelector('.nv-cats').onclick = e => { const b = e.target.closest('[data-c]'); if (b) { cat = b.dataset.c; drawView(); $('nvList').scrollTop = 0; } };
function openView(c) { cat = c || 'all'; view.hidden = false; document.body.classList.add('news-open'); drawView(); load(); }
window.FuturaNews = {open: openView};

function drawView() {
  view.querySelectorAll('[data-c]').forEach(b => b.classList.toggle('on', b.dataset.c === cat));
  $('nvUpd').textContent = N?.updated ? 'updated ' + ago(N.updated) + ' ago' + (navigator.onLine ? '' : ' · offline') : '';
  const list = $('nvList');
  if (cat === 'cal') {
    const cal = N?.calendar || []; if (!cal.length) { list.innerHTML = '<div class="nw-empty">No calendar yet.</div>'; return; }
    let day = '', out = [];
    const now = Date.now() / 1000;
    for (const e of cal) {
      const d = evDay(e.ts); if (d !== day) { day = d; out.push(`<div class="nv-day">${d === evDay(now) ? 'Today · ' + d : d}</div>`); }
      out.push(`<div class="cal ${e.impact === 'High' ? 'hi' : ''} ${e.ts < now ? 'past' : ''}"><time>${evTime(e.ts)}</time><i></i><div><b>${esc(e.t)}</b>
        <small>${[e.actual && 'Actual ' + e.actual, e.forecast && 'Forecast ' + e.forecast, e.previous && 'Prev ' + e.previous].filter(Boolean).map(esc).join(' · ')}</small></div></div>`);
    }
    list.innerHTML = out.join(''); return;
  }
  const items = (N?.items || []).filter(x => cat === 'all' || x.cat === cat);
  list.innerHTML = items.length ? items.map(x => `<a class="nw big" href="${esc(x.url)}" target="_blank" rel="noopener"><span>${esc(x.t)}</span><em>${esc(x.src)} · ${ago(x.ts)}${cat === 'all' ? ' · ' + ({markets: 'Markets', tech: 'Big tech', trading: 'Trading'}[x.cat] || '') : ''}</em></a>`).join('')
    : `<div class="nw-empty">${navigator.onLine ? 'Nothing here yet.' : 'Offline. Showing nothing saved for this one yet.'}</div>`;
}

// a News tab next to the others
const tabs = $('tabs');
if (tabs) {
  const b = document.createElement('button'); b.className = 'nv'; b.dataset.act = 'news';
  b.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 9h8M8 12h8M8 15h5"/></svg><span>News</span>';
  b.onclick = () => openView('all');
  const more = tabs.querySelector('[data-act=set]'); tabs.insertBefore(b, more);
}
drawCard(); load();
setInterval(() => { if (!document.hidden) load(); }, 5 * 60e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
setInterval(() => { drawCard(); }, 60e3);   // keep the "12m ago" fresh
})();
