import { randomUUID } from 'node:crypto';
import { strict as assert } from 'node:assert';

// Transacciones serializadas en memoria, sin credenciales ni servicios remotos.
export function memoria() {
  const datos = new Map();
  let cola = Promise.resolve();
  const snapshot = ref => ({ ref, id:ref.id, exists:datos.has(ref.path), data:()=>datos.get(ref.path) });
  function collection(nombre) {
    function doc(id = randomUUID()) {
      const ref = { path:nombre+'/'+id, id, get:async()=>snapshot(ref), delete:async()=>{ datos.delete(ref.path); } };
      return ref;
    }
    const orderBy=(campo,dir)=>({limit:n=>({get:async()=>({
      docs:[...datos].filter(([k])=>k.startsWith(nombre+'/'))
        .sort(([,a],[,b])=>(a[campo]-b[campo])*(dir==='desc'?-1:1))
        .slice(0,n).map(([k])=>snapshot(doc(k.slice(nombre.length+1))))
    })})});
    const getAll = async (n) => {
      const list = [...datos].filter(([k])=>k.startsWith(nombre+'/')).map(([k])=>snapshot(doc(k.slice(nombre.length+1))));
      return { docs: n ? list.slice(0, n) : list };
    };
    return { doc, get: () => getAll(), limit: n => ({ get: () => getAll(n) }), orderBy, where: (campo, op, valor) => ({
      limit: n => ({ get: async () => ({
        docs:[...datos].filter(([k,v])=>k.startsWith(nombre+'/') && v[campo] === valor)
          .slice(0,n).map(([k])=>snapshot(doc(k.split('/')[1])))
      }) })
    }) };
  }
  function runTransaction(fn) {
    const run = cola.then(async()=>{
      const writes = new Map();
      const result = await fn({
        get(ref) { assert.equal(writes.size, 0); return ref.get(); },
        update(ref,v) { assert(datos.has(ref.path)); writes.set(ref.path,{...datos.get(ref.path),...v}); },
        create(ref,v) { assert(!datos.has(ref.path)); writes.set(ref.path,v); },
        set(ref,v,opts) { writes.set(ref.path,opts?.merge ? {...datos.get(ref.path),...v} : v); },
        delete(ref) { writes.set(ref.path, null); }
      });
      for (const [k,v] of writes) {
        if (v === null) datos.delete(k);
        else datos.set(k,v);
      }
      return result;
    });
    cola = run.catch(()=>{});
    return run;
  }
  return { collection, runTransaction };
}
