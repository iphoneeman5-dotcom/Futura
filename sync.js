// Futura sync: your phone and Mac save to one private GitHub repo (futura-data), free.
// It looks like the small database Futura already talks to: doc(path).get / set / onSnapshot and collection(name).onSnapshot.
// The key lives only on this device (Settings > Sync). Nothing here is shared with anyone.
(() => {
'use strict';
const KEY = 'futura.gh';
const cfg = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const API = 'https://api.github.com/repos/';
const b64 = s => btoa(unescape(encodeURIComponent(s)));
const unb64 = s => decodeURIComponent(escape(atob(s.replace(/\n/g, ''))));

function make(c) {
  const sha = {}, etag = {}, cache = {};
  const gh = (path, opt = {}) => fetch(API + c.repo + '/contents/' + path, {...opt, cache: 'no-store',
    headers: {Authorization: 'Bearer ' + c.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opt.headers || {})}});
  async function read(path) {
    const f = path + '.json';
    const r = await gh(f, {headers: etag[f] ? {'If-None-Match': etag[f]} : {}});
    if (r.status === 304) return cache[f];
    if (r.status === 404) { delete sha[f]; cache[f] = null; return null; }
    if (!r.ok) throw new Error('sync ' + r.status);
    const j = await r.json(); sha[f] = j.sha; etag[f] = r.headers.get('ETag');
    let txt = j.content ? unb64(j.content) : '';
    if (!txt && j.size) txt = await (await gh(f, {headers: {Accept: 'application/vnd.github.raw+json'}})).text();
    cache[f] = txt ? JSON.parse(txt) : null;
    return cache[f];
  }
  // writes are gathered and sent at most every 20 seconds per file (and right away when you leave the app),
  // so a busy replay doesn't hammer GitHub
  const pend = {}, timer = {}, last = {};
  async function put(path, obj) {
    const f = path + '.json', body = s => JSON.stringify({message: 'futura: ' + path, content: b64(JSON.stringify(obj)), ...(s ? {sha: s} : {})});
    for (let i = 0; i < 3; i++) {
      if (!(f in sha)) { const g = await gh(f); if (g.ok) sha[f] = (await g.json()).sha; }
      const r = await gh(f, {method: 'PUT', body: body(sha[f])});
      if (r.ok) { const j = await r.json(); sha[f] = j.content.sha; cache[f] = obj; delete etag[f]; return true; }
      if (r.status === 409 || r.status === 422) { delete sha[f]; continue; }   // someone else saved first: get the newest and try again
      throw new Error('sync ' + r.status);
    }
    return false;
  }
  function flush(path) { clearTimeout(timer[path]); if (!(path in pend)) return; const o = pend[path]; delete pend[path]; last[path] = Date.now(); put(path, o).catch(() => { if (!(path in pend)) pend[path] = o; }); }
  function queue(path, obj) {
    pend[path] = obj; clearTimeout(timer[path]);
    const wait = Math.max(1500, 20000 - (Date.now() - (last[path] || 0)));
    timer[path] = setTimeout(() => flush(path), wait);
  }
  const flushAll = () => Object.keys(pend).forEach(flush);
  addEventListener('pagehide', flushAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushAll(); });
  const snap = d => ({exists: d != null, data: () => d});
  const poll = (fn, cb, err, ms = 30000) => { let off = false; const run = async () => { if (off) return; try { cb(await fn()); } catch (e) { err && err(e); } }; run(); const t = setInterval(() => { if (!document.hidden) run(); }, ms); return () => { off = true; clearInterval(t); }; };
  return {
    doc: path => ({
      get: async () => snap(await read(path)),
      set: async obj => { path.startsWith('private/auth') ? await put(path, obj) : queue(path, obj); },
      onSnapshot: (cb, err) => poll(async () => snap(await read(path)), cb, err),
    }),
    collection: name => {
      const q = {orderBy: () => q, limit: () => q,
        onSnapshot: (cb, err) => poll(async () => { const a = (await read(name)) || []; return {docs: a.map(x => ({id: x.id, data: () => x}))}; }, cb, err)};
      return q;
    },
    flush: flushAll,
    save: put,
  };
}

// Futura asks for this when it starts; no key saved means it stays on this device only
window.FUTURA_DB = async () => { const c = cfg(); return c?.token && c?.repo ? make(c) : null; };

