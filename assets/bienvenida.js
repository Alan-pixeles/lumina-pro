// Frases de bienvenida dinámicas según la hora del día y si el usuario regresa.
// Rota sin repetir la última frase mostrada en localStorage.

const CLAVE_ULTIMA = 'lumina_ultima_bienvenida_v1';
const CLAVE_VISITAS = 'lumina_visitas_locales_v1';
const CLAVE_ULTIMO_SUB = 'lumina_ultimo_subtitulo_v1';

// Cada entrada es [textoNormal, textoDestacadoEnGradiente] para combinar con el estilo h1 em de Lumina 4.8.
export const BIENVENIDA_POR_HORARIO = {
  madrugada: [
    ['¿Despierto todavía? ', '¿En qué te ayudo esta madrugada?'],
    ['Hola, noctámbulo. ', '¿Qué proyecto sacamos adelante?'],
    ['A esta hora nacen grandes ideas. ', '¿Por dónde empezamos?'],
    ['¿Estudiando o creando de madrugada? ', 'Cuenta conmigo.'],
    ['Buenas madrugadas. ', '¿Qué prefieres hacer ahora?'],
  ],
  manana: [
    ['¡Buenos días! ', '¿Qué quieres hacer hoy?'],
    ['Buen día. ', '¿Creamos una idea, un plan o una imagen?'],
    ['¡Hola, buenos días! ', '¿En qué te ayudo esta mañana?'],
    ['Arranquemos bien el día. ', '¿Qué vamos a crear hoy?'],
    ['¡Buenos días! ', '¿Tienes una tarea, código o diseño en mente?'],
    ['Qué gusto verte esta mañana. ', '¿Por dónde empezamos?'],
    ['¡Buen día! ', 'Pregunta lo que necesites o genera una imagen IA.'],
  ],
  tarde: [
    ['¡Buenas tardes! ', '¿Qué te gustaría hacer hoy?'],
    ['Hola, buenas tardes. ', '¿Resolvemos algo rápido o creamos algo nuevo?'],
    ['¡Qué tal tu tarde! ', '¿En qué te ayuda Lumina Pro?'],
    ['Buenas tardes. ', '¿Chateamos, organizamos un plan o creamos imágenes?'],
    ['¡Hola! ', '¿Avanzamos con tu proyecto esta tarde?'],
    ['Buenas tardes. ', 'Cuéntame qué necesitas y lo resolvemos juntos.'],
    ['¿Listo para avanzar? ', 'Saquemos adelante tus pendientes esta tarde.'],
  ],
  noche: [
    ['¡Buenas noches! ', '¿Qué prefieres hacer hoy?'],
    ['Buenas noches. ', '¿Cerramos el día creando algo genial?'],
    ['¡Hola! ', '¿En qué te acompaño esta noche?'],
    ['Buenas noches. ', '¿Trabajamos en una tarea, un mensaje o una imagen?'],
    ['¿Qué tienes en mente esta noche? ', 'Lumina Pro está listo.'],
    ['Buenas noches. ', 'Aprovechemos este rato para crear algo nuevo.'],
    ['¡Hola, buenas noches! ', 'Dime qué necesitas y empezamos.'],
  ],
};

export const BIENVENIDA_REGRESO = [
  ['¡Qué bueno verte de nuevo! ', '¿Qué quieres hacer hoy?'],
  ['¡Bienvenido de vuelta! ', '¿En qué trabajamos ahora?'],
  ['Hola de nuevo. ', '¿Seguimos creando con Lumina Pro?'],
  ['¡De regreso por aquí! ', '¿Qué prefieres hacer en este chat?'],
];

export const SUBTITULOS_BIENVENIDA = [
  'Pregunta, genera imágenes con IA FLUX, organiza tus notas o responde mensajes.',
  'Chatea, busca en internet, sube archivos PDF/Word/Excel o diseña imágenes en segundos.',
  'Elige una herramienta abajo, selecciona una especialidad o escribe tu idea directamente.',
  'Tu espacio de IA para estudiar, programar, redactar, planificar y crear imágenes.',
  'Escribe en español: respuestas claras, documentos descargables e imágenes IA en un solo lugar.',
];

export function obtenerFranjaHoraria(hora = new Date().getHours()) {
  if (hora < 5) return 'madrugada';
  if (hora < 12) return 'manana';
  if (hora < 19) return 'tarde';
  return 'noche';
}

export function elegirSinRepetir(lista, ultima) {
  if (!Array.isArray(lista) || !lista.length) return null;
  const opciones = lista.length > 1 ? lista.filter((item) => claveItem(item) !== ultima) : lista;
  const pool = opciones.length ? opciones : lista;
  return pool[Math.floor(Math.random() * pool.length)];
}

function claveItem(item) {
  return Array.isArray(item) ? item.join('') : String(item || '');
}

function leerSeguro(clave) {
  try { return localStorage.getItem(clave) || ''; } catch { return ''; }
}

function guardarSeguro(clave, valor) {
  try { localStorage.setItem(clave, valor); } catch {}
}

export function siguienteSaludo({ recurrente = false, hora = new Date().getHours() } = {}) {
  const franja = obtenerFranjaHoraria(hora);
  const visitasPrevias = Number(leerSeguro(CLAVE_VISITAS) || 0);
  guardarSeguro(CLAVE_VISITAS, String(visitasPrevias + 1));

  const esRecurrente = recurrente || visitasPrevias > 0;
  const pool = esRecurrente
    ? [...BIENVENIDA_POR_HORARIO[franja], ...BIENVENIDA_REGRESO]
    : [...BIENVENIDA_POR_HORARIO[franja]];

  const elegida = elegirSinRepetir(pool, leerSeguro(CLAVE_ULTIMA)) || ['¿Qué tienes ', 'en mente?'];
  guardarSeguro(CLAVE_ULTIMA, claveItem(elegida));

  const subtitulo = elegirSinRepetir(SUBTITULOS_BIENVENIDA, leerSeguro(CLAVE_ULTIMO_SUB)) || SUBTITULOS_BIENVENIDA[0];
  guardarSeguro(CLAVE_ULTIMO_SUB, subtitulo);

  return { inicio: elegida[0], enfasis: elegida[1], subtitulo, franja };
}
