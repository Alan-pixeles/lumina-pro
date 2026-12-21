let conexion;

export class Problema extends Error {
  constructor(status, error, codigo = 'solicitud') {
    super(error);
    this.status = status;
    this.codigo = codigo;
  }
}

// Solo la vista previa incluye indicaciones de configuración. Nunca incluir los
// valores de variables, errores originales de la biblioteca ni datos del usuario.
const incidencias = {
  firebase_ausente: 'Falta configurar FIREBASE_SERVICE_ACCOUNT en Preview de Vercel.',
  firebase_formato: 'Revisa el JSON de FIREBASE_SERVICE_ACCOUNT en Preview de Vercel.',
  firebase_credencial: 'Firebase no pudo validar la cuenta de servicio de Preview.',
  firebase_preview: 'Revisa la configuración de Firebase para la rama de pruebas de Lumina 4.0.',
  firebase_auth: 'Firebase no pudo autenticar al servidor de pruebas.',
  firebase_modulo: 'No se pudo cargar Firebase en el servidor de prueba.',
  firebase_permisos: 'La cuenta de prueba no tiene permiso para acceder a Firestore.',
  firebase_base: 'Revisa el proyecto y la base de datos predeterminada de Firestore en Preview.',
  firebase_temporal: 'Firestore no respondió. Vuelve a intentarlo en un momento.',
  licencia_config: 'Revisa LICENCIA_SECRET en Preview de Vercel para validar los pases anteriores.',
  sesion_config: 'Falta configurar el secreto de sesión en Preview de Vercel.',
  gemini_config: 'Falta configurar GEMINI_API_KEY en Preview de Vercel.',
  gemini_acceso: 'Gemini rechazó las credenciales del entorno de prueba.',
  gemini_modelo: 'Ningún modelo configurado está disponible en esta vista previa.'
};

export function incidencia(codigo) {
  const detalle = process.env.VERCEL_ENV === 'preview' && incidencias[codigo];
  return new Problema(503, detalle || 'Hay un problema con el servicio. Inténtalo más tarde.', codigo);
}

export function cuentaFirebase(raw) {
  if (!raw?.trim()) throw incidencia('firebase_ausente');
  try {
    let valor = raw.trim();
    if (valor.startsWith("'") && valor.endsWith("'")) valor = valor.slice(1,-1);
    let datos = JSON.parse(valor);
    if (typeof datos === 'string') datos = JSON.parse(datos);
    // La consola y los archivos de entorno pueden escapar los saltos de línea dos veces.
    const projectId = datos.project_id || datos.projectId;
    const clientEmail = datos.client_email || datos.clientEmail;
    const privateKey = datos.private_key || datos.privateKey;
    if (![projectId, clientEmail, privateKey].every(s => typeof s === 'string' && s.trim())) {
      throw new Error();
    }
    return { projectId, clientEmail, privateKey: privateKey.replace(/\\r\\n|\\n/g, '\n') };
  } catch { throw incidencia('firebase_formato'); }
}

async function conectar() {
  if (process.env.VERCEL_ENV === 'preview' && (process.env.VERCEL_GIT_COMMIT_REF === 'lumina-pro-4.0'
      || process.env.FIREBASE_PREVIEW_AUTH || process.env.FIREBASE_PREVIEW_CONFIG)) {
    // No recurrir a las credenciales de administración si falla la vista previa.
    const { conectarPreview } = await import('./preview.js');
    return conectarPreview();
  }
  const cuenta = cuentaFirebase(process.env.FIREBASE_SERVICE_ACCOUNT);
  // Importaciones literales para que el empaquetador incluya ambos módulos.
  const [{ cert, getApps, initializeApp }, { getFirestore, FieldValue }] =
    await Promise.all([import('firebase-admin/app'), import('firebase-admin/firestore')]);
  const existente = getApps().find(app => app.name === '[DEFAULT]');
  let app;
  try {
    app = existente || initializeApp({ credential: cert(cuenta), projectId: cuenta.projectId });
  } catch { throw incidencia('firebase_credencial'); }
  const store = getFirestore(app);
  const prefix = process.env.VERCEL_ENV === 'production' ? '' : 'preview_v4_';
  return {
    collection: name => store.collection(prefix + name),
    runTransaction: fn => store.runTransaction(fn),
    increment: n => FieldValue.increment(n)
  };
}

export function database() {
  if (!conexion) {
    conexion = conectar().catch(err => {
      conexion = undefined; // No conservar un fallo de arranque en una instancia caliente.
      throw err;
    });
  }
  return conexion;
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

function clasificar(err) {
  if (err instanceof Problema) return err;
  if (err?.code === 'auth/network-request-failed') return incidencia('firebase_temporal');
  if (err?.code?.startsWith?.('auth/') || err?.code === 'unauthenticated') return incidencia('firebase_auth');
  switch (err?.code) {
    case 'ERR_MODULE_NOT_FOUND':
    case 'MODULE_NOT_FOUND': return incidencia('firebase_modulo');
    case 16:
    case 'app/invalid-credential':
    case 'app/invalid-app-options': return incidencia('firebase_credencial');
    case 7:
    case 'permission-denied': return incidencia('firebase_permisos');
    case 5:
    case 'not-found': return incidencia('firebase_base');
    case 4:
    case 'unavailable':
    case 'deadline-exceeded':
    case 14: return incidencia('firebase_temporal');
    default: return new Problema(503, 'El servidor no pudo completar la solicitud. Inténtalo más tarde.', 'servidor');
  }
}

export function fallo(res, err) {
  const problema = clasificar(err);
  if (problema.status >= 500) console.error('Lumina', problema.codigo);
  return res.status(problema.status).json({ ok: false, error: problema.message, codigo: problema.codigo });
}