// ------------------------------------------------------------------ Settings > Sync
const set = document.getElementById('fset'); if (!set) return;
const PY = !!window.FUTURA_PY;   // Mac app: the Python side keeps the key and does the syncing
const mac = b => fetch('/api/futura/sync', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(b || {})}).then(r => r.json());
const row = document.createElement('div'); row.className = 'rowx'; row.style.display = 'block';
async function state() {
  if (PY) { try { return await mac({}); } catch { return {on: false}; } }
  const c = cfg(); return {on: !!c?.token, repo: c?.repo};
}
async function draw(msg = '') {
  const s = await state();
  const sub = s.on ? `On · ${(s.repo || '').split('/')[1] || 'futura-data'}${s.error ? ' · ' + s.error : s.last_ok ? ' · synced ' + s.last_ok : ''}` : 'Off · progress stays on this device';
  row.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:12px">
      <div>Sync<small>${sub}</small></div>
      <button class="btn2" id="syBtn">${s.on ? 'Turn off' : 'Connect'}</button></div>
    <div id="syForm" hidden style="margin-top:10px">
      <input type="password" id="syTok" placeholder="Paste your Futura key" autocomplete="off" autocapitalize="off" spellcheck="false">
      <input type="text" id="syRepo" value="${s.repo || 'iphoneeman5-dotcom/futura-data'}" autocapitalize="off" spellcheck="false">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px"><small id="syMsg" style="color:var(--f-mute)">${msg}</small><button class="btn2 ink" id="syGo">Connect</button></div>
    </div>${msg && s.on ? `<small style="color:var(--f-mute)">${msg}</small>` : ''}`;
  row.querySelector('#syBtn').onclick = async () => {
    if (s.on) { if (PY) await mac({action: 'off'}); else localStorage.removeItem(KEY); draw('Sync is off. Your progress stays on this device.'); return; }
    row.querySelector('#syForm').hidden = false; row.querySelector('#syTok').focus();
  };
  row.querySelector('#syGo').onclick = async () => {
    const token = row.querySelector('#syTok').value.trim(), repo = row.querySelector('#syRepo').value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\/$/, '');
    const m = row.querySelector('#syMsg');
    if (!token || !/^[\w.-]+\/[\w.-]+$/.test(repo)) { m.textContent = 'Paste the key and the repo name'; return; }
    m.textContent = 'Checking…';
    if (PY) {
      try { const r = await mac({action: 'connect', token, repo}); if (!r.ok) { m.textContent = r.msg || 'Try again'; return; } } catch { m.textContent = 'Try again'; return; }
      draw('Connected. Your Mac and phone now share progress.'); return;
    }
    try {
      const r = await fetch(API + repo, {cache: 'no-store', headers: {Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json'}});
      if (r.status === 401) { m.textContent = "That key didn't work. Copy it again"; return; }
      if (r.status === 404) { m.textContent = "Can't see that repo. Check the key has access to it"; return; }
      if (!r.ok) { m.textContent = 'GitHub said ' + r.status + '. Try again'; return; }
      const j = await r.json();
      if (!j.permissions?.push) { m.textContent = 'The key can read but not save. Set Contents to Read and write'; return; }
      localStorage.setItem(KEY, JSON.stringify({token, repo}));
      // first time: bring this device's progress along if the repo is still empty
      const db = await window.FUTURA_DB();
      for (const [path, k] of [['private/replay', 'futura.replay'], ['private/auth', 'futura.auth']]) {
        const have = await db.doc(path).get();
        const mine = JSON.parse(localStorage.getItem(k) || 'null');
        if (!have.exists && mine) await db.save(path, mine);
      }
      m.textContent = 'Connected. Reopening…';
      setTimeout(() => location.reload(), 900);
    } catch { m.textContent = "Couldn't reach GitHub. Check your signal"; }
  };
}
draw();
// refresh the status line whenever Settings opens
new MutationObserver(() => { if (set.open) draw(); }).observe(set, {attributes: true, attributeFilter: ['open']});
const lockRow = [...set.querySelectorAll('.rowx')].find(r => /Lock now/.test(r.textContent));
set.insertBefore(row, lockRow || set.lastElementChild);
})();
