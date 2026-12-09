"use strict";
const E = Engine, P = E.P;
const $ = (s, r=document) => r.querySelector(s);
const h = (tag, attrs={}, ...kids) => { const el=document.createElement(tag);
  for (const k in attrs){ const v=attrs[k]; if (v==null||v===false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k==='class') el.className=v; else if (k==='style') el.style.cssText=v; else el.setAttribute(k, v===true?'':v); }
  for (const c of kids.flat()) if (c!=null && c!==false) el.append(c.nodeType?c:document.createTextNode(c));
  return el; };
const NS='http://www.w3.org/2000/svg';
const s = (tag, attrs={}) => { const el=document.createElementNS(NS,tag); for (const k in attrs) if (attrs[k]!=null) el.setAttribute(k, attrs[k]); return el; };
const cap = p => p[0].toUpperCase()+p.slice(1);
const fullName = loc => { const [p,c]=loc.split('/'); return E.PROV[p][0] + (c?` (${{nc:'north coast',sc:'south coast',ec:'east coast'}[c]})`:''); };

// ---------- state ----------
const POWERS = E.POWERS;
let db=null, B=null, me={id:null, name:''}, authState='loading'; // loading | signedout | needname | ready | unconfigured
let games=[], gamesUnsub=null;
let gid=null, game=null, subs=[];
let orderDocs={}, readyDocs={}; // power -> data for current phase
let history=[], press=[];
let names={};
let draft={}, saveTimers={};
let activePower=null, sel=null, viewHist=null, showLast=false;
let resolving=false, booted=false, draftTouched={}, busy=false;
let mapEl=null, vb={x:0,y:0,w:GEO.W,h:GEO.H}, vbInit=false, dragMoved=false, flashMsg=null, ordersUnsub=null, readyUnsub=null;

// ---------- boot & auth ----------
const root=$('#app');
render();
function whenBackend(){ return window.backend ? Promise.resolve(window.backend) : new Promise(r=>window.addEventListener('backend-ready',()=>r(window.backend),{once:true})); }
whenBackend().then(b=>{
  B=b; db=b.db;
  if (!b.configured){ authState='unconfigured'; booted=true; render(); return; }
  b.onAuth(async u=>{
    if (!u){ me={id:null,name:''}; authState='signedout'; teardown(); booted=true; render(); return; }
    me.id=u.uid; me.name=await b.myName().catch(()=> '');
    if (!me.name && u.displayName){ try{ await b.setName(u.displayName); me.name=u.displayName; }catch(e){} }
    authState = me.name ? 'ready' : 'needname'; booted=true;
    if (authState==='ready') startSession(); else render();
  });
});
function startSession(){ names[me.id]=me.name; if (!gamesUnsub) subscribeGames(); route(); }
function teardown(){ if (gamesUnsub){ gamesUnsub(); gamesUnsub=null; } subs.forEach(u=>u()); subs=[]; gid=null; game=null; }
window.addEventListener('hashchange', ()=>{ if (authState==='ready') route(); });
async function signIn(kind){ try{ busy=true; render(); await (kind==='google'?B.signInGoogle():B.signInGuest()); }catch(e){ flash(e.code==='auth/popup-closed-by-user'?'Sign-in was cancelled.':'Sign-in didn’t work. Try again, or continue as a guest.'); } finally { busy=false; render(); } }
async function saveName(n){ n=n.trim(); if (!n) return; try{ await B.setName(n); me.name=n; names[me.id]=n; if (authState!=='ready'){ authState='ready'; startSession(); } else render(); }catch(e){ flash('Your name didn’t save. Try again.'); } }

