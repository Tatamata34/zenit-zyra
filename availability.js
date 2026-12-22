// Office program (Zenit Rezidence 1.2.0) status authority. Same interface as before, so app.js is unchanged.
// user 22.12: program <-> website sync.
//  - OWNER PROGRAM (Electron, window.zenitNative present): the local database is the authority, exactly as before,
//    and every change is pushed to the online status box (POST /api/status, key injected by the shell via window.ZENIT_SYNC).
//  - PUBLIC WEBSITE / anything else: statuses are read from the online status box (GET /api/status) once, on open.
//  Only the status enum (free/res/sold) ever travels online — never names, prices or client data.
const labels = {sq:'Disponueshmëri e paverifikuar', en:'Availability unverified', de:'Verfügbarkeit ungeprüft'};
export const unknownLabel = (lang) => labels[lang] || labels.sq;
export function floorState(floor, get) {
  const states = floor.units.map((unit) => get(unit.id));
  return ['free', 'res', 'sold'].find((s) => states.includes(s)) || 'sold';
}
const docId = (id) => 'u-' + id.replace('.', '-');
let db = null, cur = {}, ids = [], cb = null, last = '';
const dbP = (async () => { const c = window.claude; if (!c || !c.use) return null; try { return await c.use('db'); } catch (e) { return null; } })();
const NATIVE = typeof window !== 'undefined' && !!window.zenitNative;          // the real office program
const SYNC = (typeof window !== 'undefined' && window.ZENIT_SYNC) || null;      // {url, key} — injected by the shell, web-excluded
const SYNC_GET = (SYNC && SYNC.url) || '/api/status';
export const revision = () => 0;
function emit() {
  if (!cb) return;
  const v = {}; for (const id of ids) v[id] = ['free', 'res', 'sold'].includes(cur[id]) ? cur[id] : 'free';
  const k = JSON.stringify(v); if (k === last) return; last = k; cb(v);
}
function pushAll() {   // owner program -> online status box (statuses only)
  if (!SYNC || !SYNC.url || !SYNC.key) return;
  try {
    const u = {}; for (const id in cur) if (['free', 'res', 'sold'].includes(cur[id])) u[id] = cur[id];
    fetch(SYNC.url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-sync-key': SYNC.key }, body: JSON.stringify({ units: u }) }).catch(() => {});
  } catch (e) {}
}
function pullWeb() {   // website -> read statuses from the online box
  fetch(SYNC_GET, { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).then((j) => {
    if (!j || !j.units) return; const n = {};
    for (const id of ids) { const st = j.units[id]; if (['free', 'res', 'sold'].includes(st)) n[id] = st; }
    cur = n; emit();
  }).catch(() => {});
}
export async function change(id, s) {
  const d = db || await dbP; if (!d) throw Error('read only');
  const prev = cur[id];
  cur = { ...cur, [id]: s }; emit();
  try { await d.collection('units').doc(docId(id)).set({ s, at: Date.now() }); }
  catch (e) { cur = { ...cur, [id]: prev }; emit(); throw e; }
}
export function subscribe(list, update) {
  ids = list; cb = update; emit();
  if (!NATIVE) { pullWeb(); return; }   // public website: statuses from the online box
  dbP.then((d) => {
    db = d; if (!d) return;
    const from = {}; for (const id of ids) from[docId(id)] = id;
    d.collection('units').onSnapshot((snap) => {
      const n = {};
      for (const dd of snap.docs) { const v = dd.data(); const id = from[dd.id]; if (id && v && ['free', 'res', 'sold'].includes(v.s)) n[id] = v.s; }
      cur = n; emit(); pushAll();   // keep the online box in step on startup and on every change
    }, () => {});
  });
}
