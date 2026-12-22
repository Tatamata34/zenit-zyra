const api=window.zenitNative;
const pane=document.querySelector('[data-op=visits]');
const tab=document.querySelector('[data-ot=visits]');
const states={new:'E re',confirmed:'E konfirmuar',changed:'Orar i ndryshuar',cancelled:'E anuluar'};
const channels={private:'Shënim privat',phone:'Telefonatë',email:'Email',whatsapp:'WhatsApp',meeting:'Takim'};
const ops={confirm:'Konfirmim',cancel:'Anulim',move:'Orar i ndryshuar',note:'Komunikim'};
pane.innerHTML=`<style>
#crm{display:grid;gap:14px;color:#f1f5fb;font-size:14px}
#crm .line{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
#crm input,#crm select,#crm textarea,#crm button,#crm a{font:inherit;color:inherit;background:#22354d;border:1px solid #ffffff20;border-radius:10px;padding:10px;min-width:0;max-width:100%}
#crm textarea{width:100%;resize:vertical}#crm button,#crm a{cursor:pointer}#crm button:hover,#crm button.active{border-color:#91cfca;background:#284652}
#crm .primary{background:#a1ded1;color:#0d2432;font-weight:700}
#crm .danger{color:#ffada9}#crm small,#crm time{color:#b3c5da}
#crm #board{display:grid;grid-template-columns:minmax(205px,1fr) minmax(0,2fr);gap:18px}
#crm #people{max-height:52vh;overflow:auto}
#crm #people button{display:grid;text-align:left;gap:5px;margin-bottom:7px;width:100%}
#crm #card{display:grid;align-content:start;gap:11px;background:#122238;padding:16px;border-radius:14px}
#crm #card,#crm #people{white-space:pre-wrap;overflow-wrap:anywhere}
#crm #notice{color:#ffce86}#crm #stats{color:#a1ded1}
#crm button:disabled{opacity:.55;cursor:wait}
@media(max-width:720px){#crm #board{grid-template-columns:1fr}#crm #people{max-height:170px}}
</style>
<div id="crm"><b id="stats"></b><div class="line">
<input id="query" type="search" placeholder="Emri, telefoni, emaili…" aria-label="Kërko klient">
<select id="filter" aria-label="Statusi"><option value="">Të gjitha statuset</option></select>
<select id="interest" aria-label="Njësia"><option value="">Të gjitha njësitë</option></select>
<button id="reload">Rifresko</button></div><div id="notice" role="status"></div>
<div id="board"><div id="people"></div><div id="card"></div></div></div>`;
const get=id=>pane.querySelector('#'+id);
const node=(tag,text='',cl='')=>{const e=document.createElement(tag);e.textContent=text;e.className=cl;return e};
const date=s=>s.slice(0,16).replace('T',' ');
const unit=r=>r.unit||'Pa përzgjedhje';
const notify=t=>get('notice').textContent=t;
let rows=[],selected=0,busy=false,epoch=0;
for(const [k,v] of Object.entries(states))get('filter').add(new Option(v,k));
function clear(){
  epoch++;rows=[];selected=0;
  for(const id of ['stats','people','card','notice'])get(id).replaceChildren();
  get('interest').length=1;get('query').value='';
}
function render(){
  const pool=rows.filter(r=>(!get('filter').value||r.state===get('filter').value)
    &&(!get('interest').value||unit(r)===get('interest').value)
    &&[r.name,r.phone,r.email,r.unit].join(' ').toLowerCase().includes(get('query').value.trim().toLowerCase()));
  const count=new Set(pool.map(r=>r.phone)).size;
  get('stats').textContent=count+' klientë   ·   '+pool.length+' kërkesa   ·   '+pool.filter(r=>r.state==='new').length+' të reja   ·   '+pool.filter(r=>r.state==='confirmed').length+' të konfirmuara';
  const list=get('people'),card=get('card');
  list.replaceChildren();card.replaceChildren();
  if(!pool.length){card.textContent='Nuk ka kërkesa për këtë përzgjedhje.';return}
  const r=pool.find(x=>x.id===selected)||pool[0];selected=r.id;
  for(const x of pool){
    const b=node('button','',''+(x===r?'active':''));
    b.append(node('b',x.name),node('small',unit(x)+' · '+states[x.state]),node('time',date(x.slot)));
    b.onclick=()=>{selected=x.id;render()};
    list.append(b);
  }
  const interests=[...new Set(rows.filter(x=>x.phone===r.phone).map(unit))];
  card.append(node('b',r.name+'   ·   '+states[r.state]),node('small','Interesimi sipas telefonit · '+interests.join(', ')));
  const contacts=node('div','','line');
  for(const [label,via] of [[r.phone,'tel'],['WhatsApp','wa'],[r.email,'email']]){
    if(!label)continue;
    const button=node('button',label);
    button.onclick=async()=>{
      const response=await api.visits({op:'contact',id:r.id,via});
      if(response.code===403){clear();return}
      if(response.code===422)return notify('WhatsApp kërkon prefiksin ndërkombëtar. Përdor telefonin.');
      notify(response.code===200?'Kontakti u hap jashtë panelit.':'Kontakti nuk u hap. Kontrollo lidhjen dhe aplikacionin.');
    };
    contacts.append(button);
  }
  card.append(contacts,node('b',unit(r)+' · '+(r.mode==='online'?'Online':'Vizitë fizike')+' · '+date(r.slot)+' (Kosovë)'));
  if(r.message)card.append(node('div',r.message));
  const slot=node('input');slot.type='datetime-local';slot.value=r.slot;slot.ariaLabel='Orari i ri';
  const note=node('textarea');note.placeholder='Shënim i brendshëm ose përmbledhje komunikimi';note.rows=2;note.maxLength=1500;
  const channel=node('select');
  for(const [k,v] of Object.entries(channels))channel.add(new Option(v,k));
  function button(label,op,cls=''){
    const b=node('button',label,cls);
    b.dataset.visitOp=op;
    b.onclick=async()=>{
      if(busy)return;
      if(op==='cancel'&&!confirm('Ta anulosh këtë vizitë?'))return;
      if(op==='note'&&!note.value.trim())return notify('Plotëso shënimin.');
      if(op==='move'&&slot.value===r.slot)return notify('Zgjidh një orar tjetër.');
      if(op==='confirm'&&slot.value!==r.slot)return notify('Ruaj orarin e ri para konfirmimit.');
      await request({op,id:r.id,rev:r.rev,slot:slot.value,note:note.value,channel:channel.value});
    };
    return b;
  }
  if(r.state!=='cancelled'){
    const line=node('div','','line');line.append(slot,button('Ndrysho orarin','move'));
    if(r.state!=='confirmed')line.append(button('Konfirmo','confirm','primary'));
    line.append(button('Anulo','cancel','danger'));card.append(line);
  }
  const log=node('div','','line');log.append(channel,button('Ruaj shënimin','note'));
  card.append(note,log,node('b','Historiku privat'));
  for(const h of r.history){
    card.append(node('small',date(h.at)+' UTC · '+h.actor+' · '+(h.action==='note'?channels[h.channel]:ops[h.action])+(h.action==='move'?' · '+date(h.old_slot)+' → '+date(h.slot):'')));
    if(h.note)card.append(node('div',(h.action!=='note'?channels[h.channel]+' · ':'')+h.note));
  }
  card.append(node('small',date(r.created)+' UTC · Kërkesa fillestare për '+date(r.preferred)));
}
async function request(q={op:'list'}){
  if(busy)return;
  busy=true;
  const generation=epoch;
  get('crm').inert=true;
  notify(q.op==='list'?'Po lexohen kërkesat…':'Në pritje të konfirmimit nga serveri…');
  try{
    let res=await api.visits(q);
    if(epoch!==generation)return;
    const saved=res.saved;
    if(saved)res=await api.visits({op:'list'});
    if(epoch!==generation)return;
    if(res.code===403){clear();return notify('Qasja kërkon pronarin ose administratorin.')}
    if(res.code===409)return notify('Kërkesa ka ndryshuar. Kopjo shënimin dhe rifresko listën.');
    if(res.code===400)return notify('Kontrollo orarin e ardhshëm dhe fushat.');
    if(!res.rows)throw Error();
    rows=res.rows;
    const sel=get('interest'),v=sel.value;
    sel.length=1;
    for(const u of new Set(rows.map(unit)))sel.add(new Option(u,u));
    sel.value=v;if(sel.selectedIndex<0)sel.selectedIndex=0;
    render();notify(saved?'Ndryshimi u ruajt në server.':'');
  }catch{if(generation===epoch)notify('Lidhja dështoi. Gjendja nuk është verifikuar. Rifresko para se të vazhdosh.')}
  finally{busy=false;get('crm').inert=false}
}
for(const id of ['query','filter','interest'])get(id).oninput=render;
tab.addEventListener('click',()=>request());
get('reload').onclick=()=>request();
api.onAuth(()=>clear());
window.addEventListener('pagehide',clear);
