const http=require('http'),fs=require('fs'),p=require('path'),zlib=require('zlib');
const root=__dirname, port=process.env.PORT||3000;
const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.mjs':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.json':'application/json;charset=utf-8','.glb':'model/gltf-binary','.gltf':'model/gltf+json','.wasm':'application/wasm','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.mp4':'video/mp4','.ico':'image/x-icon','.map':'application/json'};
// text types worth compressing (binaries like glb/jpg/png/webp/mp4/wasm are already compressed)
const COMPRESS=new Set(['.html','.js','.mjs','.css','.json','.svg','.map','.wasm']);
const cache=new Map();           // path|enc -> Buffer (compressed once, reused)
function pickEnc(h){h=h||'';if(/\bbr\b/.test(h))return'br';if(/\bgzip\b/.test(h))return'gzip';return null;}
http.createServer((req,res)=>{try{
  let u=decodeURIComponent(req.url.split('?')[0]); if(u==='/'||u==='')u='/index.html';
  let fp=p.normalize(p.join(root,u)); if(!fp.startsWith(root)){res.writeHead(403);return res.end('no');}
  fs.stat(fp,(e,st)=>{
    if(e||!st.isFile()){ if(p.extname(fp)){res.writeHead(404);return res.end('404');} fp=p.join(root,'index.html'); return fs.stat(fp,()=>serve(fp)); }
    serve(fp,st);
  });
  function serve(f){
    const ext=p.extname(f).toLowerCase(), type=mime[ext]||'application/octet-stream';
    // cache: html short (so updates show), assets long
    const cc = ext==='.html' ? 'public,max-age=60' : 'public,max-age=604800';
    const base={'Content-Type':type,'Cache-Control':cc,'Access-Control-Allow-Origin':'*','Vary':'Accept-Encoding'};
    const enc = COMPRESS.has(ext) ? pickEnc(req.headers['accept-encoding']) : null;
    if(!enc){ res.writeHead(200,base); return fs.createReadStream(f).pipe(res); }
    const key=f+'|'+enc, hit=cache.get(key);
    const sendBuf=(buf)=>{ res.writeHead(200,{...base,'Content-Encoding':enc}); res.end(buf); };
    if(hit) return sendBuf(hit);
    fs.readFile(f,(er,data)=>{
      if(er){res.writeHead(500);return res.end('err');}
      const fn = enc==='br' ? zlib.brotliCompress : zlib.gzip;
      const opt = enc==='br' ? {params:{[zlib.constants.BROTLI_PARAM_QUALITY]:5}} : {level:6};
      fn(data,opt,(ee,out)=>{ if(ee){res.writeHead(200,base);return res.end(data);} if(out.length<data.length){cache.set(key,out);sendBuf(out);} else {res.writeHead(200,base);res.end(data);} });
    });
  }
}catch(err){res.writeHead(500);res.end('err');}}).listen(port,()=>console.log('zenit web (compressed) on '+port));
