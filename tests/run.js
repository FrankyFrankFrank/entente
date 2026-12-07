// Run with: npm test
const assert=require('assert');
const E=require('../public/engine.js');
const {run, resolveOverdue}=require('../lib/gameops.js');
const memstore=require('./memstore.js');
let pass=0; const t=async(name,fn)=>{ try{ await fn(); pass++; }catch(e){ console.error('FAIL', name, '\n ', e.message); process.exitCode=1; } };

(async()=>{
// ---- rules engine (cases from the Diplomacy Adjudicator Test Cases) ----
const U=a=>a.map(s=>{const [power,type,loc]=s.split(' ');return {power,type,loc}});
const M=(to,c)=>({t:'M',to,convoy:c}), S=(unit,to=null)=>({t:'S',unit,to}), C=(unit,to)=>({t:'C',unit,to}), H={t:'H'};
const cases=[
 ['bounce',['Germany A ber','Russia A war'],{ber:M('sil'),war:M('sil')},{ber:false,war:false},[]],
 ['circular movement',['Turkey F ank','Turkey A con','Turkey A smy'],{ank:M('con'),con:M('smy'),smy:M('ank')},{ank:true,con:true,smy:true},[]],
 ['6.D.2 cut support',['Austria F adr','Austria A tri','Austria A vie','Italy A ven','Italy A tyr'],{adr:S('tri','ven'),tri:M('ven'),vie:M('tyr'),ven:H,tyr:S('ven')},{tri:true},['ven']],
 ['6.D.10 no self-dislodge',['Germany A ber','Germany F kie','Germany A mun'],{ber:H,kie:M('ber'),mun:S('kie','ber')},{kie:false},[]],
 ['6.D.15 defender cannot cut',['Russia F con','Russia F bla','Turkey F ank'],{con:S('bla','ank'),bla:M('ank'),ank:M('con')},{bla:true,ank:false},['ank']],
 ['6.E.1 dislodged no effect',['Germany A ber','Germany F kie','Germany A sil','Russia A pru'],{ber:M('pru'),kie:M('ber'),sil:S('ber','pru'),pru:M('ber')},{ber:true,kie:true,pru:false},['pru']],
 ['6.F.14 convoy disrupted',['England F lon','England F wal','France A bre','France F eng'],{lon:S('wal','eng'),wal:M('eng'),bre:M('lon',true),eng:C('bre','lon')},{wal:true,bre:false},['eng']],
 ['6.F.16 Pandin paradox',['England F lon','England F wal','France A bre','France F eng','Germany F nth','Germany F bel'],{lon:S('wal','eng'),wal:M('eng'),bre:M('lon'),eng:C('bre','lon'),nth:S('bel','eng'),bel:M('eng')},{wal:false,bel:false,bre:false},[]],
 ['swap by convoy',['England A nwy','England F ska','Russia A swe'],{nwy:M('swe'),swe:M('nwy',true),ska:C('swe','nwy')},{nwy:true,swe:true},[]],
];
for (const [name,units,orders,ok,dis] of cases) await t(name,()=>{ const r=E.resolveMovement({units:U(units)},orders);
  for (const k in ok) assert.strictEqual(r.success[k],ok[k],`${k}`); assert.deepStrictEqual(r.dislodged.map(d=>E.P(d.loc)).sort(),dis.sort()); });

// ---- server operations ----
const st=memstore(); const A='alice', Bo='bob', C2='carol';
let gid;
await t('create game',async()=>{ gid=(await run(st,A,{action:'create',name:'Test',turnDays:2})).id; assert.ok(st.data.get('games/'+gid)); });
await t('must be signed in',async()=>{ await assert.rejects(run(st,null,{action:'create'}),/Sign in/); });
await t('take seats',async()=>{ await run(st,A,{action:'take',gid,power:'France'}); await run(st,Bo,{action:'take',gid,power:'Germany'});
  await assert.rejects(run(st,C2,{action:'take',gid,power:'France'}),/already holds/); });
await t('only creator starts',async()=>{ await assert.rejects(run(st,Bo,{action:'start',gid}),/creator/); await run(st,A,{action:'start',gid}); assert.strictEqual(st.data.get('games/'+gid).phaseKey,'1901SM'); });
const write=(uid,power,orders,ready=true,pk='1901SM')=>{ st.data.set(`games/${gid}/orders/${pk}_${power}`,{phaseKey:pk,power,by:uid,at:1,orders}); st.data.set(`games/${gid}/readiness/${pk}_${power}`,{phaseKey:pk,power,by:uid,at:1,ready}); };
await t('waits for everyone',async()=>{ write(A,'France',{par:{t:'M',to:'bur'}}); const r=await run(st,A,{action:'resolve',gid}); assert.strictEqual(r.resolved,false); assert.deepStrictEqual(r.waiting,['Germany']); });
await t('ignores orders from someone not holding the seat',async()=>{ write(C2,'Germany',{mun:{t:'M',to:'bur'}}); const r=await run(st,A,{action:'resolve',gid}); assert.strictEqual(r.resolved,false); });
await t('non-creator cannot force',async()=>{ await assert.rejects(run(st,Bo,{action:'resolve',gid,force:true}),/creator/); });
await t('resolves when all submitted',async()=>{ write(Bo,'Germany',{mun:{t:'M',to:'bur'},kie:{t:'M',to:'den'}}); const r=await run(st,Bo,{action:'resolve',gid}); assert.strictEqual(r.resolved,true);
  const g=st.data.get('games/'+gid); assert.strictEqual(g.phaseKey,'1901FM'); assert.ok(g.state.units.some(u=>u.loc==='den'));
  assert.ok(!g.state.units.some(u=>u.loc==='bur'),'Par and Mun bounce'); assert.ok(st.data.get(`games/${gid}/history/1901SM`)); });
await t('second resolve is a no-op',async()=>{ const r=await run(st,A,{action:'resolve',gid}); assert.strictEqual(r.resolved,false); });
await t('overdue turns resolve on schedule',async()=>{ const g=st.data.get('games/'+gid); const done=await resolveOverdue(st, g.phaseStartedAt+3*864e5); assert.deepStrictEqual(done,[gid]);
  const g2=st.data.get('games/'+gid); assert.ok(['1901WA','1902SM'].includes(g2.phaseKey), g2.phaseKey); });
await t('not overdue yet',async()=>{ const g=st.data.get('games/'+gid); assert.deepStrictEqual(await resolveOverdue(st, g.phaseStartedAt+1000),[]); });
await t('draw and delete',async()=>{ await run(st,A,{action:'draw',gid}); assert.strictEqual(st.data.get('games/'+gid).status,'finished');
  await assert.rejects(run(st,Bo,{action:'delete',gid}),/creator/); await run(st,A,{action:'delete',gid}); assert.ok(![...st.data.keys()].some(k=>k.startsWith('games/'+gid))); });
await t('rejects junk',async()=>{ await assert.rejects(run(st,A,{action:'take',gid:'../x',power:'France'}),/Unknown game/); await assert.rejects(run(st,A,{action:'nope'}),/Unknown action/); });
console.log(`${pass} tests passed${process.exitCode?' (with failures above)':''}`);
})();