function route(){
  const m = location.hash.match(/^#g-([A-Za-z0-9_-]+)$/);
  const next = m ? m[1] : null;
  if (next!==gid){ openGame(next); } else render();
}
function go(id){ if (id) location.hash='#g-'+id; else { if (location.hash) location.hash=''; openGame(null); } }

function subscribeGames(){
  gamesUnsub = db.collection('games').orderBy('createdAt','desc').limit(100).onSnapshot(snap=>{
    games = snap.docs.map(d=>({id:d.id, ...d.data()}));
    resolveNames(games.flatMap(g=>Object.values(g.seats||{}).concat(g.createdBy)).filter(Boolean));
    if (!gid) render();
  }, err=>{ console.warn(err); flash('Couldn’t load games. Check that the database rules are deployed.'); });
}

async function resolveNames(ids){
  const need=[...new Set(ids)].filter(id=>!(id in names)); if (!need.length) return;
  try{ const ps=await B.profiles(need); for (const id of need) names[id]=(ps[id]&&ps[id].name)||''; render(); }catch(e){}
}
const nameOf = id => !id ? '' : id===me.id ? 'You' : (names[id]||'A player');

function openGame(id){
  subs.forEach(u=>u()); subs=[]; ordersUnsub=readyUnsub=null; gid=id; game=null; orderDocs={}; readyDocs={}; history=[]; press=[]; draft={}; draftTouched={}; sel=null; viewHist=null; showLast=false; activePower=null; vb={x:0,y:0,w:GEO.W,h:GEO.H}; vbInit=false;
  if (!id || !db || authState!=='ready'){ render(); return; }
  subs.push(db.doc('games/'+id).onSnapshot(snap=>{
    const prevKey = game && game.phaseKey;
    game = snap.exists ? {id, ...snap.data()} : {missing:true};
    if (game.seats) resolveNames(Object.values(game.seats).filter(Boolean));
    const mine=myPowers(); if (!mine.includes(activePower)) activePower=mine[0]||null;
    if (prevKey!==game.phaseKey || !ordersUnsub){ draft={}; draftTouched={}; sel=null; subscribePhase(); if (prevKey && game.lastReport) showLast=true; }
    render(); maybeResolve();
  }, err=>{ console.warn(err); }));
  subs.push(db.collection(`games/${id}/history`).orderBy('n','asc').onSnapshot(snap=>{ history=snap.docs.map(d=>d.data()); render(); }, e=>console.warn(e)));
  subs.push(db.collection(`games/${id}/press`).orderBy('at','desc').limit(80).onSnapshot(snap=>{ press=snap.docs.map(d=>d.data()).reverse(); renderTalk(); }, e=>console.warn(e)));
}
function subscribePhase(){
  for (const u of [ordersUnsub, readyUnsub]) if (u){ u(); subs=subs.filter(x=>x!==u); }
  ordersUnsub=readyUnsub=null; orderDocs={}; readyDocs={};
  if (!game || !game.phaseKey || game.status!=='active') return;
  const pk=game.phaseKey;
  // Security rules only let you read your own orders.
  ordersUnsub = db.collection(`games/${gid}/orders`).where('phaseKey','==',pk).where('by','==',me.id).onSnapshot(snap=>{
    orderDocs={}; snap.docs.forEach(d=>{ const x=d.data(); orderDocs[x.power]=x; });
    for (const pw of myPowers()) if (!draftTouched[pw] && orderDocs[pw]) draft[pw]=clone(phaseType()==='adjustments' ? orderDocs[pw].adj||[] : orderDocs[pw].orders||{});
    render();
  }, e=>console.warn(e));
  readyUnsub = db.collection(`games/${gid}/readiness`).where('phaseKey','==',pk).onSnapshot(snap=>{
    readyDocs={}; snap.docs.forEach(d=>{ const x=d.data(); readyDocs[x.power]=x; });
    render(); maybeResolve();
  }, e=>console.warn(e));
  subs.push(ordersUnsub, readyUnsub);
}
const clone = x => JSON.parse(JSON.stringify(x));
function myPowers(){ if (!game || !game.seats || !me.id) return []; return POWERS.filter(p=>game.seats[p]===me.id); }
function isHost(){ return !!(game && me.id && game.createdBy===me.id); }
function seated(p){ return !!(game.seats && game.seats[p]); }
function required(){ if (!game || !game.state) return []; return E.powersToAct(game.state).filter(seated); }
function isReady(p){ const d=readyDocs[p]; return !!(d && d.ready && game.seats[p]===d.by); }

// ---------- actions (board changes go through the server) ----------
async function api(body, quiet){
  try{ return await B.api(body); }
  catch(e){ if (!quiet) flash(e.userMessage || 'The server didn’t respond. Check your connection and try again.'); return null; }
}
async function createGame(name, days){ const r=await api({action:'create', name, turnDays:days}); if (r&&r.id) go(r.id); }
const takeSeat = p => api({action:'take', gid, power:p});
const leaveSeat = p => api({action:'leave', gid, power:p});
const startGame = () => api({action:'start', gid});
async function deleteGame(){ if (!confirm(`Delete “${game.name}” for everyone? This can’t be undone.`)) return; const r=await api({action:'delete', gid}); if (r) go(null); }
async function declareDraw(){ if (!confirm('End the game as a draw shared by every power still on the board?')) return; await api({action:'draw', gid}); }
function writeError(e){ return e && e.code==='permission-denied' ? 'That didn’t save: this turn may have just ended, or your seat changed. Reload to see the latest.' : 'That didn’t save. Check your connection and try again.'; }
function flash(m){ flashMsg=m; render(); setTimeout(()=>{ if(flashMsg===m){ flashMsg=null; render(); } }, 6000); }
function gameLink(){ return `${location.href.split('#')[0]}#g-${gid}`; }
async function copyText(text){
  if (navigator.clipboard && typeof navigator.clipboard.writeText==='function'){
    try { await navigator.clipboard.writeText(text); return; } catch (e) {}
  }
  const field=document.createElement('textarea');
  field.value=text; field.setAttribute('readonly',''); field.style.position='fixed'; field.style.opacity='0';
  document.body.append(field); field.select();
  const copied=document.execCommand('copy');
  field.remove();
  if (!copied) throw new Error('Copy failed');
}
async function copyGameLink(e){
  const button=e.currentTarget, label=button.textContent;
  button.disabled=true;
  try {
    await copyText(gameLink());
    button.textContent='Copied';
    button.setAttribute('aria-label','Game link copied');
    setTimeout(()=>{ if (!button.isConnected) return; button.textContent=label; button.setAttribute('aria-label','Copy game link'); },1800);
  } catch (err) {
    flash('Couldn’t copy the game link. Copy it from your browser’s address bar instead.');
  } finally {
    button.disabled=false;
  }
}

function phaseType(){ return game && game.state ? game.state.type : null; }
function draftFor(p){ if (!(p in draft)) draft[p] = phaseType()==='adjustments' ? [] : {}; return draft[p]; }
function changed(p){
  draftTouched[p]=true;
  if (isReady(p)) setReady(p,false); // editing withdraws a submission
  queueSave(p);
  render();
}
async function saveOrders(p){
  const pk=game.phaseKey; const body={phaseKey:pk, power:p, by:me.id, at:Date.now()};
  if (phaseType()==='adjustments') body.adj=draftFor(p); else body.orders=draftFor(p);
  await db.doc(`games/${gid}/orders/${pk}_${p}`).set(body);
}
function queueSave(p){ clearTimeout(saveTimers[p]); saveTimers[p]=setTimeout(()=>saveOrders(p).catch(e=>flash(writeError(e))), 600); }
async function setReady(p, ready){ const pk=game.phaseKey; await db.doc(`games/${gid}/readiness/${pk}_${p}`).set({phaseKey:pk, power:p, by:me.id, at:Date.now(), ready}); }
async function submit(p){
  clearTimeout(saveTimers[p]);
  try{ await saveOrders(p); await setReady(p,true); }catch(e){ return flash(writeError(e)); }
  maybeResolve();
}
let lastResolveTry='';
async function maybeResolve(force=false){
  if (!B || !game || game.status!=='active' || resolving) return;
  const need=required();
  if (!force && need.some(p=>!isReady(p))) return;
  const key=game.phaseKey+'|'+need.map(p=>readyDocs[p]&&readyDocs[p].at).join(',');
  if (!force && key===lastResolveTry) return; // already asked the server for this exact situation
  lastResolveTry=key; resolving=true;
  try{ await api({action:'resolve', gid, force}, !force); } finally { resolving=false; }
}
async function sendTalk(text, from){
  const id=Date.now().toString(36)+Math.random().toString(36).slice(2,8);
  try{ await db.doc(`games/${gid}/press/${id}`).set({text:text.slice(0,600), from, uid:me.id, at:Date.now()}); }catch(e){ flash(writeError(e)); }
}

// ---------- order helpers ----------
function unitsNow(){ return viewHist!=null ? history[viewHist].state.units : game.state.units; }
function unitAt(p){ return game.state.units.find(u=>P(u.loc)===p); }
function occupiedSeaFleets(){ return new Set(game.state.units.filter(u=>u.type==='F'&&E.isSea(P(u.loc))).map(u=>P(u.loc))); }
function moveTargets(u){ // -> Map(prov -> {convoy:bool, locs:[...] })
  const m=new Map(); const p=P(u.loc);
  if (u.type==='A'){
    for (const q of E.armyAdj[p]) m.set(q,{convoy:false,locs:[q]});
    if (E.isCoast(p)){ const seas=occupiedSeaFleets(); if (seas.size) for (const q in E.PROV) if (q!==p && E.isCoast(q) && !m.has(q) && E.seaRouteExists(p,q,seas)) m.set(q,{convoy:true,locs:[q]}); }
  } else for (const l of E.fleetAdj[u.loc]||[]){ const q=P(l); if (!m.has(q)) m.set(q,{convoy:false,locs:[]}); m.get(q).locs.push(l); }
  return m;
}
function supportDests(sup, target){
  const res=new Set(); const tp=P(target.loc);
  if (E.canReach(sup,tp)) res.add(tp);
  for (const q of moveTargets(target).keys()) if (q!==P(sup.loc) && E.canReach(sup,q)) res.add(q);
  return res;
}
function convoyDests(fleet, army){ const res=new Set(); const seas=occupiedSeaFleets(); const ap=P(army.loc);
  for (const q in E.PROV) if (q!==ap && E.isCoast(q) && E.seaRouteExists(ap,q,seas)) res.add(q); return res; }

// selection hint + highlight sets
function selectionState(){
  const res={hl:new Set(), hlc:new Set(), hint:null, selProv:null};
  if (!sel || viewHist!=null || !game || game.status!=='active') return res;
  const t=phaseType();
  if (t==='movement'){
    const u=unitAt(sel.prov); if (!u) return res; res.selProv=sel.prov;
    const un=`${u.type} ${E.PROV[sel.prov][0]}`;
    if (sel.mode==='move'){ for (const [q,i] of moveTargets(u)) (i.convoy?res.hlc:res.hl).add(q); res.hint=`Pick where ${un} moves. Tap it again to hold.${u.type==='A'&&res.hlc.size?' Lightly shaded spots need a convoy.':''}`; }
    if (sel.mode==='support'){ if (!sel.target){ res.hint=`Pick the unit ${un} supports.`; game.state.units.forEach(x=>{ if (P(x.loc)!==sel.prov && supportDests(u,x).size) res.hl.add(P(x.loc)); }); }
      else { const tu=unitAt(sel.target); supportDests(u,tu).forEach(q=>res.hl.add(q)); res.hint=`Pick where ${tu.type} ${E.PROV[sel.target][0]} is going, or tap it to support it holding.`; } }
    if (sel.mode==='convoy'){ if (!sel.target){ res.hint=`Pick the army ${un} carries.`; game.state.units.forEach(x=>{ if (x.type==='A'&&E.isCoast(P(x.loc))&&convoyDests(u,x).size) res.hl.add(P(x.loc)); }); }
      else { const tu=unitAt(sel.target); convoyDests(u,tu).forEach(q=>res.hl.add(q)); res.hint=`Pick where the army lands.`; } }
  } else if (t==='retreats'){
    const d=game.state.dislodged.find(x=>P(x.loc)===sel.prov); if (!d) return res; res.selProv=sel.prov;
    d.options.forEach(l=>res.hl.add(P(l))); res.hint=`Pick where ${d.type} ${E.PROV[sel.prov][0]} retreats, or disband it.`;
  }
  return res;
}
function setOrder(p, o){ const d=draftFor(activePower); if (o) d[p]=o; else delete d[p]; sel=null; changed(activePower); }

function onProvClick(p, ev){
  closePop();
  if (!game || game.status!=='active' || viewHist!=null || !activePower) return;
  const t=phaseType();
  if (t==='movement'){
    const own = unitAt(p) && unitAt(p).power===activePower;
    if (!sel){ if (own){ sel={prov:p, mode:'move'}; render(); } return; }
    const u=unitAt(sel.prov);
    if (sel.mode==='move'){
      if (p===sel.prov){ setOrder(p,{t:'H'}); return; }
      const mt=moveTargets(u); const i=mt.get(p);
      if (i){ if (i.locs.length>1) return choose(ev, i.locs.map(l=>[fullName(l).replace(/^.*\(/,'').replace(')',''), ()=>setOrder(sel.prov,{t:'M',to:l})]));
        setOrder(sel.prov, i.convoy?{t:'M',to:i.locs[0],convoy:true}:{t:'M',to:i.locs[0]}); return; }
      if (own){ sel={prov:p,mode:'move'}; render(); return; }
      sel=null; render(); return;
    }
    if (sel.mode==='support'){
      if (!sel.target){ const x=unitAt(p); if (x && p!==sel.prov && supportDests(u,x).size){ sel.target=p; render(); } return; }
      const tu=unitAt(sel.target); if (supportDests(u,tu).has(p)){ setOrder(sel.prov,{t:'S',unit:sel.target,to:p===sel.target?null:p}); } return;
    }
    if (sel.mode==='convoy'){
      if (!sel.target){ const x=unitAt(p); if (x&&x.type==='A'&&E.isCoast(p)){ sel.target=p; render(); } return; }
      if (convoyDests(u,unitAt(sel.target)).has(p)){ const sp=sel.prov, tp=sel.target; setOrder(sp,{t:'C',unit:tp,to:p});
        // also order the army if it's ours and has no order to there yet
        const a=unitAt(tp); const d=draftFor(activePower); if (a.power===activePower && !(d[tp]&&d[tp].t==='M'&&P(d[tp].to)===p)){ d[tp]={t:'M',to:p,convoy:true}; changed(activePower); } }
      return;
    }
  }
  if (t==='retreats'){
    const mine=game.state.dislodged.find(x=>P(x.loc)===p && x.power===activePower);
    if (!sel){ if (mine){ sel={prov:p}; render(); } return; }
    const d=game.state.dislodged.find(x=>P(x.loc)===sel.prov);
    const locs=d.options.filter(l=>P(l)===p);
    if (locs.length>1) return choose(ev, locs.map(l=>[fullName(l), ()=>setOrder(sel.prov,{t:'R',to:l})]));
    if (locs.length===1){ setOrder(sel.prov,{t:'R',to:locs[0]}); return; }
    if (mine){ sel={prov:p}; render(); return; }
    sel=null; render(); return;
  }
  if (t==='adjustments'){
    const need=E.adjustmentNeeds(game.state)[activePower]; const list=draftFor(activePower);
    if (need>0){
      const idx=list.findIndex(o=>P(o.loc)===p);
      if (idx>=0){ list.splice(idx,1); changed(activePower); return; }
      if (!E.buildSlots(game.state,activePower).includes(p)) return;
      if (list.length>=need) return flash(`You can build ${need} unit${need>1?'s':''}. Remove one first.`);
      const opts=E.buildOptions(p);
      const add=o=>{ list.push({t:'B',type:o.type,loc:o.loc}); changed(activePower); };
      if (opts.length===1) return add(opts[0]);
      return choose(ev, opts.map(o=>[o.type==='A'?'Army':`Fleet${o.loc.includes('/')?' · '+fullName(o.loc).replace(/^.*\(/,'').replace(')',''):''}`, ()=>add(o)]));
    }
    if (need<0){
      const u=unitAt(p); if (!u || u.power!==activePower) return;
      const idx=list.findIndex(o=>o.prov===p);
      if (idx>=0) list.splice(idx,1); else { if (list.length>=-need) return flash(`Disband exactly ${-need}. Remove one first.`); list.push({t:'D',prov:p}); }
      changed(activePower);
    }
  }
}
function choose(ev, items){
  closePop(); const wrap=$('.mapwrap'); const r=wrap.getBoundingClientRect();
  const pop=h('div',{class:'pop',role:'menu'}, items.map(([label,fn])=>h('button',{role:'menuitem',onclick:()=>{closePop(); fn();}},label)));
  pop.style.left=Math.min(ev.clientX-r.left+8, r.width-170)+'px'; pop.style.top=Math.min(ev.clientY-r.top+8, r.height-120)+'px';
  wrap.append(pop); pop.querySelector('button').focus();
}
function closePop(){ document.querySelectorAll('.pop').forEach(x=>x.remove()); }
document.addEventListener('keydown', e=>{ if (e.key==='Escape'){ closePop(); if (sel){ sel=null; render(); } } });

// ---------- map ----------

function buildMap(){
  const svg=s('svg',{viewBox:`0 0 ${GEO.W} ${GEO.H}`, role:'img', 'aria-label':'Map of Europe in 1901 divided into provinces', preserveAspectRatio:'xMidYMid meet'});
  const defs=s('defs'); const cp=s('clipPath',{id:'landclip'}); cp.append(s('path',{d:GEO.coast})); defs.append(cp);
  const mk=s('marker',{id:'arrow',viewBox:'0 0 10 10',refX:'7',refY:'5',markerWidth:'5',markerHeight:'5',orient:'auto-start-reverse'}); mk.append(s('path',{d:'M0,0 L10,5 L0,10 z',fill:'context-stroke'})); defs.append(mk);
  svg.append(defs);
  const seaG=s('g'), landG=s('g');
  for (const p in GEO.provPath){
    const isX=p.startsWith('x_'); const water=isX && ['x_casp','x_white','x_azov'].includes(p);
    const type = isX ? (water?'water':'void') : E.isSea(p)?'sea':'land';
    const el=s('path',{d:GEO.provPath[p], class:`prov ${type}${isX?'':' click'}`, 'data-p':p, 'fill-rule':'evenodd'});
    if (!isX){ const t=s('title'); t.textContent=E.PROV[p][0]; el.append(t); }
    (type==='sea'||type==='water'?seaG:landG).append(el);
  }
  svg.append(seaG, s('path',{d:GEO.seaBorders,class:'seaB'}), landG, s('path',{d:GEO.landBorders,class:'landB','clip-path':'url(#landclip)'}), s('path',{d:GEO.coast,class:'coastline'}));
  const lab=s('g');
  for (const p in GEO.anchors){ if (p.startsWith('x_')) continue; const [x,y]=GEO.anchors[p]; const t=s('text',{x, y:y-13, class:'lbl'+(E.isSea(p)?' s':'')}); t.textContent=cap(p); lab.append(t); }
  const scG=s('g',{id:'scs'});
  for (const p of E.SC){ const [x,y]=GEO.anchors[p]; scG.append(s('circle',{cx:x+13,cy:y+9,r:4.2,class:'sc','data-sc':p})); }
  svg.append(lab, scG, s('g',{id:'ords'}), s('g',{id:'units'}));
  svg.addEventListener('click', e=>{ if (dragMoved) return; const t=e.target.closest('[data-p]'); if (t) onProvClick(t.getAttribute('data-p'), e); });
  setupZoom(svg);
  return svg;
}
function pos(loc){ return GEO.coastPos[loc] || GEO.anchors[P(loc)]; }
function updateMap(){
  if (!mapEl || !game || !game.state) return;
  const hist = viewHist!=null ? history[viewHist] : null;
  const st = hist ? hist.state : game.state;
  const ss = selectionState();
  // ownership tint
  mapEl.querySelectorAll('.prov.land').forEach(el=>{ const p=el.getAttribute('data-p'); const o=st.owners[p];
    el.style.fill = o ? `color-mix(in srgb, var(--${o}) 42%, var(--land))` : '';
    el.classList.toggle('hl', ss.hl.has(p)); el.classList.toggle('hlc', ss.hlc.has(p)); el.classList.toggle('selp', ss.selProv===p);
    if (ss.hl.has(p)||ss.hlc.has(p)||ss.selProv===p) el.style.fill=''; });
  mapEl.querySelectorAll('.prov.sea').forEach(el=>{ const p=el.getAttribute('data-p'); el.classList.toggle('hl', ss.hl.has(p)); el.classList.toggle('hlc', ss.hlc.has(p)); });
  mapEl.querySelectorAll('[data-sc]').forEach(el=>{ const o=st.owners[el.getAttribute('data-sc')]; el.style.fill = o?`var(--${o})`:'#f4f1e6'; });
  // orders
  const og=mapEl.querySelector('#ords'); og.replaceChildren();
  let ordersToDraw=[]; // {power, from, o, ok}
  const pastOrders=(hh,faint)=>{ const r=E.resolveMovement(hh.state, hh.orders); for (const k in hh.orders){ const o=hh.orders[k]; ordersToDraw.push({power:o.power, from:k, o, units:hh.state.units, faint, fail: o.t!=='H' && r.success[k]===false}); } };
  if (hist && hist.state.type==='movement') pastOrders(hist,false);
  else if (!hist && showLast && game.lastPhaseKey){ const hh=history.find(x=>x.phaseKey===game.lastPhaseKey); if (hh && hh.state.type==='movement') pastOrders(hh,true); }
  if (!hist && st.type==='movement' && activePower){ const d=draft[activePower]||{}; for (const k in d) ordersToDraw.push({power:activePower, from:k, o:d[k], units:st.units}); }
  if (!hist && st.type==='retreats' && activePower){ const d=draft[activePower]||{}; for (const k in d) if (d[k].t==='R') ordersToDraw.push({power:activePower, from:k, o:{t:'M',to:d[k].to}, units:st.dislodged, retreat:true}); }
  for (const x of ordersToDraw) drawOrder(og, x);
  // units
  const ug=mapEl.querySelector('#units'); ug.replaceChildren();
  const adjList = (!hist && st.type==='adjustments' && activePower) ? (draft[activePower]||[]) : [];
  for (const u of st.units){ const disb = adjList.some(o=>o.t==='D'&&o.prov===P(u.loc)); ug.append(unitIcon(u, pos(u.loc), {sel:ss.selProv===P(u.loc)&&st.type==='movement', faded:disb})); }
  for (const b of adjList.filter(o=>o.t==='B')) ug.append(unitIcon({power:activePower,type:b.type,loc:b.loc}, pos(b.loc), {ghost:true}));
  if (st.type==='retreats') for (const d of st.dislodged){ const [x,y]=pos(d.loc); ug.append(unitIcon(d,[x+11,y-11],{dis:true, sel:ss.selProv===P(d.loc)})); }
}
function unitIcon(u,[x,y],opt={}){
  const g=s('g',{class:'unit'+(opt.sel?' sel':'')+(opt.dis?' dis':''), transform:`translate(${x},${y})`, 'data-p':P(u.loc)});
  if (opt.faded||opt.ghost) g.setAttribute('opacity', opt.faded?'.35':'.7');
  const fill=`var(--${u.power})`;
  if (u.type==='A') g.append(s('rect',{x:-8.5,y:-8.5,width:17,height:17,rx:4,class:'body',fill}));
  else g.append(s('path',{d:'M-11,-5 L11,-5 L7.5,7 L-7.5,7 Z',class:'body',fill}));
  const t=s('text',{y:u.type==='A'?0:1}); t.textContent=u.type; g.append(t);
  const ti=s('title'); ti.textContent=`${u.power} ${u.type==='A'?'army':'fleet'} in ${fullName(u.loc)}`; g.append(ti);
  return g;
}
function shorten([x1,y1],[x2,y2],a,b){ const dx=x2-x1, dy=y2-y1, L=Math.hypot(dx,dy)||1; return [[x1+dx*a/L,y1+dy*a/L],[x2-dx*b/L,y2-dy*b/L]]; }
function drawOrder(g,{power,from,o,units,faint,fail}){
  const u=units.find(x=>P(x.loc)===from); if (!u) return; const p0=pos(u.loc); const col=`var(--${power})`;
  const op = fail ? .3 : faint ? .6 : 1;
  if (o.t==='M'){ const [a,b]=shorten(p0,pos(o.to),10,12); const mid=[(a[0]+b[0])/2-(b[1]-a[1])*.12,(a[1]+b[1])/2+(b[0]-a[0])*.12];
    const pth=s('path',{d:`M${a[0]},${a[1]} Q${mid[0]},${mid[1]} ${b[0]},${b[1]}`, class:'ord', stroke:col, 'marker-end':'url(#arrow)', opacity:op}); g.append(halo(pth)); g.append(pth); }
  if (o.t==='S'){ const tu=units.find(x=>P(x.loc)===o.unit); if (!tu) return; const tp=pos(tu.loc);
    if (!o.to){ const [a,b]=shorten(p0,tp,10,13); g.append(s('path',{d:`M${a[0]},${a[1]} L${b[0]},${b[1]}`,class:'ord s',stroke:col,opacity:op})); g.append(s('circle',{cx:tp[0],cy:tp[1],r:14,fill:'none',stroke:col,'stroke-width':2,'stroke-dasharray':'4 3',opacity:op})); }
    else { const dp=pos(o.to); const mid=[(tp[0]+dp[0])/2,(tp[1]+dp[1])/2]; const [a,b]=shorten(p0,mid,10,4); g.append(s('path',{d:`M${a[0]},${a[1]} L${b[0]},${b[1]}`,class:'ord s',stroke:col,'marker-end':'url(#arrow)',opacity:op})); } }
  if (o.t==='C'){ const tu=units.find(x=>P(x.loc)===o.unit); if (!tu) return; const tp=pos(tu.loc), dp=pos(o.to);
    const [a,b]=shorten(tp,p0,12,6), [c,d]=shorten(p0,dp,6,12); g.append(s('path',{d:`M${a[0]},${a[1]} L${b[0]},${b[1]} M${c[0]},${c[1]} L${d[0]},${d[1]}`,class:'ord c',stroke:col,opacity:op})); }
  if (o.t==='H'){ g.append(s('circle',{cx:p0[0],cy:p0[1],r:13,fill:'none',stroke:col,'stroke-width':2,opacity:op})); }
}
function halo(p){ const c=p.cloneNode(); c.setAttribute('stroke','var(--panel)'); c.setAttribute('stroke-width','5'); c.removeAttribute('marker-end'); c.setAttribute('opacity','.6'); return c; }

// zoom & pan
function fitInitial(){
  if (vbInit || !game || !game.state || !mapEl.isConnected) return; const r=mapEl.getBoundingClientRect(); if (!r.width||!r.height) return;
  vbInit=true; const aspect=r.width/r.height; if (aspect >= GEO.W/GEO.H*0.8) return;
  const mine=game.state.units.filter(u=>u.power===activePower); const pts=(mine.length?mine:game.state.units).map(u=>pos(u.loc));
  const cx=pts.reduce((s,p)=>s+p[0],0)/pts.length, cy=pts.reduce((s,p)=>s+p[1],0)/pts.length;
  const hgt=GEO.H*0.62, w=hgt*aspect; vb={x:cx-w/2, y:cy-hgt/2, w, h:hgt}; clampVB();
}

function applyVB(){ if (mapEl) mapEl.setAttribute('viewBox',`${vb.x} ${vb.y} ${vb.w} ${vb.h}`); }
function zoomAt(f, cx, cy){ const nw=Math.min(GEO.W, Math.max(GEO.W/6, vb.w*f)); const k=nw/vb.w; const nh=vb.h*k;
  vb={x:cx-(cx-vb.x)*k, y:cy-(cy-vb.y)*k, w:nw, h:nh}; clampVB(); applyVB(); }
function clampVB(){ vb.x=Math.max(-vb.w*.1, Math.min(GEO.W-vb.w*.9, vb.x)); vb.y=Math.max(-vb.h*.1, Math.min(GEO.H-vb.h*.9, vb.y)); }
function svgPoint(svg, cx, cy){ const r=svg.getBoundingClientRect(); const sc=Math.max(vb.w/r.width, vb.h/r.height);
  const ox=(r.width*sc-vb.w)/2, oy=(r.height*sc-vb.h)/2; return [vb.x+(cx-r.left)*sc-ox, vb.y+(cy-r.top)*sc-oy, sc]; }
function setupZoom(svg){
  svg.addEventListener('wheel', e=>{ e.preventDefault(); const [x,y]=svgPoint(svg,e.clientX,e.clientY); zoomAt(e.deltaY>0?1.15:1/1.15,x,y); }, {passive:false});
  const pts=new Map(); let start=null;
  svg.addEventListener('pointerdown', e=>{ pts.set(e.pointerId,{x:e.clientX,y:e.clientY}); dragMoved=false;
    start={vb:{...vb}, pts:new Map([...pts].map(([k,v])=>[k,{...v}]))}; });
  svg.addEventListener('pointermove', e=>{ if (!pts.has(e.pointerId)) return; pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const arr=[...pts.values()], st=[...start.pts.values()]; const r=svg.getBoundingClientRect(); const sc=Math.max(start.vb.w/r.width,start.vb.h/r.height);
    if (arr.length===1 && st.length>=1){ const dx=arr[0].x-st[0].x, dy=arr[0].y-st[0].y; if (Math.hypot(dx,dy)>5) dragMoved=true;
      if (dragMoved){ try{ svg.setPointerCapture(e.pointerId); }catch(_){} vb={...start.vb, x:start.vb.x-dx*sc, y:start.vb.y-dy*sc}; clampVB(); applyVB(); } }
    else if (arr.length>=2 && st.length>=2){ dragMoved=true; const d0=Math.hypot(st[0].x-st[1].x,st[0].y-st[1].y), d1=Math.hypot(arr[0].x-arr[1].x,arr[0].y-arr[1].y);
      vb={...start.vb}; const [cx,cy]=svgPoint(svg,(st[0].x+st[1].x)/2,(st[0].y+st[1].y)/2); zoomAt(d0/(d1||1),cx,cy); } });
  const end=e=>{ pts.delete(e.pointerId); start={vb:{...vb}, pts:new Map([...pts].map(([k,v])=>[k,{...v}]))}; if (!pts.size) setTimeout(()=>{dragMoved=false;},0); };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
}

// ---------- rendering ----------
function render(){
  const top = h('header',{class:'top'},
    h('button',{class:'brand',onclick:()=>go(null),'aria-label':'All games'},'Entente', h('small',{},'a game of alliances')),
    gid && game && game.name ? h('span',{class:'crumb'},'Game: ', h('b',{},game.name),
      game.status!=='lobby' ? h('button',{class:'btn small ghost share','aria-label':'Copy game link',title:'Copy game link',onclick:copyGameLink},'Copy link') : null) : null,
    authState==='ready' ? h('span',{class:'acct'}, h('button',{class:'linkbtn',onclick:renameAsk,title:'Change your display name'}, me.name), h('button',{class:'linkbtn',onclick:()=>B.signOut()},'Sign out')) : null);
  let body;
  if (!booted) body = h('div',{class:'page'},h('p',{class:'empty'},'Loading…'));
  else if (authState==='unconfigured') body = setupPage();
  else if (authState==='signedout') body = signInPage();
  else if (authState==='needname') body = namePage();
  else if (!gid) body = listPage();
  else if (!game) body = h('div',{class:'page'},h('p',{class:'empty'},'Loading the game…'));
  else if (game.missing) body = h('div',{class:'page'},h('p',{class:'empty'},'This game no longer exists.'),h('button',{class:'btn',onclick:()=>go(null)},'See all games'));
  else if (game.status==='lobby') body = lobbyPage();
  else body = gamePage();
  // keep map element across renders
  root.replaceChildren(h('div',{class:'app'+(body.classList.contains('game')?' full':'')}, top, h('main',{}, body)));
  if (mapEl) { fitInitial(); applyVB(); updateMap(); }
}
function landing(...kids){
  return h('div',{class:'page'}, flashMsg ? h('div',{class:'banner err',role:'alert'},flashMsg) : null,
    h('h1',{class:'hero'},'Seven powers.', h('br'), 'One Europe.'),
    h('p',{class:'lede'},'Entente is a slow, sociable strategy game for up to seven players. Everyone writes secret orders, then all moves resolve at once.'), ...kids, rulesBlock());
}
function signInPage(){
  return landing(h('div',{class:'newgame'},
    h('button',{class:'btn primary',disabled:busy,onclick:()=>signIn('google')},'Sign in with Google'),
    h('button',{class:'btn',disabled:busy,onclick:()=>signIn('guest')},'Continue as a guest')),
    h('p',{class:'note'},'Guests are tied to this browser. Sign in with Google to play from your phone and laptop alike.'));
}
function namePage(){
  const inp=h('input',{id:'pname',placeholder:'Your name',maxlength:'40','aria-label':'Your name',autocomplete:'nickname'});
  setTimeout(()=>inp.focus(),0);
  return landing(h('form',{class:'newgame',onsubmit:e=>{e.preventDefault(); saveName(inp.value);}}, h('label',{},'What should other players call you?',inp), h('button',{class:'btn primary',type:'submit'},'Continue')));
}
function setupPage(){
  return landing(h('div',{class:'banner'},'This copy of Entente isn’t connected to a database yet. Add your Firebase settings to public/firebase-config.js (see the README).'));
}
function renameAsk(){ const n=prompt('Your name, as other players see it:', me.name); if (n && n.trim()) saveName(n); }
function listPage(){
  const nameIn=h('input',{id:'gname',placeholder:'Friday lunch league',maxlength:'60','aria-label':'Game name'});
  const daysSel=h('select',{id:'gdays','aria-label':'Turn length'}, h('option',{value:'1'},'1 day per turn'), h('option',{value:'2',selected:true},'2 days per turn'), h('option',{value:'3'},'3 days per turn'), h('option',{value:'7'},'1 week per turn'));
  const create=e=>{ e.preventDefault(); const n=nameIn.value.trim()||'Untitled game'; createGame(n, +daysSel.value); };
  return h('div',{class:'page'},
    flashMsg ? h('div',{class:'banner err',role:'alert'},flashMsg) : null,
    h('h1',{class:'hero'},'Seven powers.', h('br'), 'One Europe.'),
    h('p',{class:'lede'},'Write your orders whenever you have a minute. When every player has submitted, the turn resolves on its own and the map updates for everyone.'),
    h('form',{class:'newgame',onsubmit:create}, h('label',{},'Game name',nameIn), h('label',{},'Turn length',daysSel), h('button',{class:'btn primary',type:'submit'},'Create game')),
    h('div',{class:'games'}, games.length ? games.map(g=>{
      const st=g.status==='lobby'?'Choosing powers':g.status==='finished'?(g.draw?'Ended in a draw':g.state&&g.state.winner?`${g.state.winner} won`:'Finished'):(g.state?E.phaseLabel(g.state):'');
      const seatedN=Object.values(g.seats||{}).filter(Boolean).length; const mine=Object.values(g.seats||{}).includes(me.id);
      return h('button',{class:'grow',onclick:()=>go(g.id)},
        h('div',{}, h('div',{class:'gname'},g.name), h('div',{class:'gmeta'}, st, ` · ${seatedN} of 7 seats taken`, mine?' · you’re playing':'')),
        h('div',{class:'dots','aria-hidden':'true'}, POWERS.map(p=>h('span',{class:'dot',style:g.seats&&g.seats[p]?`background:var(--${p})`:''}))),
        h('span',{class:'gmeta'},'Open'));
    }) : h('p',{class:'empty'},'No games yet. Name one above and invite your friends.')),
    rulesBlock());
}
function rulesBlock(){
  return h('details',{class:'rules'}, h('summary',{},'How to play'),
    h('p',{},'Each player commands one great power of 1901 Europe. Control 18 of the 34 supply centers (the dots on the map) to win. There are no dice: every turn, all players write orders in secret and they resolve simultaneously.'),
    h('ul',{},
      h('li',{},h('b',{},'Move. '),'Armies move over land, fleets along coasts and seas. Tap your unit, then tap a highlighted province.'),
      h('li',{},h('b',{},'Support. '),'A unit can lend its strength to another unit holding or moving into a province it could reach itself. Support is cut if the supporting unit is attacked.'),
      h('li',{},h('b',{},'Bounce. '),'Equal strength stands off and nobody moves. The stronger side wins and dislodges the defender, who must retreat or disband.'),
      h('li',{},h('b',{},'Convoy. '),'Fleets at sea can carry an army across water, chaining through several seas.'),
      h('li',{},h('b',{},'Builds. '),'After each Fall, every power’s units are matched to its supply centers. Extra centers mean new units in your empty home centers; too few means disbanding.')),
    h('p',{},'Negotiation is the real game. Make deals over chat, in the table talk beside the map, or in person. Nothing anyone promises is binding.'));
}
function lobbyPage(){
  const n=Object.values(game.seats).filter(Boolean).length;
  return h('div',{class:'page'},
    flashMsg ? h('div',{class:'banner err',role:'alert'},flashMsg) : null,
    h('h1',{class:'hero'},game.name),
    h('p',{class:'lede'},`Take a seat to play. Turns last about ${game.turnDays||2} day${(game.turnDays||2)>1?'s':''}. Empty seats hold their ground and never build.`),
    h('div',{class:'seats'}, POWERS.map(p=>{ const who=game.seats[p];
      return h('div',{class:'seat'}, h('span',{class:'chip',style:`background:var(--${p})`}),
        h('div',{class:'who'}, h('div',{class:'pname'},p), h('div',{class:'pl'}, who?nameOf(who):'Open seat')),
        !me.id ? null : who===me.id ? h('button',{class:'btn small ghost',onclick:()=>leaveSeat(p)},'Leave') : !who ? h('button',{class:'btn small',onclick:()=>takeSeat(p)},'Take seat') : isHost() ? h('button',{class:'btn small ghost',onclick:()=>leaveSeat(p),title:'Free this seat'},'Remove') : null); })),
    isHost() ? h('div',{class:'submitrow'}, h('button',{class:'btn brass',disabled:n<2,onclick:startGame},'Start game'),
      h('span',{class:'status'}, n<2?'At least 2 players need seats.':`${n} player${n>1?'s':''} ready. Unclaimed powers will hold in place.`),
      h('button',{class:'btn small ghost',onclick:deleteGame},'Delete game')) : h('p',{class:'note'},'The person who created this game will start it once players have taken their seats.'),
    h('p',{class:'note',style:'margin-top:24px'},'Invite friends by sending them this game’s link: ', h('code',{},gameLink()), ' ', h('button',{class:'btn small ghost','aria-label':'Copy game link',onclick:copyGameLink},'Copy link')),
    rulesBlock());
}
function gamePage(){
  const wrap=h('div',{class:'mapwrap'});
  if (!mapEl) mapEl=buildMap();
  wrap.append(mapEl,
    h('div',{class:'mapctl'},
      h('button',{'aria-label':'Zoom in',title:'Zoom in',onclick:()=>zoomAt(1/1.35,vb.x+vb.w/2,vb.y+vb.h/2)},'+'),
      h('button',{'aria-label':'Zoom out',title:'Zoom out',onclick:()=>zoomAt(1.35,vb.x+vb.w/2,vb.y+vb.h/2)},'−'),
      h('button',{'aria-label':'Show whole map',title:'Show whole map',onclick:()=>{vb={x:0,y:0,w:GEO.W,h:GEO.H};applyVB();}},'⤢')));
  if (viewHist!=null){ const hh=history[viewHist];
    wrap.append(h('div',{class:'histbar'}, h('span',{},'Viewing ', h('b',{},cap(hh.label)), ' with the orders everyone gave.'), h('button',{class:'btn small',onclick:()=>{viewHist=null;render();}},'Back to now'))); }
  const side=h('aside',{class:'side','aria-label':'Orders and standings'}, phaseSec(), mySec(), powersSec(), lastSec(), histSec(), talkSec());
  return h('div',{class:'game'}, wrap, side);
}
function phaseSec(){
  const st=game.state;
  if (game.status==='finished'){
    const counts=E.scCounts(st.owners);
    return h('div',{class:'sec'}, h('div',{class:'winner'}, game.draw?'The game ended in a draw':st.winner?`${st.winner} wins`:'Game over'),
      h('p',{class:'note'}, game.draw ? `Shared by ${POWERS.filter(p=>st.units.some(u=>u.power===p)).join(', ')}.` : st.winner ? `${nameOf(game.seats[st.winner])||'An empty seat'} took ${counts[st.winner]} supply centers.` : ''));
  }
  const words={movement:'Orders',retreats:'Retreats',adjustments:'Builds and disbands'}[st.type];
  const days=game.turnDays||2; const due=game.phaseStartedAt? new Date(game.phaseStartedAt+days*864e5):null;
  return h('div',{class:'sec'}, flashMsg ? h('div',{class:'banner err',role:'alert'},flashMsg) : null,
    h('h2',{class:'phase'}, `${st.season} ${st.year}`, h('span',{},words)),
    due ? h('div',{class:'due'}, 'Due ', due.toLocaleString(undefined,{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}), Date.now()>due?' · overdue':'') : null);
}
function mySec(){
  if (game.status!=='active') return null;
  const mine=myPowers(); if (!mine.length) return h('div',{class:'sec'}, h('p',{class:'note'}, 'You’re watching this game. Orders stay sealed until each turn resolves.'));
  const p=activePower; const st=game.state; const t=st.type;
  const counts=E.scCounts(st.owners); const myUnits=st.units.filter(u=>u.power===p);
  const tabs = mine.length>1 ? h('div',{class:'ptabs'}, mine.map(x=>h('button',{class:'ptab','aria-pressed':String(x===p),onclick:()=>{activePower=x;sel=null;render();}},x))) : null;
  const head=h('div',{class:'you'}, h('span',{class:'chip',style:`background:var(--${p})`}), h('div',{}, h('div',{class:'yname'},p), h('div',{class:'ysub'}, `${counts[p]} supply center${counts[p]===1?'':'s'} · ${myUnits.length} unit${myUnits.length===1?'':'s'}`)));
  const acting=E.powersToAct(st).includes(p);
  if (!acting) return h('div',{class:'sec'}, tabs, head, h('p',{class:'note'}, t==='retreats'?'None of your units were dislodged. Waiting for others to retreat.':'Nothing to do this phase.'));
  const ready=isReady(p); const d=draftFor(p); const ss=selectionState();
  let list, actions=null, hint=ss.hint;
  if (t==='movement'){
    if (sel){ const u=unitAt(sel.prov); actions=h('div',{class:'actions'},
      h('button',{class:'btn small','aria-pressed':String(sel.mode==='move'),onclick:()=>{sel={prov:sel.prov,mode:'move'};render();}},'Move'),
      h('button',{class:'btn small',onclick:()=>setOrder(sel.prov,{t:'H'})},'Hold'),
      h('button',{class:'btn small','aria-pressed':String(sel.mode==='support'),onclick:()=>{sel={prov:sel.prov,mode:'support'};render();}},'Support'),
      u.type==='F'&&E.isSea(sel.prov) ? h('button',{class:'btn small','aria-pressed':String(sel.mode==='convoy'),onclick:()=>{sel={prov:sel.prov,mode:'convoy'};render();}},'Convoy') : null,
      h('button',{class:'btn small ghost',onclick:()=>{sel=null;render();}},'Cancel')); }
    else hint = hint || 'Tap one of your units on the map to give it an order. Units without orders hold.';
    list=h('ul',{class:'tele'}, myUnits.map(u=>{ const k=P(u.loc), o=d[k];
      return h('li',{class:'pick'+(o?'':' unset')+(sel&&sel.prov===k?' cur':''),style:`--c:var(--${p})`,onclick:()=>{sel={prov:k,mode:'move'};render();}}, h('span',{class:'t'}, E.orderText(u,o,st.units)), o?null:h('span',{class:'r'},'no order')); }));
  } else if (t==='retreats'){
    const mineD=st.dislodged.filter(x=>x.power===p);
    if (sel){ actions=h('div',{class:'actions'}, h('button',{class:'btn small',onclick:()=>setOrder(sel.prov,{t:'D'})},'Disband'), h('button',{class:'btn small ghost',onclick:()=>{sel=null;render();}},'Cancel')); }
    else hint = hint || 'Tap a dislodged unit (dashed outline) and pick where it retreats. Units without orders disband.';
    list=h('ul',{class:'tele'}, mineD.map(u=>{ const k=P(u.loc), o=d[k]; return h('li',{class:'pick'+(o?'':' unset')+(sel&&sel.prov===k?' cur':''),style:`--c:var(--${p})`,onclick:()=>{sel={prov:k};render();}}, h('span',{class:'t'}, o?E.orderText(u,o):`${u.type} ${E.ab(u.loc)} must retreat`)); }));
  } else {
    const need=E.adjustmentNeeds(st)[p];
    hint = need>0 ? `You may build ${need} unit${need>1?'s':''}. Tap an empty home supply center that you still own.` : `You must disband ${-need} unit${need<-1?'s':''}. Tap units to choose. If you don’t, the ones farthest from home go first.`;
    list=h('ul',{class:'tele'}, d.length ? d.map((o,i)=>h('li',{style:`--c:var(--${p})`}, h('span',{class:'t'}, o.t==='B'?`Build ${o.type} ${E.ab(o.loc)}`:`Disband ${unitAt(o.prov).type} ${E.ab(o.prov)}`), h('button',{class:'btn small ghost','aria-label':'Remove',onclick:()=>{d.splice(i,1);changed(p);}},'Remove'))) : h('li',{class:'unset'},h('span',{class:'t'}, need>0?'No builds chosen':'No disbands chosen')));
  }
  return h('div',{class:'sec'}, tabs, head, hint?h('div',{class:'hint',role:'status'},hint):null, actions, list,
    h('div',{class:'submitrow'},
      ready ? h('span',{class:'status ok'},'Orders submitted') : h('button',{class:'btn brass',onclick:()=>{sel=null;submit(p);}},'Submit orders'),
      ready ? h('span',{class:'status'},'Change anything to withdraw them.') : h('span',{class:'status'},'Saved as a draft. Only you can see them.')));
}
function powersSec(){
  const st=game.state; const counts=E.scCounts(st.owners); const act=new Set(E.powersToAct(st));
  const rows=POWERS.map(p=>{ const units=st.units.filter(u=>u.power===p).length; const who=game.seats[p];
    let status; if (game.status!=='active') status=h('span',{class:'st na'},'');
    else if (!act.has(p)) status=h('span',{class:'st na'},units||counts[p]?'—':'Out');
    else if (!who) status = me.id && game.status==='active' ? h('button',{class:'btn small',onclick:()=>takeSeat(p),title:'Take over this power'},'Take seat') : h('span',{class:'st na'},'Holds');
    else status=isReady(p)?h('span',{class:'st ok'},'Submitted'):h('span',{class:'st wait'},'Writing');
    return h('tr',{}, h('td',{}, h('span',{class:'pw'}, h('i',{style:`background:var(--${p})`}), h('span',{},p, h('span',{class:'pl'}, who?nameOf(who):'No player')))), h('td',{class:'n',title:'Supply centers'},String(counts[p])), h('td',{class:'n',title:'Units'},String(units)), h('td',{style:'text-align:right'},status)); });
  const waiting=required().filter(p=>!isReady(p));
  return h('div',{class:'sec'}, h('h3',{},'The powers'),
    h('table',{class:'powers'}, h('thead',{}, h('tr',{}, h('td',{class:'note'},''), h('td',{class:'n note',title:'Supply centers'},'SC'), h('td',{class:'n note',title:'Units'},'Units'), h('td',{}))), h('tbody',{},rows)),
    isHost() && game.status==='active' ? h('div',{class:'submitrow',style:'margin-top:12px'},
      h('button',{class:'btn small',onclick:()=>{ if (!waiting.length || confirm(`Resolve now? ${waiting.join(', ')} ha${waiting.length>1?'ve':'s'}n’t submitted, so their units will hold${phaseType()==='retreats'?' (or disband)':''}.`)) maybeResolve(true); }},'Resolve turn now'),
      h('button',{class:'btn small ghost',onclick:declareDraw},'Declare draw')) : null);
}
function lastSec(){
  if (!game.lastReport || !game.lastReport.length) return null;
  const by={}; game.lastReport.forEach(r=>(by[r.power]=by[r.power]||[]).push(r));
  return h('div',{class:'sec'}, h('h3',{},`What happened: ${game.lastLabel||'last turn'}`),
    h('label',{class:'note',style:'display:flex;gap:6px;align-items:center;margin-bottom:8px'}, h('input',{type:'checkbox',checked:showLast,onchange:e=>{showLast=e.target.checked;render();}}),'Draw these orders on the map'),
    h('ul',{class:'tele'}, POWERS.filter(p=>by[p]).flatMap(p=>by[p].map(r=>h('li',{style:`--c:var(--${p})`}, h('span',{class:'t'}, r.text), h('span',{class:'r '+(r.ok?'ok':'bad')}, r.result))))));
}
function histSec(){
  if (!history.length) return null;
  return h('div',{class:'sec'}, h('h3',{},'Past turns'), h('div',{class:'hist'}, history.map((x,i)=>h('button',{'aria-pressed':String(viewHist===i),onclick:()=>{viewHist=viewHist===i?null:i;sel=null;render();}}, cap(x.label)))));
}
function talkSec(){
  const mine=myPowers(); const input=h('input',{placeholder: mine.length?'Say something to the whole table':'Say something as an observer',maxlength:'600','aria-label':'Message to everyone'});
  const send=e=>{ e.preventDefault(); const t=input.value.trim(); if (!t) return; sendTalk(t, activePower||'Observer'); input.value=''; };
  return h('div',{class:'sec'}, h('h3',{},'Table talk'), h('p',{class:'note',style:'margin-top:-6px'},'Everyone in this game can read this. Make secret deals in private messages elsewhere.'),
    h('div',{class:'talk',id:'talk'}), me.id ? h('form',{class:'talkform',onsubmit:send}, input, h('button',{class:'btn small',type:'submit'},'Send')) : null);
}
function renderTalk(){
  const el=$('#talk'); if (!el) return;
  el.replaceChildren(...(press.length ? press.map(m=>h('div',{class:'msg'}, h('b',{style:POWERS.includes(m.from)?`color:var(--${m.from})`:''}, m.from), ' ', m.text, h('time',{}, new Date(m.at).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})))) : [h('p',{class:'note'},'No messages yet.')]));
  el.scrollTop=el.scrollHeight;
}
const _render=render; render=function(){ _render(); renderTalk(); };
