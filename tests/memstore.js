// In-memory store matching the interface gameops.js expects. Used by tests.
function memstore(){
  const data=new Map(); let n=0; const listeners=new Set();
  const cl=x=>x==null?x:JSON.parse(JSON.stringify(x));
  const match=(path,coll)=>path.startsWith(coll+'/') && path.split('/').length===coll.split('/').length+1;
  const query=(coll,filters)=>[...data.keys()].filter(k=>match(k,coll)).map(k=>({id:k.split('/').pop(),data:cl(data.get(k))})).filter(r=>filters.every(([f,,v])=>r.data[f]===v));
  const changed=()=>listeners.forEach(l=>l());
  return {
    data, listeners, changed,
    newId:()=>'g'+(++n)+Math.random().toString(36).slice(2,6),
    async transaction(fn){ const writes=[]; const tx={ get:async p=>cl(data.get(p))??null, query:async(c,f)=>query(c,f),
        set:(p,d)=>writes.push(()=>data.set(p,cl(d))), update:(p,d)=>writes.push(()=>{ if(!data.has(p)) throw new Error('missing '+p); data.set(p,{...data.get(p),...cl(d)}); }), del:p=>writes.push(()=>data.delete(p)) };
      const r=await fn(tx); writes.forEach(w=>w()); if (writes.length) changed(); return r; },
    query:async(c,f)=>query(c,f),
    async deleteRecursive(p){ for (const k of [...data.keys()]) if (k===p||k.startsWith(p+'/')) data.delete(k); changed(); },
  };
}
if (typeof module!=='undefined') module.exports=memstore; else window.memstore=memstore;
