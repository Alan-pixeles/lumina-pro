import { incidencia, Problema } from './db.js';

export function configuracionPreview(env) {
  try {
    const { projectId, apiKey, uid } = JSON.parse(env.FIREBASE_PREVIEW_CONFIG);
    const { email, password } = JSON.parse(env.FIREBASE_PREVIEW_AUTH);
    if (env.VERCEL_ENV === 'preview' && env.VERCEL_GIT_COMMIT_REF === 'lumina-pro-4.0'
        && projectId === 'lumina-pro-4-pruebas'
        && [apiKey, uid, email, password].every(s => typeof s === 'string' && s.trim())) {
      return { projectId, apiKey, uid, email, password };
    }
  } catch { /* No reenviar el contenido del JSON al registro. */ }
  throw incidencia('firebase_preview');
}

export async function conectarPreview() {
  const { projectId, apiKey, uid, email, password } = configuracionPreview(process.env);
  const [firebase, login, sdk] = await Promise.all([
    import('firebase/app'), import('firebase/auth'), import('firebase/firestore/lite')
  ]);
  const app = firebase.initializeApp({ projectId, apiKey }, 'lumina-preview-v4');
  const auth = login.initializeAuth(app, { persistence: login.inMemoryPersistence });
  const { user } = await login.signInWithEmailAndPassword(auth, email, password);
  if (user.uid !== uid) {
    await login.signOut(auth);
    throw incidencia('firebase_auth');
  }
  return adaptarFirestore(sdk, sdk.getFirestore(app));
}

// Firestore Lite usa funciones modulares y exists() en vez de la propiedad de Admin.
export function adaptarFirestore(sdk, db) {
  const instantanea = snap => ({
    id: snap.id, ref: documento(snap.ref), exists: snap.exists(), data: () => snap.data()
  });
  const documento = ref => ({
    ref, id: ref.id, get: async () => instantanea(await sdk.getDoc(ref)),
    delete: async () => { throw new Problema(403, 'Las reglas de prueba impiden eliminar registros.'); }
  });
  function consulta(query) {
    return {
      query,
      where: (...args) => consulta(sdk.query(query, sdk.where(...args))),
      orderBy: (...args) => consulta(sdk.query(query, sdk.orderBy(...args))),
      limit: n => consulta(sdk.query(query, sdk.limit(n))),
      get: async () => ({ docs: (await sdk.getDocs(query)).docs.map(instantanea) })
    };
  }

  function collection(nombre) {
    const col = sdk.collection(db, 'preview_v4_' + nombre);
    return { ...consulta(col), doc: (...args) => documento(sdk.doc(col, ...args)) };
  }

  function runTransaction(fn) {
    return sdk.runTransaction(db, async tx => {
      const lecturas = new Map();
      const escrituras = [];
      async function leer(ref) {
        if (!lecturas.has(ref.path)) lecturas.set(ref.path, tx.get(ref).then(instantanea));
        return lecturas.get(ref.path);
      }
      const resultado = await fn({
        async get(destino) {
          if (!destino.query) return leer(destino.ref);
          // Lite solo admite lecturas de documentos en la transacción. La consulta
          // localiza la venta antigua y activar() vuelve a comprobar su clave.
          const { docs } = await sdk.getDocs(destino.query);
          return { docs: await Promise.all(docs.map(doc => leer(doc.ref))) };
        },
        create: ({ ref }, data) => escrituras.push({ op: 'create', ref, data }),
        set: ({ ref }, data, opciones) => escrituras.push({ op: 'set', ref, data, opciones }),
        update: ({ ref }, data) => escrituras.push({ op: 'update', ref, data })
      });
      // La lectura de ausencia protege contra sobrescrituras concurrentes.
      // Todas las lecturas deben terminar antes de la primera escritura.
      const creados = new Set();
      for (const { op, ref } of escrituras) {
        if (op !== 'create') continue;
        if (creados.has(ref.path) || (await leer(ref)).exists) throw new Error('Documento existente');
        creados.add(ref.path);
      }
      for (const { op, ref, data, opciones } of escrituras) {
        if (op === 'update') tx.update(ref, data);
        else if (opciones) tx.set(ref, data, opciones);
        else tx.set(ref, data);
      }
      return resultado;
    });
  }
  return { collection, runTransaction, increment: sdk.increment };
}
