// Entente rules engine: board data + adjudicator. Runs in the browser (window.Engine) and on the server (require).
(function(root){
// Province data for the classic 1901 board. Types: L inland, C coastal, S sea.
const PROV = {
 // inland
 boh:['Bohemia','L'],bud:['Budapest','L'],gal:['Galicia','L'],mos:['Moscow','L'],mun:['Munich','L'],par:['Paris','L'],ruh:['Ruhr','L'],ser:['Serbia','L'],sil:['Silesia','L'],tyr:['Tyrolia','L'],ukr:['Ukraine','L'],vie:['Vienna','L'],war:['Warsaw','L'],bur:['Burgundy','L'],
 // sea
 adr:['Adriatic Sea','S'],aeg:['Aegean Sea','S'],bal:['Baltic Sea','S'],bar:['Barents Sea','S'],bla:['Black Sea','S'],eas:['Eastern Mediterranean','S'],eng:['English Channel','S'],bot:['Gulf of Bothnia','S'],gol:['Gulf of Lyon','S'],hel:['Heligoland Bight','S'],ion:['Ionian Sea','S'],iri:['Irish Sea','S'],mid:['Mid-Atlantic Ocean','S'],nao:['North Atlantic Ocean','S'],nth:['North Sea','S'],nwg:['Norwegian Sea','S'],ska:['Skagerrak','S'],tys:['Tyrrhenian Sea','S'],wes:['Western Mediterranean','S'],
 // coastal
 alb:['Albania','C'],ank:['Ankara','C'],apu:['Apulia','C'],arm:['Armenia','C'],bel:['Belgium','C'],ber:['Berlin','C'],bre:['Brest','C'],bul:['Bulgaria','C'],cly:['Clyde','C'],con:['Constantinople','C'],den:['Denmark','C'],edi:['Edinburgh','C'],fin:['Finland','C'],gas:['Gascony','C'],gre:['Greece','C'],hol:['Holland','C'],kie:['Kiel','C'],lon:['London','C'],lvp:['Liverpool','C'],lvn:['Livonia','C'],mar:['Marseilles','C'],naf:['North Africa','C'],nap:['Naples','C'],nwy:['Norway','C'],pic:['Picardy','C'],pie:['Piedmont','C'],por:['Portugal','C'],pru:['Prussia','C'],rom:['Rome','C'],rum:['Rumania','C'],sev:['Sevastopol','C'],smy:['Smyrna','C'],spa:['Spain','C'],stp:['St. Petersburg','C'],swe:['Sweden','C'],syr:['Syria','C'],tri:['Trieste','C'],tun:['Tunis','C'],tus:['Tuscany','C'],ven:['Venice','C'],wal:['Wales','C'],yor:['Yorkshire','C'],
};
const COASTS = { stp:['nc','sc'], spa:['nc','sc'], bul:['ec','sc'] };
const SC = ['vie','bud','tri','lon','edi','lvp','par','bre','mar','ber','kie','mun','rom','nap','ven','mos','stp','war','sev','con','ank','smy','nwy','swe','den','hol','bel','spa','por','tun','gre','ser','rum','bul'];
const POWERS = ['Austria','England','France','Germany','Italy','Russia','Turkey'];
const HOME = { Austria:['vie','bud','tri'], England:['lon','edi','lvp'], France:['par','bre','mar'], Germany:['ber','kie','mun'], Italy:['rom','nap','ven'], Russia:['mos','stp','war','sev'], Turkey:['con','ank','smy'] };
const START_UNITS = [
 ['Austria','A','vie'],['Austria','A','bud'],['Austria','F','tri'],
 ['England','F','lon'],['England','F','edi'],['England','A','lvp'],
 ['France','F','bre'],['France','A','par'],['France','A','mar'],
 ['Germany','F','kie'],['Germany','A','ber'],['Germany','A','mun'],
 ['Italy','F','nap'],['Italy','A','rom'],['Italy','A','ven'],
 ['Russia','A','mos'],['Russia','A','war'],['Russia','F','sev'],['Russia','F','stp/sc'],
 ['Turkey','F','ank'],['Turkey','A','con'],['Turkey','A','smy'],
];
// Army (land) borders
const ARMY_EDGES = `cly-edi cly-lvp edi-lvp edi-yor lvp-yor lvp-wal yor-wal yor-lon wal-lon
bre-pic bre-par bre-gas pic-par pic-bur pic-bel bel-bur bel-ruh bel-hol hol-ruh hol-kie
kie-ruh kie-mun kie-ber kie-den den-swe ber-mun ber-sil ber-pru pru-sil pru-war pru-lvn
lvn-war lvn-mos lvn-stp fin-swe fin-nwy fin-stp swe-nwy nwy-stp stp-mos
gas-par gas-bur gas-mar gas-spa spa-por spa-mar mar-bur mar-pie pie-tyr pie-ven pie-tus
tus-ven tus-rom rom-ven rom-apu rom-nap nap-apu apu-ven ven-tyr ven-tri tri-tyr tri-vie
tri-bud tri-ser tri-alb alb-ser alb-gre gre-ser gre-bul bul-ser bul-rum bul-con con-ank
con-smy ank-smy ank-arm arm-smy arm-syr arm-sev smy-syr sev-ukr sev-mos sev-rum
rum-ukr rum-gal rum-bud rum-ser naf-tun
par-bur bur-ruh bur-mun ruh-mun mun-sil mun-boh mun-tyr sil-war sil-gal sil-boh boh-gal
boh-vie boh-tyr tyr-vie vie-gal vie-bud bud-gal bud-ser gal-war gal-ukr war-ukr war-mos
mos-ukr`;
// Fleet borders (coast-specific where needed)
const FLEET_EDGES = `nao-nwg nao-cly nao-lvp nao-iri nao-mid nwg-cly nwg-edi nwg-nth nwg-nwy nwg-bar
bar-nwy bar-stp/nc nth-edi nth-yor nth-lon nth-eng nth-bel nth-hol nth-hel nth-den nth-ska nth-nwy
ska-nwy ska-swe ska-den hel-den hel-kie hel-hol bal-den bal-swe bal-bot bal-lvn bal-pru bal-ber bal-kie
bot-swe bot-fin bot-stp/sc bot-lvn iri-lvp iri-wal iri-eng iri-mid eng-wal eng-lon eng-bel eng-pic eng-bre eng-mid
mid-bre mid-gas mid-spa/nc mid-por mid-spa/sc mid-naf mid-wes wes-spa/sc wes-gol wes-tys wes-tun wes-naf
gol-spa/sc gol-mar gol-pie gol-tus gol-tys tys-tus tys-rom tys-nap tys-ion tys-tun
ion-nap ion-apu ion-adr ion-alb ion-gre ion-aeg ion-eas ion-tun adr-ven adr-tri adr-alb adr-apu
aeg-gre aeg-bul/sc aeg-con aeg-smy aeg-eas eas-smy eas-syr bla-bul/ec bla-rum bla-sev bla-arm bla-ank bla-con
cly-edi cly-lvp edi-yor yor-lon lon-wal wal-lvp bre-pic pic-bel bel-hol hol-kie kie-den kie-ber den-swe
ber-pru pru-lvn lvn-stp/sc fin-stp/sc fin-swe swe-nwy nwy-stp/nc bre-gas gas-spa/nc spa/nc-por por-spa/sc
spa/sc-mar mar-pie pie-tus tus-rom rom-nap nap-apu apu-ven ven-tri tri-alb alb-gre gre-bul/sc bul/sc-con
bul/ec-con bul/ec-rum rum-sev sev-arm arm-ank ank-con con-smy smy-syr naf-tun`;


// ===== Adjudication engine (Kruijswijk guess-and-check, Szykman for convoy paradoxes) =====
const Engine = (function(M){
  const {PROV,COASTS,SC,POWERS,HOME,START_UNITS} = M;
  const P = l => l.split('/')[0];
  const armyAdj = {}, fleetAdj = {}, fleetProvAdj = {};
  for (const id in PROV){ armyAdj[id]=new Set(); fleetProvAdj[id]=new Set(); }
  for (const e of M.ARMY_EDGES.trim().split(/\s+/)){ const [a,b]=e.split('-'); armyAdj[a].add(b); armyAdj[b].add(a); }
  for (const e of M.FLEET_EDGES.trim().split(/\s+/)){ const [a,b]=e.split('-');
    (fleetAdj[a]=fleetAdj[a]||new Set()).add(b); (fleetAdj[b]=fleetAdj[b]||new Set()).add(a);
    fleetProvAdj[P(a)].add(P(b)); fleetProvAdj[P(b)].add(P(a)); }
  const isSea = p => PROV[p][1]==='S', isLand = p => PROV[p][1]==='L', isCoast = p => PROV[p][1]==='C';

  // all locations a unit can occupy
  function locsOf(p){ return COASTS[p] ? COASTS[p].map(c=>p+'/'+c) : [p]; }
  // fleet target locations in province p reachable from loc
  function fleetTargets(loc, p){ return locsOf(p).filter(l => fleetAdj[loc] && fleetAdj[loc].has(l)); }
  function canReach(unit, p){ // for support purposes: could this unit move to province p (no convoy)
    if (unit.type==='A') return armyAdj[P(unit.loc)].has(p);
    return fleetTargets(unit.loc, p).length>0;
  }
  // any sea path theoretically linking two coastal provinces
  function seaRouteExists(from, to, allowed){ // allowed: set of sea provinces usable (or null = any)
    const start=[...fleetProvAdj[from]].filter(s=>isSea(s)&&(!allowed||allowed.has(s)));
    const seen=new Set(start), q=[...start];
    while(q.length){ const s=q.shift(); if (fleetProvAdj[s].has(to)) return true;
      for (const n of fleetProvAdj[s]) if (isSea(n)&&!seen.has(n)&&(!allowed||allowed.has(n))){ seen.add(n); q.push(n); } }
    return false;
  }

  function initialState(){
    const owners={}; for (const pw of POWERS) for (const p of HOME[pw]) owners[p]=pw;
    return { year:1901, season:'Spring', type:'movement', units:START_UNITS.map(([power,type,loc])=>({power,type,loc})), owners, dislodged:[], winner:null };
  }
  function phaseKey(s){ return s.year+s.season[0]+s.type[0].toUpperCase(); }
  function phaseLabel(s){ return `${s.season} ${s.year} ${s.type==='movement'?'orders':s.type==='retreats'?'retreats':'builds'}`; }

  // ---------- Order text ----------
  const ab = l => { const [p,c]=l.split('/'); return p[0].toUpperCase()+p.slice(1)+(c?` (${c})`:''); };
  function orderText(unit, o, units){
    const u = `${unit.type} ${ab(unit.loc)}`;
    if (!o || o.t==='H') return `${u} holds`;
    if (o.t==='M') return `${u} → ${ab(o.to)}${o.convoy?' (by convoy)':''}`;
    if (o.t==='R') return `${u} retreats → ${ab(o.to)}`;
    if (o.t==='D') return `${u} disbands`;
    const other = units && units.find(x=>P(x.loc)===o.unit);
    const ou = other ? `${other.type} ${ab(other.loc)}` : ab(o.unit);
    if (o.t==='S') return o.to ? `${u} supports ${ou} → ${ab(o.to)}` : `${u} supports ${ou}`;
    if (o.t==='C') return `${u} convoys ${ou} → ${ab(o.to)}`;
    if (o.t==='R') return `${u} retreats → ${ab(o.to)}`;
    if (o.t==='D') return `${u} disbands`;
    return u;
  }

  // ---------- Movement ----------
  // orders: { [prov]: order } keyed by unit province. Missing = hold.
  function normalize(units, rawOrders){
    const at={}; units.forEach(u=>at[P(u.loc)]=u);
    const ord={};
    for (const u of units){
      const p=P(u.loc); let o=rawOrders[p]; ord[p]={t:'H'};
      if (!o || o.power && o.power!==u.power) continue;
      if (o.t==='M'){
        let to=o.to; const tp=P(to); if (!PROV[tp] || tp===p) continue;
        if (u.type==='F'){
          const t = fleetTargets(u.loc, tp); if (!t.length) continue;
          if (!t.includes(to)) { if (t.length===1) to=t[0]; else continue; }
          ord[p]={t:'M', to};
        } else {
          if (isSea(tp)) continue;
          ord[p]={t:'M', to:tp, wantConvoy: !!o.convoy, adj: armyAdj[p].has(tp)};
        }
      } else if (o.t==='S'){
        const tgt=at[o.unit]; if (!tgt || o.unit===p) continue;
        const dest=o.to?P(o.to):null;
        if (dest===null){ if (!canReach(u,o.unit)) continue; ord[p]={t:'S', unit:o.unit, to:null}; }
        else { if (dest===p || !canReach(u,dest)) continue; ord[p]={t:'S', unit:o.unit, to:dest}; }
      } else if (o.t==='C'){
        const tgt=at[o.unit]; if (u.type!=='F' || !isSea(p) || !tgt || tgt.type!=='A') continue;
        ord[p]={t:'C', unit:o.unit, to:P(o.to)};
      }
    }
    // army moves: decide direct vs convoy
    for (const u of units){ const p=P(u.loc), o=ord[p]; if (o.t!=='M'||u.type!=='A') continue;
      const convoyers=new Set(Object.keys(ord).filter(q=>ord[q].t==='C'&&ord[q].unit===p&&ord[q].to===o.to));
      const ownConvoy=[...convoyers].some(q=>at[q].power===u.power);
      const route = isCoast(p)&&isCoast(o.to)&&seaRouteExists(p,o.to,convoyers);
      if (!o.adj){ if (!route) { ord[p]={t:'H', note:'no convoy route'}; continue; } o.convoy=true; }
      else o.convoy = route && (o.wantConvoy || ownConvoy);
      delete o.adj; delete o.wantConvoy;
    }
    // supports/convoys must match actual orders
    for (const q in ord){ const o=ord[q];
      if (o.t==='S'){ const so=ord[o.unit];
        if (o.to===null){ if (so.t==='M') ord[q]={t:'H', note:'supported unit moved'}; }
        else if (so.t!=='M' || P(so.to)!==o.to) ord[q]={t:'H', note:'support did not match'}; }
      if (o.t==='C'){ const so=ord[o.unit]; if (so.t!=='M'||!so.convoy||so.to!==o.to) ord[q]={t:'H', note:'convoy did not match'}; }
    }
    return {at, ord};
  }

  function resolveMovement(state, rawOrders){
    const units=state.units; const {at, ord}=normalize(units, rawOrders);
    const provs=Object.keys(ord);
    const res={}, st={}; let deps=[];
    const movesTo = d => provs.filter(q=>ord[q].t==='M'&&P(ord[q].to)===d);
    const supportsOf = (p, dest) => provs.filter(q=>ord[q].t==='S'&&ord[q].unit===p&&ord[q].to===dest);
    const h2h = p => { const o=ord[p]; if (o.t!=='M'||o.convoy) return null; const d=P(o.to); const od=ord[d];
      if (od && od.t==='M' && !od.convoy && P(od.to)===p) return d; return null; };
    function path(p){ const o=ord[p]; if (!o.convoy) return true;
      const ok=new Set(provs.filter(q=>ord[q].t==='C'&&ord[q].unit===p&&ord[q].to===o.to&&resolve(q)));
      return seaRouteExists(p,o.to,ok); }
    function countSup(p, dest, excludePower){ return supportsOf(p,dest).filter(q=>(!excludePower||at[q].power!==excludePower)&&resolve(q)).length; }
    function attack(p){ const o=ord[p]; if (!path(p)) return 0; const d=P(o.to); const du=at[d];
      if (du){ const dord=ord[d]; const leaves = dord.t==='M' && !h2h(p) && resolve(d);
        if (!leaves){ if (du.power===at[p].power) return 0; return 1+countSup(p,d,du.power); } }
      return 1+countSup(p,d,null); }
    function hold(d){ const u=at[d]; if (!u) return 0; if (ord[d].t==='M') return resolve(d)?0:1; return 1+countSup(d,null,null); }
    function defend(p){ return 1+countSup(p,P(ord[p].to),null); }
    function prevent(p){ if (!path(p)) return 0; const o=h2h(p); if (o && resolve(o)) return 0; return 1+countSup(p,P(ord[p].to),null); }
    function adjudicate(p){ const o=ord[p];
      if (o.t==='M'){ const d=P(o.to); const a=attack(p); const opp=h2h(p);
        if (opp){ if (a<=defend(opp)) return false; } else if (a<=hold(d)) return false;
        for (const q of movesTo(d)) if (q!==p && a<=prevent(q)) return false;
        return true; }
      if (o.t==='S'){ for (const q of movesTo(p)){ if (at[q].power===at[p].power) continue;
          const target = o.to===null ? o.unit : o.to;
          if (q===target){ if (resolve(q)) return false; continue; }
          if (path(q)) return false; }
        return true; }
      if (o.t==='C'){ for (const q of movesTo(p)) if (resolve(q)) return false; return true; }
      return true; }
    function backup(old){ const cyc=deps.slice(old); deps.length=old;
      if (cyc.some(q=>ord[q].t==='C')) { for (const q of cyc){ if (ord[q].t==='C'){ res[q]=false; st[q]='R'; } else st[q]=undefined; } }
      else { for (const q of cyc){ if (ord[q].t==='M'){ res[q]=true; st[q]='R'; } else st[q]=undefined; } } }
    function resolve(p){
      if (st[p]==='R') return res[p];
      if (st[p]==='G'){ deps.push(p); return res[p]; }
      const old=deps.length; res[p]=false; st[p]='G';
      const first=adjudicate(p);
      if (deps.length===old){ if (st[p]!=='R'){ res[p]=first; st[p]='R'; } return first; }
      if (deps[old]!==p){ deps.push(p); res[p]=first; return first; }
      while (deps.length>old) st[deps.pop()]=undefined;
      res[p]=true; st[p]='G';
      const second=adjudicate(p);
      if (first===second){ while (deps.length>old) st[deps.pop()]=undefined; res[p]=first; st[p]='R'; return first; }
      backup(old); return resolve(p);
    }
    for (const p of provs) resolve(p);

    // outcomes
    const success={}; provs.forEach(p=>success[p]=res[p]);
    const newUnits=[], dislodged=[];
    const winnerInto = d => movesTo(d).find(q=>success[q]);
    for (const u of units){ const p=P(u.loc), o=ord[p];
      if (o.t==='M' && success[p]) { newUnits.push({...u, loc:o.to}); continue; }
      const w=winnerInto(p);
      if (w) dislodged.push({...u, by:w, byConvoy: !!ord[w].convoy});
      else newUnits.push({...u}); }
    const occupied=new Set(newUnits.map(u=>P(u.loc)));
    const contested=new Set(provs.filter(q=>ord[q].t==='M'&&path(q)).map(q=>P(ord[q].to)).filter(d=>!winnerInto(d)));
    for (const d of dislodged){ const p=P(d.loc);
      const cand = d.type==='A' ? [...armyAdj[p]] : [...fleetAdj[d.loc]];
      d.options = cand.filter(l=>{ const lp=P(l); return !occupied.has(lp) && !contested.has(lp) && !(lp===d.by && !d.byConvoy); }); }
    // report
    const report = units.map(u=>{ const p=P(u.loc), o=ord[p]; let r;
      if (o.t==='M') r = success[p] ? 'moved' : 'failed';
      else if (o.t==='S') r = success[p] ? 'support given' : 'support cut';
      else if (o.t==='C') r = success[p] ? 'convoyed' : 'convoy disrupted';
      else r = o.note ? `held (${o.note})` : 'held';
      if (dislodged.some(d=>P(d.loc)===p)) r += ', dislodged';
      return { power:u.power, text:orderText(u, o, units), raw:orderText(u, rawOrders[p]&&rawOrders[p].t?rawOrders[p]:null, units), result:r, ok: !(r.startsWith('failed')||r.includes('cut')||r.includes('disrupted')||r.includes('dislodged')||!!o.note) };
    });
    return { units:newUnits, dislodged, report, success };
  }

  function resolveRetreats(state, orders){ // orders: {prov: {t:'R',to}|{t:'D'}}
    const want={}; const report=[];
    for (const d of state.dislodged){ const p=P(d.loc); const o=orders[p];
      if (o && o.t==='R'){ let to=o.to; if (d.type==='F' && !d.options.includes(to)){ const m=d.options.filter(l=>P(l)===P(to)); if (m.length===1) to=m[0]; }
        if ((d.type==='A'?d.options.includes(P(to)):d.options.includes(to))) { (want[P(to)]=want[P(to)]||[]).push({d,to}); continue; } }
      report.push({power:d.power, text:`${d.type} ${ab(d.loc)} disbands`, result: o&&o.t==='R'?'no valid retreat':'disbanded', ok:false}); }
    const units=state.units.map(u=>({...u}));
    for (const k in want){ const list=want[k];
      if (list.length>1) list.forEach(({d})=>report.push({power:d.power, text:orderText(d,{t:'R',to:k}), result:'bounced, disbanded', ok:false}));
      else { const {d,to}=list[0]; units.push({power:d.power,type:d.type,loc:to}); report.push({power:d.power,text:orderText(d,{t:'R',to}),result:'retreated',ok:true}); } }
    return { units, report };
  }

  // ---------- Adjustments ----------
  function scCounts(owners){ const c={}; POWERS.forEach(p=>c[p]=0); for (const k in owners) if (owners[k]) c[owners[k]]++; return c; }
  function adjustmentNeeds(state){ const c=scCounts(state.owners); const n={};
    for (const pw of POWERS){ const units=state.units.filter(u=>u.power===pw).length; let d=c[pw]-units;
      if (d>0){ const slots=buildSlots(state,pw).length; d=Math.min(d,slots); }
      n[pw]=d; }
    return n; }
  function buildSlots(state,pw){ const occ=new Set(state.units.map(u=>P(u.loc)));
    return HOME[pw].filter(p=>state.owners[p]===pw && !occ.has(p)); }
  function buildOptions(p){ // returns [{type,loc}]
    const o=[{type:'A',loc:p}]; if (isCoast(p)) for (const l of locsOf(p)) o.push({type:'F',loc:l}); return o; }
  function distanceHome(state,u){ // BFS over both graphs to nearest owned home SC
    const homes=new Set(HOME[u.power].filter(p=>state.owners[p]===u.power)); if (!homes.size) return 99;
    const start=P(u.loc); const seen=new Set([start]); let frontier=[start], d=0;
    while (frontier.length){ if (frontier.some(f=>homes.has(f))) return d; const nx=[];
      for (const f of frontier) for (const n of new Set([...armyAdj[f],...fleetProvAdj[f]])) if(!seen.has(n)){seen.add(n);nx.push(n);} frontier=nx; d++; }
    return 99; }
  function resolveAdjustments(state, ordersByPower){ // {power:[{t:'B',loc,type}|{t:'D',prov}]}
    const needs=adjustmentNeeds(state); let units=state.units.map(u=>({...u})); const report=[];
    for (const pw of POWERS){ const n=needs[pw]; const list=(ordersByPower[pw]||[]);
      if (n>0){ const slots=new Set(buildSlots(state,pw)); let made=0;
        for (const o of list){ if (o.t!=='B'||made>=n) continue; const p=P(o.loc); if (!slots.has(p)) continue;
          if (!buildOptions(p).some(b=>b.type===o.type&&b.loc===o.loc)) continue;
          slots.delete(p); units.push({power:pw,type:o.type,loc:o.loc}); made++; report.push({power:pw,text:`Build ${o.type} ${ab(o.loc)}`,result:'built',ok:true}); }
        if (made<n) report.push({power:pw,text:`${n-made} build${n-made>1?'s':''} waived`,result:'waived',ok:false});
      } else if (n<0){ let need=-n; const gone=new Set();
        for (const o of list){ if (o.t!=='D'||!need) continue; const u=units.find(x=>x.power===pw&&P(x.loc)===o.prov);
          if (!u||gone.has(o.prov)) continue; gone.add(o.prov); need--; report.push({power:pw,text:`${u.type} ${ab(u.loc)} disbands`,result:'disbanded',ok:true}); }
        if (need){ const cand=units.filter(u=>u.power===pw&&!gone.has(P(u.loc)))
            .map(u=>({u,d:distanceHome(state,u)})).sort((a,b)=>b.d-a.d || (a.u.type===b.u.type?0:a.u.type==='F'?-1:1) || P(a.u.loc).localeCompare(P(b.u.loc)));
          for (const {u} of cand.slice(0,need)){ gone.add(P(u.loc)); report.push({power:pw,text:`${u.type} ${ab(u.loc)} disbands`,result:'disbanded (no orders)',ok:false}); } }
        units=units.filter(u=>!(u.power===pw&&gone.has(P(u.loc)))); } }
    return { units, report };
  }

  // ---------- Phase machine ----------
  function updateOwners(owners, units){ const o={...owners}; for (const u of units){ const p=P(u.loc); if (SC.includes(p)) o[p]=u.power; } return o; }
  function checkWinner(owners){ const c=scCounts(owners); return POWERS.find(p=>c[p]>=18)||null; }
  function afterFall(s){ // s has units after fall; set owners, decide winter
    s.owners=updateOwners(s.owners,s.units); s.winner=checkWinner(s.owners);
    if (s.winner) { s.type='finished'; return s; }
    s.season='Winter'; s.type='adjustments'; s.dislodged=[];
    const n=adjustmentNeeds(s); if (Object.values(n).every(v=>v===0)) return nextYear(s);
    return s; }
  function nextYear(s){ s.year++; s.season='Spring'; s.type='movement'; s.dislodged=[]; return s; }
  // advance: given state and orders for the current phase, produce {state, report}
  function advance(state, orders){ // orders: movement/retreat -> {prov:order}; adjustments -> {power:[...]}
    const s=JSON.parse(JSON.stringify(state)); let report;
    if (s.type==='movement'){ const r=resolveMovement(s, orders); report=r.report; s.units=r.units;
      s.dislodged=r.dislodged.map(d=>({power:d.power,type:d.type,loc:d.loc,options:d.options}));
      const autoDisband=s.dislodged.filter(d=>!d.options.length);
      autoDisband.forEach(d=>report.push({power:d.power,text:`${d.type} ${ab(d.loc)} disbands`,result:'no retreat available',ok:false}));
      s.dislodged=s.dislodged.filter(d=>d.options.length);
      if (s.dislodged.length){ s.type='retreats'; return {state:s,report}; }
      if (s.season==='Spring'){ s.season='Fall'; return {state:s,report}; }
      return {state:afterFall(s),report}; }
    if (s.type==='retreats'){ const r=resolveRetreats(s, orders); report=r.report; s.units=r.units; s.dislodged=[];
      if (s.season==='Spring'){ s.season='Fall'; s.type='movement'; return {state:s,report}; }
      return {state:afterFall(s),report}; }
    if (s.type==='adjustments'){ const r=resolveAdjustments(s, orders); report=r.report; s.units=r.units; return {state:nextYear(s),report}; }
    return {state:s, report:[]};
  }
  // which powers must act this phase
  function powersToAct(s){
    if (s.type==='movement') return POWERS.filter(p=>s.units.some(u=>u.power===p));
    if (s.type==='retreats') return POWERS.filter(p=>s.dislodged.some(u=>u.power===p));
    if (s.type==='adjustments'){ const n=adjustmentNeeds(s); return POWERS.filter(p=>n[p]!==0); }
    return []; }

  return { P, PROV, COASTS, SC, POWERS, HOME, armyAdj, fleetAdj, fleetProvAdj, isSea, isLand, isCoast, locsOf, fleetTargets, canReach,
    seaRouteExists, initialState, phaseKey, phaseLabel, orderText, ab, resolveMovement, advance, powersToAct, adjustmentNeeds, buildSlots, buildOptions, scCounts };
})({PROV,COASTS,SC,POWERS,HOME,START_UNITS,ARMY_EDGES,FLEET_EDGES});


if (typeof module!=='undefined' && module.exports) module.exports=Engine; else root.Engine=Engine;
})(typeof self!=='undefined' ? self : this);
