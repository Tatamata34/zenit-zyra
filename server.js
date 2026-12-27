const http=require('http'),https=require('https'),fs=require('fs'),p=require('path'),zlib=require('zlib');
const root=__dirname, port=process.env.PORT||3000, KEY=process.env.SYNC_KEY||'';
const STATS_KEY=process.env.STATS_KEY||'';
function statsAuth(k){ return !!k && ((KEY&&k===KEY)||(STATS_KEY&&k===STATS_KEY)); }
const DATA='/data', STATUS=p.join(DATA,'status.json');
const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.mjs':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.json':'application/json;charset=utf-8','.glb':'model/gltf-binary','.gltf':'model/gltf+json','.wasm':'application/wasm','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.mp4':'video/mp4','.ico':'image/x-icon','.map':'application/json','.webmanifest':'application/manifest+json;charset=utf-8'};
const COMPRESS=new Set(['.html','.js','.mjs','.css','.json','.svg','.map','.wasm']);
const cache=new Map();
function pickEnc(h){h=h||'';if(/\bbr\b/.test(h))return'br';if(/\bgzip\b/.test(h))return'gzip';return null;}
const OK={free:1,res:1,sold:1};
// ---- floor numbering of 27.12.2026: homes start at floor 1 (old 2.x -> 1.x ... old 9.x -> 8.x); on the new floors 2 and 4 only .1 and .2 are still the same flat ----
const NUM=2, FIXED={'2.1':'sold','2.2':'sold','2.3':'sold','2.4':'free','2.5':'free','4.3':'free','4.4':'free','4.5':'free'};
function newId(id){ const m=/^([2-9])\.([1-6])$/.exec(id); if(!m) return id; const f=+m[1]-1; return (f===2||f===4)&&+m[2]>2?null:f+'.'+m[2]; }
function toNew(units){ const o={}; for(const k in units){ const n=newId(k); if(n) o[n]=units[k]; } return Object.assign(o,FIXED); }
try{ const d=JSON.parse(fs.readFileSync(STATUS,'utf8')); if(d.num!==NUM){ fs.writeFileSync(p.join(DATA,'status_para_27_12.json'),JSON.stringify(d)); fs.writeFileSync(STATUS,JSON.stringify({units:toNew(d.units||{}),updated:Date.now(),num:NUM})); } }catch(e){}
function readStatus(){ try{ return JSON.parse(fs.readFileSync(STATUS,'utf8')); }catch(e){ return {units:Object.assign({},FIXED),updated:0,num:NUM}; } }
// ---- visit statistics (private; IPs kept only for the owner's protected stats page) ----
const STATS=p.join(DATA,'stats.json');
let stats; try{ stats=JSON.parse(fs.readFileSync(STATS,'utf8')); }catch(e){ stats=null; }
if(!stats||typeof stats!=='object') stats={visits:0,days:{},apts:{},since:Date.now()};
stats.days=stats.days||{}; stats.apts=stats.apts||{}; stats.ips=stats.ips||{};
let statsDirty=false;
if(stats.num!==NUM){ try{ if(fs.existsSync(STATS)) fs.copyFileSync(STATS,p.join(DATA,'stats_para_27_12.json')); }catch(e){} const mv=(a)=>{ const o={}; for(const k in a||{}){ const n=newId(k)||('i vjeter '+k); o[n]=(o[n]||0)+a[k]; } return o; }; stats.apts=mv(stats.apts); for(const ip in stats.ips) stats.ips[ip].apts=mv(stats.ips[ip].apts); stats.num=NUM; statsDirty=true; }
function flushStats(){ if(!statsDirty)return; statsDirty=false; try{ fs.mkdirSync(DATA,{recursive:true}); fs.writeFileSync(STATS,JSON.stringify(stats)); }catch(e){} }
function today(){ return new Date().toISOString().slice(0,10); }
function clientIP(req){ const xf=(req.headers['x-forwarded-for']||'').split(',')[0].trim(); return (xf||req.socket.remoteAddress||'').replace(/^::ffff:/,'') || '?'; }
function ipRec(ip){ let r=stats.ips[ip]; if(!r){ r=stats.ips[ip]={v:0,last:'',apts:{}}; const ks=Object.keys(stats.ips); if(ks.length>3000){ ks.sort((a,b)=>(stats.ips[a].last<stats.ips[b].last?-1:1)); for(const k of ks.slice(0,ks.length-3000)) delete stats.ips[k]; } } geoLookup(ip,r); return r; }
function geoLookup(ip,rec){ // one lookup per IP: country + city for the owner's stats (diaspora targeting)
  if(rec.geo||!ip||/^(10\.|127\.|192\.168\.|::1|\?|172\.(1[6-9]|2\d|3[01])\.)/.test(ip))return; rec.geo=1;
  try{ const req=https.get('https://ipwho.is/'+encodeURIComponent(ip),{timeout:5000},(res)=>{ let b=''; res.on('data',c=>{b+=c; if(b.length>8000)req.destroy();}); res.on('end',()=>{ try{ const j=JSON.parse(b); if(j&&j.success){ rec.cc=j.country||''; rec.city=j.city||''; statsDirty=true; } }catch(e){} }); }); req.on('error',()=>{}); req.on('timeout',()=>req.destroy()); }catch(e){}
}
function bumpVisit(ip){ stats.visits=(stats.visits||0)+1; const d=today(); stats.days[d]=(stats.days[d]||0)+1; const keys=Object.keys(stats.days); if(keys.length>400){ keys.sort(); for(const k of keys.slice(0,keys.length-400)) delete stats.days[k]; } const r=ipRec(ip); r.v++; r.last=d; statsDirty=true; }
function bumpApt(id,ip){ if(!/^[A-Za-z0-9._-]{1,16}$/.test(id))return; stats.apts[id]=(stats.apts[id]||0)+1; const r=ipRec(ip); r.apts[id]=(r.apts[id]||0)+1; r.last=today(); statsDirty=true; }
function aptUnique(id){ let n=0; for(const ip in stats.ips){ if(stats.ips[ip].apts && stats.ips[ip].apts[id]) n++; } return n; }
setInterval(flushStats,20000).unref();

