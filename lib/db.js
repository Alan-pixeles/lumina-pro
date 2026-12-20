import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let db;

// Los entornos de vista previa no deben escribir en las colecciones de producción.
export function database() {
  if (db) return db;
  const admin = require('firebase-admin');
  if (!admin.apps.length) {
    const account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    admin.initializeApp({ credential: admin.credential.cert(account) });
  }
  const store = admin.firestore();
  const prefix = process.env.VERCEL_ENV === 'production' ? '' : 'preview_v4_';
  db = {
    collection: name => store.collection(prefix + name),
    runTransaction: fn => store.runTransaction(fn),
    increment: n => admin.firestore.FieldValue.increment(n)
  };
  return db;
}

export class Problema extends Error {
  constructor(status, error, codigo = 'solicitud') {
    super(error);
    this.status = status;
    this.codigo = codigo;
  }
}

export function bodyOf(req) {
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Problema(400, 'Solicitud inválida.');
  }
  return body;
}

export function fallo(res, err) {
  if (err instanceof Problema) {
    return res.status(err.status).json({ ok: false, error: err.message, codigo: err.codigo });
  }
  console.error('Servicio no disponible', err?.name, err?.code);
  return res.status(503).json({ ok: false, error: 'El servicio no está disponible. Vuelve a intentarlo en unos minutos.' });
}
