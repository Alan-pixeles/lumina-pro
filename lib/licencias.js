import crypto from 'crypto';
import { incidencia } from './db.js';

// Alfabeto sin caracteres confusos (sin I, L, O, 0 ni 1).
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const DURACION_DIAS = { semanal: 7, mensual: 30 };
export const NOMBRES = { semanal: 'Pase Semanal', mensual: 'Pase Mensual VIP' };
const PREFIJOS = { semanal: 'LP7', mensual: 'LP30' };

function esTipoValido(tipo) {
  return Object.prototype.hasOwnProperty.call(PREFIJOS, tipo);
}

function obtenerSecreto() {
  const secreto = process.env.LICENCIA_SECRET || '';
  if (secreto.length < 24) {
    throw incidencia('licencia_config');
  }
  return secreto;
}

// Quita guiones, espacios y cualquier símbolo, y pasa a mayúsculas.
function normalizar(texto) {
  return String(texto || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// Genera un cuerpo de 8 caracteres a partir de HMAC-SHA256.
// - Sin nonce (v3.5 legado): HMAC(secreto, `${tipo}:${deviceId}`)
// - Con nonce (v2 renovable): HMAC(secreto, `${tipo}:${deviceId}:${nonce}`)
function cuerpoDe(tipo, deviceId, nonce = '') {
  const mensaje = nonce ? `${tipo}:${deviceId}:${nonce}` : `${tipo}:${deviceId}`;
  const mac = crypto
    .createHmac('sha256', obtenerSecreto())
    .update(mensaje)
    .digest();

  let cuerpo = '';
  for (let i = 0; i < 8; i++) {
    cuerpo += ALFABETO[mac[i] % ALFABETO.length];
  }
  return cuerpo;
}

function compararSeguro(a, b) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

// Devuelve la clave con formato PREFIJO-XXXX-XXXX (v3.5 legado).
export function claveDe(tipo, deviceId) {
  if (!esTipoValido(tipo)) {
    throw new Error('Tipo de pase inválido.');
  }
  const cuerpo = cuerpoDe(tipo, deviceId);
  return `${PREFIJOS[tipo]}-${cuerpo.slice(0, 4)}-${cuerpo.slice(4)}`;
}

// Valida tanto claves v2 renovables (PREFIJO-NNNN-XXXX-XXXX) como claves v3.5 legadas (PREFIJO-XXXX-XXXX).
// Devuelve { tipo, claveCanonica, version } o null si no corresponde al dispositivo.
export function validarClaveDetalle(deviceId, clave) {
  const id = String(deviceId || '').trim();
  if (!/^\d{4}$/.test(id)) return null;

  const recibida = normalizar(clave);
  if (!recibida) return null;

  for (const [tipo, prefijo] of Object.entries(PREFIJOS)) {
    if (!recibida.startsWith(prefijo)) continue;
    const resto = recibida.slice(prefijo.length);

    if (resto.length === 12) {
      const nonce = resto.slice(0, 4);
      const firmaRecibida = resto.slice(4, 12);
      const firmaEsperada = cuerpoDe(tipo, id, nonce);
      if (compararSeguro(firmaRecibida, firmaEsperada)) {
        return {
          tipo,
          version: 2,
          claveCanonica: `${prefijo}-${nonce}-${firmaEsperada.slice(0, 4)}-${firmaEsperada.slice(4)}`,
        };
      }
    }

    if (resto.length === 8) {
      const firmaEsperada = cuerpoDe(tipo, id);
      if (compararSeguro(resto, firmaEsperada)) {
        return {
          tipo,
          version: 1,
          claveCanonica: `${prefijo}-${firmaEsperada.slice(0, 4)}-${firmaEsperada.slice(4)}`,
        };
      }
    }
  }

  return null;
}

// Devuelve 'semanal', 'mensual' o null si la clave no corresponde al dispositivo.
export function validarClave(deviceId, clave) {
  return validarClaveDetalle(deviceId, clave)?.tipo || null;
}