const srv=http.createServer((req,res)=>{try{
  let u=decodeURIComponent(req.url.split('?')[0]);
  // ---- status API ----
  if(u==='/api/status'){
    res.setHeader('Access-Control-Allow-Origin','*'); res.setHeader('Cache-Control','no-store');
    if(req.method==='OPTIONS'){ res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS'); res.setHeader('Access-Control-Allow-Headers','content-type,x-sync-key'); res.writeHead(204); return res.end(); }
    if(req.method==='GET'){ const d=readStatus(); res.writeHead(200,{'Content-Type':'application/json;charset=utf-8'}); return res.end(JSON.stringify(d)); }
    if(req.method==='POST'){
      if(!KEY || req.headers['x-sync-key']!==KEY){ res.writeHead(401); return res.end('{"ok":false}'); }
      let body=''; let big=false;
      req.on('data',c=>{ body+=c; if(body.length>512000){ big=true; req.destroy(); } });
      req.on('end',()=>{ if(big)return; try{
        const j=JSON.parse(body||'{}'); const inU=(j&&j.units)||{}; const u2={};
        for(const k in inU){ if(OK[inU[k]]) u2[k]=inU[k]; }
        try{ fs.mkdirSync(DATA,{recursive:true}); }catch(e){}
        // a program that does not send num:2 still uses the old floor numbers
        fs.writeFileSync(STATUS, JSON.stringify({units:+j.num===NUM?u2:toNew(u2),updated:Date.now(),num:NUM}));
        res.writeHead(200,{'Content-Type':'application/json'}); res.end('{"ok":true,"n":'+Object.keys(u2).length+'}');
      }catch(e){ res.writeHead(400); res.end('{"ok":false}'); } });
      return;
    }
    res.writeHead(405); return res.end('{"ok":false}');
  }
  // ---- track an apartment view (beacon from the web, fire-and-forget) ----
  if(u==='/api/track'){
    res.setHeader('Access-Control-Allow-Origin','*'); res.setHeader('Cache-Control','no-store');
    const q=req.url.split('?')[1]||''; const m=/(?:^|&)a=([^&]+)/.exec(q); if(m){ try{ bumpApt(decodeURIComponent(m[1]),clientIP(req)); }catch(e){} }
    res.writeHead(204); return res.end();
  }
  // ---- public view counts (for social proof on the page; NO IPs) ----
  if(u==='/api/views'){
    res.setHeader('Access-Control-Allow-Origin','*'); res.setHeader('Cache-Control','no-store');
    res.writeHead(200,{'Content-Type':'application/json;charset=utf-8'}); return res.end(JSON.stringify({apts:stats.apts}));
  }
  // ---- stats JSON (owner only, needs the key) ----
  if(u==='/api/stats'){
    res.setHeader('Cache-Control','no-store'); res.setHeader('Access-Control-Allow-Origin','*'); const q=req.url.split('?')[1]||''; const m=/(?:^|&)key=([^&]+)/.exec(q);
    if(!m || !statsAuth(decodeURIComponent(m[1]))){ res.writeHead(401); return res.end('{"ok":false}'); }
    const apts={}; for(const id of Object.keys(stats.apts).sort((a,b)=>stats.apts[b]-stats.apts[a])) apts[id]={t:stats.apts[id],u:aptUnique(id)};
    const countries={}; for(const ip in stats.ips){ const c=stats.ips[ip].cc; if(c) countries[c]=(countries[c]||0)+1; }
    const cList=Object.entries(countries).sort((a,b)=>b[1]-a[1]);
    const ipList=Object.entries(stats.ips).map(([ip,r])=>({ip,v:r.v,last:r.last,cc:r.cc||'',city:r.city||''})).sort((a,b)=>b.v-a.v).slice(0,80);
    res.writeHead(200,{'Content-Type':'application/json;charset=utf-8'});
    return res.end(JSON.stringify({visits:stats.visits||0,uniq:Object.keys(stats.ips).length,since:stats.since,days:stats.days,apts,countries:Object.fromEntries(cList),ips:ipList}));
  }
  // ---- stats page (owner opens /stats?key=...) ----
  if(u==='/stats'){
    res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'});
    return res.end('<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Statistika · Zenit</title><style>body{font-family:system-ui,Arial;margin:0;background:#0e1420;color:#eef2f8}h1{font-size:18px;padding:16px 18px;margin:0;background:#131a28}.w{padding:16px 18px;max-width:760px;margin:auto}.row{display:flex;gap:24px;flex-wrap:wrap;margin:6px 0 4px}.big{font-size:38px;font-weight:700;line-height:1}.m{color:#9fb0c8;font-size:13px}h2{font-size:14px;color:#9fb0c8;margin:22px 0 2px;font-weight:600}table{width:100%;border-collapse:collapse;margin-top:6px}td,th{text-align:left;padding:7px 8px;border-bottom:1px solid #223049;font-size:14px}th{color:#9fb0c8;font-weight:600}.bar{height:7px;background:#5a78c8;border-radius:4px;display:inline-block;vertical-align:middle;margin-right:7px}.err{color:#ff8080}code{color:#cdd9ee}</style><div class=w><h1>Statistika · Zenit Rezidence</h1><div id=o class=m>Duke ngarkuar…</div></div><script>(function(){var k=new URLSearchParams(location.search).get("key");var o=document.getElementById("o");if(!k){o.innerHTML="<span class=err>Mungon \\u00e7el\\u00e7si. Hape: /stats?key=...</span>";return;}fetch("api/stats?key="+encodeURIComponent(k),{cache:"no-store"}).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(d){var days=d.days||{};var ks=Object.keys(days).sort().slice(-14);var apts=d.apts||{};var ips=d.ips||[];var cs=d.countries||{};var max=1;for(var a in apts)if(apts[a].t>max)max=apts[a].t;var h="<div class=row><div><div class=big>"+(d.visits||0)+"</div><div class=m>vizita gjithsej</div></div><div><div class=big>"+(d.uniq||0)+"</div><div class=m>vizitor\\u00eb unik\\u00eb (sipas IP)</div></div></div><div class=m>qysh nga "+new Date(d.since).toLocaleDateString("sq")+"</div>";h+="<h2>Vizitat ditore</h2><table><tr><th>Dita</th><th>Vizita</th></tr>";ks.reverse().forEach(function(x){h+="<tr><td>"+x+"</td><td>"+days[x]+"</td></tr>"});h+="</table>";var ae=Object.entries(apts);if(ae.length){h+="<h2>Banesat m\\u00eb t\\u00eb shikuara</h2><table><tr><th>Banesa / nj\\u00e9sia</th><th>Shikime (unik\\u00eb)</th></tr>";ae.slice(0,40).forEach(function(e){h+="<tr><td>"+e[0]+"</td><td><span class=bar style=\\"width:"+Math.round(e[1].t/max*160)+"px\\"></span>"+e[1].t+" <span class=m>("+e[1].u+")</span></td></tr>"});h+="</table>"}var ce=Object.entries(cs);if(ce.length){h+="<h2>Nga cili shtet</h2><table><tr><th>Shteti</th><th>Vizitor\\u00eb</th></tr>";ce.forEach(function(e){h+="<tr><td>"+e[0]+"</td><td>"+e[1]+"</td></tr>"});h+="</table>"}if(ips.length){h+="<h2>Sipas IP-s\\u00eb (vet\\u00ebm ti e sheh)</h2><table><tr><th>IP</th><th>Vendi</th><th>Vizita</th><th>E fundit</th></tr>";ips.forEach(function(e){var loc=[e.city,e.cc].filter(Boolean).join(\", \");h+="<tr><td><code>"+e.ip+"</code></td><td class=m>"+(loc||\"—\")+"</td><td>"+e.v+"</td><td class=m>"+e.last+"</td></tr>"});h+="</table>"}o.innerHTML=h}).catch(function(){o.innerHTML="<span class=err>\\u00c7el\\u00e7si gabim ose s\\u2019ka t\\u00eb dh\\u00ebna.</span>"})})();</script>');
  }
  // ---- static files ----
  if(u==='/'||u==='')u='/index.html';
  if(u==='/index.html') bumpVisit(clientIP(req));
  let fp=p.normalize(p.join(root,u)); if(!fp.startsWith(root)){res.writeHead(403);return res.end('no');}
  fs.stat(fp,(e,st)=>{ if(e||!st.isFile()){ if(p.extname(fp)){res.writeHead(404);return res.end('404');} fp=p.join(root,'index.html'); return fs.stat(fp,()=>serve(fp)); } serve(fp,st); });
  function serve(f){
    const ext=p.extname(f).toLowerCase(), type=mime[ext]||'application/octet-stream';
    const cc=ext==='.html'?'public,max-age=60':'public,max-age=604800';
    const base={'Content-Type':type,'Cache-Control':cc,'Access-Control-Allow-Origin':'*','Vary':'Accept-Encoding'};
    const enc=COMPRESS.has(ext)?pickEnc(req.headers['accept-encoding']):null;
    if(!enc){ res.writeHead(200,base); return fs.createReadStream(f).pipe(res); }
    const key=f+'|'+enc, hit=cache.get(key); const sendBuf=(b)=>{ res.writeHead(200,{...base,'Content-Encoding':enc}); res.end(b); };
    if(hit)return sendBuf(hit);
    fs.readFile(f,(er,data)=>{ if(er){res.writeHead(500);return res.end('err');}
      const fn=enc==='br'?zlib.brotliCompress:zlib.gzip, opt=enc==='br'?{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:5}}:{level:6};
      fn(data,opt,(ee,out)=>{ if(ee){res.writeHead(200,base);return res.end(data);} if(out.length<data.length){cache.set(key,out);sendBuf(out);}else{res.writeHead(200,base);res.end(data);} }); });
  }
}catch(err){try{res.writeHead(500);res.end('err');}catch(e){}}});
srv.listen(port,()=>console.log('zenit web + status api on '+port));
// graceful shutdown: when Railway app-sleep/redeploy sends SIGTERM, exit 0 (no false "crash" email)
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>{try{flushStats();srv.close(()=>process.exit(0));setTimeout(()=>process.exit(0),3000).unref();}catch(e){process.exit(0);}});
