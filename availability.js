// Office program (Zenit Rezidence 1.2.0): the unit statuses come from the program's own data (db.json + the owner's
// local changes, through window.claude.use('db')), exactly as before. Same interface as the MASTER availability module,
// so app.js is unchanged. A unit without a stored status is free (the office program's rule since 12.12).
// user 22.12: program <-> website sync. On the WEB (no native db) the statuses are read once from the online status box
// (GET /api/status). In the OWNER PROGRAM (native db) every change is pushed to that box (POST, with a key the shell
// injects via window.ZENIT_SYNC). Only the status enum (free/res/sold) travels online — never names, prices or clients.
const labels = {sq:'Disponueshmëri e paverifikuar', en:'Availability unverified', de:'Verfügbarkeit ungeprüft'};
export const unknownLabel = (lang) => labels[lang] || labels.sq;
export function floorState(floor, get) {
  const states = floor.units.map((unit) => get(unit.id));
  return ['free', 'res', 'sold'].find((s) => states.includes(s)) || 'sold';
}
const docId = (id) => 'u-' + id.replace('.', '-');
let db = null, cur = {}, ids = [], cb = null, last = '';
const dbP = (async () => { const c = window.claude; if (!c || !c.use) return null; try { return await c.use('db'); } catch (e) { return null; } })();
const SYNC = (typeof window !== 'undefined' && window.ZENIT_SYNC) || null;   // {url, key} — only in the owner program (web-excluded)
const SYNC_GET = (typeof window !== 'undefined' && window.ZENIT_SYNC && window.ZENIT_SYNC.url) || '/api/status';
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
export async function change(id, s) {
  const d = db || await dbP; if (!d) throw Error('read only');
  const prev = cur[id];
  cur = { ...cur, [id]: s }; emit();
  try { await d.collection('units').doc(docId(id)).set({ s, at: Date.now() }); }
  catch (e) { cur = { ...cur, [id]: prev }; emit(); throw e; }
}
export function subscribe(list, update) {
  ids = list; cb = update; emit();
  dbP.then((d) => {
    db = d;
    if (!d) {   // WEB: read the statuses once from the online box
      fetch(SYNC_GET, { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).then((j) => {
        if (!j || !j.units) return; const n = {};
        for (const id of ids) { const st = j.units[id]; if (['free', 'res', 'sold'].includes(st)) n[id] = st; }
        cur = n; emit();
      }).catch(() => {});
      return;
    }
    const from = {}; for (const id of ids) from[docId(id)] = id;
    d.collection('units').onSnapshot((snap) => {
      const n = {};
      for (const dd of snap.docs) { const v = dd.data(); const id = from[dd.id]; if (id && v && ['free', 'res', 'sold'].includes(v.s)) n[id] = v.s; }
      cur = n; emit(); pushAll();   // owner program: keep the online box in step on startup and on every change
    }, () => {});
  });
}
