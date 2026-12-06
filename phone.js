// Futura phone: one hand replay. Chart on top, Buy / Sell under your thumb, the rest in pull up sheets.
// Only the phone build loads this; it drives the same replay engine through window.ReplayAPI.
(() => {
'use strict';
const $ = id => document.getElementById(id);
// a phone stays a phone when you turn it sideways, so go by the screen, not the window
const PHONE = Math.min(screen.width, screen.height) <= 540 || matchMedia('(max-width: 760px)').matches;
if (!PHONE || !$('rbar')) return;
document.body.classList.add('pp');
const A = () => window.ReplayAPI;
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const buzz = () => { try { navigator.vibrate && navigator.vibrate(10); } catch (_) {} };
const svg = (d, w = 22) => `<svg viewBox="0 0 24 24" width="${w}" height="${w}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const IC = {
  back: svg('<path d="M15 5l-7 7 7 7"/>', 24), more: svg('<circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/>', 24),
  x: svg('<path d="M6 6l12 12M18 6L6 18"/>', 20), travel: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>'),
  flag: svg('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'), reset: svg('<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v4.5h-4.5"/>'),
  ind: svg('<path d="M3 17l5-6 4 4 8-9"/>'), book: svg('<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>'),
  home: svg('<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-5h4v5"/>'),
};

// ------------------------------------------------------------------ top bar: back on the left, more on the right
const back = el('button', 'pbtn', IC.back); back.id = 'pBack'; back.setAttribute('aria-label', 'Home');
back.onclick = () => { buzz(); document.querySelector('#tabs .nv[data-v=command]')?.click(); };
$('rbar').prepend(back);
const more = el('button', 'pbtn', IC.more); more.id = 'pMore'; more.setAttribute('aria-label', 'More');
more.onclick = () => openSheet('more');
$('rbar').append(more);
// close the timeframe / speed menus when you tap anywhere else
document.addEventListener('pointerdown', e => {
  for (const [m, b] of [['tfMenu', 'bTf'], ['speedMenu', 'bSpeed']]) if (!$(m).hidden && !e.target.closest('#' + m + ', #' + b)) $(m).hidden = true;
}, true);

// ------------------------------------------------------------------ thumb dock
const dock = el('div', '', `
  <button class="pd-acct" id="pdAcct" aria-label="Account">
    <span><small id="pdK1">Today</small><b id="pdV1">$0.00</b></span>
    <span><small id="pdK2">Loss left</small><b id="pdV2">—</b></span>
    <span><small id="pdK3">Room</small><b id="pdV3">—</b></span>
    <span class="chev"><em id="pdOrd" hidden></em>Account<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 15l6-6 6 6"/></svg></span>
  </button>
  <div class="pd-pos" id="pdPos" hidden><span class="side" id="pdSide"></span><span class="av" id="pdAvg"></span><b class="pl" id="pdPl"></b><button class="flat" id="pdFlat">Flatten</button></div>
  <div class="pd-trade" id="pdTrade">
    <button class="bs sell" id="pdSell">Sell<b id="pdBid">—</b></button>
    <button class="pd-qty" id="pdQty" aria-label="Contracts"><b id="pdQ">2</b><small id="pdQs">MNQ · $4/pt</small></button>
    <button class="bs buy" id="pdBuy">Buy<b id="pdAsk">—</b></button>
  </div>
  <div class="pd-opts" id="pdOpts"><button id="pdExits">Exits <b id="pdExitsV">ORB+</b></button><button id="pdTypes">Limit · Stop · DOM</button></div>
  <button class="pd-start" id="pdStart" hidden>Start a replay day</button>`);
dock.id = 'pdock';
($('timeline') || $('main')).after(dock);

const setQty = n => { const q = Math.max(1, Math.min(cap(), n)); $('qty').value = q; $('pdQ').textContent = q; A()?.drawTicket(); };
// contracts: one tap opens big quick picks, like a real broker's size ladder (LucidFlex 25K tops out at 20 MNQ)
const cap = () => +(A()?.S.meta?.settings?.max_contracts) || 5;
const qp = el('div', '', `<div class="qp-head"><span>Contracts</span><small id="qpCap"></small></div>
  <div class="qp-grid" id="qpGrid"></div>
  <div class="qp-step"><button data-d="-1" aria-label="One less">−</button><b id="qpN">2</b><button data-d="1" aria-label="One more">+</button></div>
  <div class="qp-max"><span>Your max</span><button data-m="-1" aria-label="Lower max">−</button><b id="qpMax">5</b><button data-m="1" aria-label="Raise max">+</button></div>`);
qp.id = 'qpick'; qp.hidden = true; document.body.append(qp);
const markQ = () => {
  const q = A()?.qty() ?? 1, m = cap(), picks = [...new Set([1, 2, 3, 4, 5, 6, 8, 10, 15, 20].filter(n => n <= m).concat(m))].sort((a, b) => a - b);
  $('qpGrid').innerHTML = picks.map(n => `<button data-q="${n}" class="${n === q ? 'on' : ''}">${n}</button>`).join('');
  $('qpGrid').style.gridTemplateColumns = `repeat(${Math.min(5, picks.length)}, 1fr)`;
  $('qpN').textContent = q; $('qpMax').textContent = m; $('qpCap').textContent = `MNQ · $2 a point each · max ${m}`;
};
$('pdQty').onclick = () => { buzz(); qp.hidden = !qp.hidden; markQ(); };
qp.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; buzz();
  if (b.dataset.q) { setQty(+b.dataset.q); qp.hidden = true; }
  else if (b.dataset.m) {   // your own size limit, saved in your settings (syncs with the Mac)
    const m = Math.max(1, Math.min(20, cap() + +b.dataset.m));
    A()?.api('/api/settings', {max_contracts: m}).then(meta => { if (meta) A().S.meta = meta; if ((A()?.qty() ?? 1) > m) setQty(m); markQ(); }); return;
  } else setQty((A()?.qty() ?? 1) + +b.dataset.d);
  markQ();
});
document.addEventListener('pointerdown', e => { if (!qp.hidden && !e.target.closest('#qpick, #pdQty')) qp.hidden = true; }, true);
$('pdSell').onclick = () => { buzz(); A()?.placeOrder(-1, 'market'); };
$('pdBuy').onclick = () => { buzz(); A()?.placeOrder(1, 'market'); };
$('pdFlat').onclick = () => { buzz(); A()?.send('/api/flatten', {}); };
$('pdAcct').onclick = () => openSheet('acct');
$('pdExits').onclick = () => openSheet('order');
$('pdTypes').onclick = () => { openSheet('order'); const lim = document.querySelector('#otype [data-t=limit]'); if (A()?.S.otype === 'market' && lim) lim.click(); };
$('pdStart').onclick = () => { buzz(); $('bNew').click(); };

// ------------------------------------------------------------------ sheets
const back2 = el('div'); back2.id = 'pback';
const sheet = el('div', '', `
  <div class="grab" id="psGrab"><h3 id="psTitle"></h3><button class="pbtn" id="psX" aria-label="Close">${IC.x}</button></div>
  <div class="body" id="psBody">
    <div class="part" id="ps-order"></div>
    <div class="part" id="ps-acct"><div id="psAcctHost"></div><div class="orbp"><div class="cap2">ORB+ today</div><div id="psOrb"></div></div></div>
    <div class="part" id="ps-more"></div>
  </div>`);
sheet.id = 'psheet';
document.body.append(back2, sheet);
// the real order panel and account manager move in here, so every button keeps working exactly as before
$('ps-order').append($('side'));
$('psAcctHost').append($('bottom'));
$('psOrb').append($('panel'));
const TITLES = {order: 'Order', acct: 'Account', more: 'Replay'};
let open = null;
function openSheet(name) {
  buzz(); open = name;
  for (const p of ['order', 'acct', 'more']) $('ps-' + p).hidden = p !== name;
  $('psTitle').textContent = TITLES[name];
  if (name === 'more') drawMore();
  if (name === 'order') A()?.drawTicket();
  sheet.style.transform = ''; $('psBody').scrollTop = 0;
  sheet.classList.add('on'); back2.classList.add('on');
}
function closeSheet() { open = null; sheet.style.transform = ''; sheet.classList.remove('on'); back2.classList.remove('on'); document.activeElement?.blur?.(); }
back2.onclick = closeSheet; $('psX').onclick = closeSheet;
// pull the sheet down to close it
let drag = null;
$('psGrab').addEventListener('pointerdown', e => { if (e.target.closest('button')) return; drag = {y: e.clientY, dy: 0}; sheet.style.transition = 'none'; $('psGrab').setPointerCapture?.(e.pointerId); });
$('psGrab').addEventListener('pointermove', e => { if (!drag) return; drag.dy = Math.max(0, e.clientY - drag.y); sheet.style.transform = `translateY(${drag.dy}px)`; });
const endDrag = () => { if (!drag) return; sheet.style.transition = ''; if (drag.dy > 90) closeSheet(); else sheet.style.transform = ''; drag = null; };
$('psGrab').addEventListener('pointerup', endDrag); $('psGrab').addEventListener('pointercancel', endDrag);
// sending an order from the sheet closes it so you see the fill on the chart
$('opSubmit').addEventListener('click', () => setTimeout(closeSheet, 120));
// the big dialogs (new day, report, journal, settings) sit above the sheet
for (const id of ['bNew', 'bInd', 'bJournal', 'bSettings']) $(id)?.addEventListener('click', closeSheet);

function drawMore() {
  const st = A()?.S.st, box = $('ps-more');
  const item = (id, icon, label, sub = '', cls = '') => `<button class="it ${cls}" data-do="${id}">${icon}<span>${label}</span>${sub ? `<small>${sub}</small>` : ''}</button>`;
  box.innerHTML = `
    <div class="pm-date">${st ? ($('dateChip').textContent || '') : 'No day loaded yet'}</div>
    ${st && !st.done ? `<div class="cap2">Jump to</div><div class="pm-jump">${[['930', '9:30'], ['1030', '10:30'], ['1130', '11:30'], ['1355', '1:55']].map(([k, t]) => `<button data-j="${k}">${t}</button>`).join('')}</div>` : ''}
    <div class="pm-list">
      ${item('new', IC.travel, 'Travel to a new day')}
      ${st && !st.done ? item('end', IC.flag, 'End day and grade it') : ''}
      ${item('reset', IC.reset, 'Reset chart view')}
      <div class="pm-hr"></div>
      ${item('ind', IC.ind, 'Indicators')}
      ${item('journal', IC.book, 'Journal')}
      ${item('set', IC.gear, 'Replay settings', 'fees, slippage, ORB+')}
      <div class="pm-hr"></div>
      ${item('home', IC.home, 'Back to Home')}
    </div>`;
}
$('ps-more').addEventListener('click', e => {
  const j = e.target.closest('[data-j]');
  if (j) { buzz(); closeSheet(); document.querySelector(`.jump [data-j="${j.dataset.j}"]`)?.click(); return; }
  const b = e.target.closest('[data-do]'); if (!b) return;
  buzz(); closeSheet();
  ({new: () => $('bNew').click(), end: () => $('bEnd').click(), reset: () => $('bReset').click(), ind: () => $('bInd').click(),
    journal: () => $('bJournal').click(), set: () => $('bSettings').click(), home: () => back.click()})[b.dataset.do]?.();
});

// ------------------------------------------------------------------ keep the dock in step with the engine
let last = '';
function draw() {
  const api = A(); if (!api) return;
  const st = api.S.st, f = api.fmt, us = api.usd, su = api.susd;
  const a = st?.account || api.S.meta?.account;
  const live = st && !st.done ? st.day_pnl : 0, lucid = a && a.mode !== 'practice';
  const q = api.qty(), p = st?.position || {qty: 0};
  const key = [st?.clock, st?.bid, st?.ask, st?.done, st?.day_pnl, p.qty, p.upnl, st?.orders?.length, a?.balance, a?.floor, a?.mode, q, api.S.brk, $('qtBuy').disabled].join('|');
  if (key === last) return; last = key;
  const mk = (st ? 1 : 0) + ':' + (st?.done ? 1 : 0) + ':' + (st?.date || st?.weekday || '');
  if (open === 'more' && mk !== draw.mk) drawMore();
  document.querySelector('#psheet .orbp').classList.toggle('empty', !$('panel').textContent.trim());
  draw.mk = mk;
  const has = !!st && !st.done;
  $('pdTrade').hidden = $('pdOpts').hidden = !has;
  $('pdTrade').style.display = has ? '' : 'none'; $('pdOpts').style.display = has ? '' : 'none';
  $('pdStart').hidden = has; $('pdStart').textContent = st?.done ? 'Next day' : 'Start a replay day';
  $('pdAcct').style.display = a ? '' : 'none';
  const cls = x => x > 0.004 ? 'pd-g' : x < -0.004 ? 'pd-r' : '';
  if (a) {
    const set = (i, k, v, c = '') => { $('pdK' + i).textContent = k; const b = $('pdV' + i); b.textContent = v; b.className = c; };
    set(1, 'Today', su(st ? st.day_pnl : 0), cls(st ? st.day_pnl : 0));
    if (lucid) {
      const room = a.balance + live - a.floor;
      set(2, 'Loss left', us(600 + live), 600 + live < 150 ? 'pd-r' : '');
      set(3, 'Room', us(room), room < 250 ? 'pd-r' : '');
    } else { set(2, 'Open', su(p.upnl || 0), cls(p.upnl || 0)); set(3, 'Equity', us(a.balance + live)); }
  }
  const n = st?.orders?.length || 0; $('pdOrd').hidden = !n; $('pdOrd').textContent = n + (n === 1 ? ' order' : ' orders');
  $('pdPos').hidden = !(has && p.qty);
  if (has && p.qty) {
    const s = $('pdSide'); s.textContent = `${p.qty > 0 ? 'Long' : 'Short'} ${Math.abs(p.qty)}`; s.className = 'side ' + (p.qty > 0 ? 'l' : 's');
    $('pdAvg').textContent = '@ ' + f(p.avg); const pl = $('pdPl'); pl.textContent = su(p.upnl); pl.className = 'pl ' + cls(p.upnl);
  }
  if (st) { $('pdBid').textContent = f(st.bid); $('pdAsk').textContent = f(st.ask); }
  $('pdQ').textContent = q; $('pdQs').textContent = `MNQ · $${q * 2}/pt`;
  $('pdSell').disabled = $('pdBuy').disabled = $('qtBuy').disabled;
  $('pdExitsV').textContent = {orb: 'ORB+', custom: 'Custom', none: 'None'}[api.S.brk] || 'ORB+';
}
setInterval(draw, 120);

// ------------------------------------------------------------------ chart: a 'Live' button when you've scrolled back in time
const live = el('button', '', 'Live <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>');
live.id = 'pLive'; live.hidden = true; $('chartArea').append(live);
live.onclick = () => { buzz(); A()?.chart.timeScale().scrollToRealTime(); live.hidden = true; };
const watchLive = () => { const api = A(); if (!api) return setTimeout(watchLive, 200);
  api.chart.timeScale().subscribeVisibleLogicalRangeChange(() => { const sp = api.chart.timeScale().scrollPosition(); live.hidden = !(sp < -3); }); };
watchLive();

// ------------------------------------------------------------------ chart: whole number prices on the axis so the scale stays slim
const tune = () => {
  const api = A(); if (!api) return setTimeout(tune, 200);
  const f = api.fmt;
  api.chart.applyOptions({localization: {priceFormatter: p => Math.abs(p - Math.round(p)) < 1e-9 ? f(p, 0) : f(p)}, rightPriceScale: {minimumWidth: 50},
    timeScale: {rightOffset: 4, barSpacing: 7}});
};
tune();
})();
