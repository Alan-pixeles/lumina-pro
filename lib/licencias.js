import crypto from 'crypto';
import { esDeviceIdValido } from './servidor.js';

// Alfabeto sin caracteres confusos (sin I, L, O, 0 ni 1). 32 caracteres exactos (potencia de 2).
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
    throw new Error('LICENCIA_SECRET no está configurada o es demasiado corta.');
  }
  return secreto;
}

// Quita guiones, espacios y cualquier símbolo, y pasa a mayúsculas.
function normalizar(texto) {
  return String(texto || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// Genera un nonce aleatorio de 4 caracteres del alfabeto (permite renovaciones ilimitadas por dispositivo).
function generarNonce(longitud = 4) {
  const bytes = crypto.randomBytes(longitud);
  let nonce = '';
  for (let i = 0; i < longitud; i++) {
    nonce += ALFABETO[bytes[i] % ALFABETO.length];
  }
  return nonce;
}

// Genera una firma de 8 caracteres a partir de HMAC-SHA256.
// - Sin nonce (v1 legado): HMAC(secreto, `${tipo}:${deviceId}`)
// - Con nonce (v2 renovable): HMAC(secreto, `${tipo}:${deviceId}:${nonce}`)
function firmaDe(tipo, deviceId, nonce = '') {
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
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// Genera una clave v2 única y renovable con formato PREFIJO-NNNN-XXXX-XXXX.
// Acepta un nonce opcional (útil para pruebas deterministas).
export function claveDe(tipo, deviceId, nonceOpcional = null) {
  if (!esTipoValido(tipo)) {
    throw new Error('Tipo de pase inválido.');
  }
  const id = String(deviceId || '').trim();
  if (!esDeviceIdValido(id)) {
    throw new Error('deviceId inválido.');
  }
  const nonce = nonceOpcional
    ? normalizar(nonceOpcional).slice(0, 4)
    : generarNonce(4);
  if (nonce.length !== 4) {
    throw new Error('Nonce inválido.');
  }
  const firma = firmaDe(tipo, id, nonce);
  return `${PREFIJOS[tipo]}-${nonce}-${firma.slice(0, 4)}-${firma.slice(4)}`;
}

// Genera una clave v1 legada (PREFIJO-XXXX-XXXX), solo para compatibilidad/pruebas.
export function claveLegadaDe(tipo, deviceId) {
  if (!esTipoValido(tipo)) {
    throw new Error('Tipo de pase inválido.');
  }
  const id = String(deviceId || '').trim();
  if (!esDeviceIdValido(id)) {
    throw new Error('deviceId inválido.');
  }
  const firma = firmaDe(tipo, id);
  return `${PREFIJOS[tipo]}-${firma.slice(0, 4)}-${firma.slice(4)}`;
}

// Valida tanto claves v2 renovables (PREFIJO-NNNN-XXXX-XXXX) como claves v1 legadas (PREFIJO-XXXX-XXXX).
// Devuelve { tipo, claveCanonica, version } o null si no corresponde al dispositivo.
export function validarClaveDetalle(deviceId, clave) {
  const id = String(deviceId || '').trim();
  if (!esDeviceIdValido(id)) return null;

  const recibida = normalizar(clave);
  if (!recibida) return null;

  for (const [tipo, prefijo] of Object.entries(PREFIJOS)) {
    if (!recibida.startsWith(prefijo)) continue;
    const resto = recibida.slice(prefijo.length);

    // Formato v2 (renovable): 4 chars nonce + 8 chars firma = 12 chars
    if (resto.length === 12) {
      const nonce = resto.slice(0, 4);
      const firmaRecibida = resto.slice(4, 12);
      const firmaEsperada = firmaDe(tipo, id, nonce);
      if (compararSeguro(firmaRecibida, firmaEsperada)) {
        return {
          tipo,
          version: 2,
          claveCanonica: `${prefijo}-${nonce}-${firmaEsperada.slice(0, 4)}-${firmaEsperada.slice(4)}`,
        };
      }
    }

    // Formato v1 (legado): 8 chars firma
    if (resto.length === 8) {
      const firmaEsperada = firmaDe(tipo, id);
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
  const detalle = validarClaveDetalle(deviceId, clave);
  return detalle ? detalle.tipo : null;
}
