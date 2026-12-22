const http=require('http'),fs=require('fs'),p=require('path'),zlib=require('zlib');
const root=__dirname, port=process.env.PORT||3000, KEY=process.env.SYNC_KEY||'';
const DATA='/data', STATUS=p.join(DATA,'status.json');
const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.mjs':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.json':'application/json;charset=utf-8','.glb':'model/gltf-binary','.gltf':'model/gltf+json','.wasm':'application/wasm','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.mp4':'video/mp4','.ico':'image/x-icon','.map':'application/json'};
const COMPRESS=new Set(['.html','.js','.mjs','.css','.json','.svg','.map','.wasm']);
const cache=new Map();
function pickEnc(h){h=h||'';if(/\bbr\b/.test(h))return'br';if(/\bgzip\b/.test(h))return'gzip';return null;}
const OK={free:1,res:1,sold:1};
function readStatus(){ try{ return JSON.parse(fs.readFileSync(STATUS,'utf8')); }catch(e){ return {units:{},updated:0}; } }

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
        fs.writeFileSync(STATUS, JSON.stringify({units:u2,updated:Date.now()}));
        res.writeHead(200,{'Content-Type':'application/json'}); res.end('{"ok":true,"n":'+Object.keys(u2).length+'}');
      }catch(e){ res.writeHead(400); res.end('{"ok":false}'); } });
      return;
    }
    res.writeHead(405); return res.end('{"ok":false}');
  }
  // ---- static files ----
  if(u==='/'||u==='')u='/index.html';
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
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>{try{srv.close(()=>process.exit(0));setTimeout(()=>process.exit(0),3000).unref();}catch(e){process.exit(0);}});
