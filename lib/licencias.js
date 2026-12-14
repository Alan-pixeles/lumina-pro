import crypto from 'crypto';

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
    throw new Error('LICENCIA_SECRET no está configurada o es demasiado corta.');
  }
  return secreto;
}

// Quita guiones, espacios y cualquier símbolo, y pasa a mayúsculas.
function normalizar(texto) {
  return String(texto || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// Genera un cuerpo de 8 caracteres a partir de HMAC-SHA256.
function cuerpoDe(tipo, deviceId) {
  const mac = crypto
    .createHmac('sha256', obtenerSecreto())
    .update(`${tipo}:${deviceId}`)
    .digest();

  let cuerpo = '';
  for (let i = 0; i < 8; i++) {
    cuerpo += ALFABETO[mac[i] % ALFABETO.length];
  }
  return cuerpo;
}

// Devuelve la clave con formato PREFIJO-XXXX-XXXX.
export function claveDe(tipo, deviceId) {
  if (!esTipoValido(tipo)) {
    throw new Error('Tipo de pase inválido.');
  }
  const cuerpo = cuerpoDe(tipo, deviceId);
  return `${PREFIJOS[tipo]}-${cuerpo.slice(0, 4)}-${cuerpo.slice(4)}`;
}

// Devuelve 'semanal', 'mensual' o null si la clave no corresponde al dispositivo.
export function validarClave(deviceId, clave) {
  if (!/^\d{4}$/.test(String(deviceId || ''))) return null;

  const recibida = normalizar(clave);
  if (!recibida) return null;

  const bufRecibida = Buffer.from(recibida);

  for (const tipo of Object.keys(PREFIJOS)) {
    const esperada = normalizar(claveDe(tipo, deviceId));
    const bufEsperada = Buffer.from(esperada);

    if (
      bufRecibida.length === bufEsperada.length &&
      crypto.timingSafeEqual(bufRecibida, bufEsperada)
    ) {
      return tipo;
    }
  }

  return null;
}
