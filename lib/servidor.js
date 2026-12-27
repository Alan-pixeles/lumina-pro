import crypto from 'crypto';
import admin from 'firebase-admin';

// Acepta IDs de dispositivo de 4 a 8 dígitos (totalmente compatible con los 4 dígitos actuales).
export const ID_DISPOSITIVO_REGEX = /^\d{4,8}$/;
// Identificador criptográfico interno generado en el navegador (evita colisiones entre dispositivos).
export const CLIENT_ID_REGEX = /^[a-f0-9]{16,64}$/i;

export const CREDITOS_INICIALES = 5;
export const MAX_REFERIDOS = 3;
export const CREDITOS_POR_REFERIDO = 2;

let dbFirestore = null;

export function esDeviceIdValido(valor) {
  return ID_DISPOSITIVO_REGEX.test(String(valor || '').trim());
}

export function esClientIdValido(valor) {
  return CLIENT_ID_REGEX.test(String(valor || '').trim());
}

export function obtenerDb() {
  if (!dbFirestore) {
    if (!admin.apps.length) {
      const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
      if (!raw) {
        throw new Error('FIREBASE_SERVICE_ACCOUNT no está configurada.');
      }
      const cuenta = JSON.parse(raw);
      admin.initializeApp({ credential: admin.credential.cert(cuenta) });
    }
    dbFirestore = admin.firestore();
  }
  return dbFirestore;
}

export function obtenerFieldValue() {
  return admin.firestore.FieldValue;
}

// Compara el token recibido con ADMIN_TOKEN en tiempo constante.
export function tokenAdminValido(recibido) {
  const esperado = process.env.ADMIN_TOKEN || '';
  if (esperado.length < 24) {
    throw new Error('ADMIN_TOKEN no está configurado o es demasiado corto.');
  }
  if (typeof recibido !== 'string' || !recibido) return false;
  const a = Buffer.from(recibido);
  const b = Buffer.from(esperado);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// Vercel puede entregar req.body como objeto o como texto JSON.
export function leerBody(req) {
  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return null;
    }
  }
  return body && typeof body === 'object' ? body : {};
}

// Huella HMAC de la IP del cliente (no se almacena la IP real en Firestore).
export function huellaDeRed(req) {
  const secreto = process.env.IP_SECRET || process.env.LICENCIA_SECRET || '';
  if (secreto.length < 16) {
    throw new Error('IP_SECRET (o LICENCIA_SECRET) no está configurada.');
  }
  const xff = req.headers?.['x-forwarded-for'];
  const xRealIp = req.headers?.['x-real-ip'];
  const ip =
    (typeof xff === 'string' && xff.split(',')[0].trim()) ||
    (typeof xRealIp === 'string' && xRealIp.trim()) ||
    req.socket?.remoteAddress ||
    'desconocida';
  return crypto.createHmac('sha256', secreto).update(ip).digest('hex');
}

// Cabeceras defensivas estándar para todos los endpoints de la API.
export function aplicarCabecerasSeguridad(res, { corsAdmin = false, metodos = 'POST' } = {}) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  if (corsAdmin) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', metodos);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-admin-token');
  }
}

export function convertirAMilisegundos(valor) {
  if (typeof valor === 'number') return valor;
  if (valor && typeof valor.toMillis === 'function') return valor.toMillis();
  const n = Number(valor);
  return Number.isFinite(n) ? n : 0;
}
