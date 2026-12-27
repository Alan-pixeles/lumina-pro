// Datos públicos compartidos por el navegador y el servidor. La API determina
// el plan a partir de una licencia verificada, nunca de un valor del cliente.
export const LITE = 'gemini-3.5-flash-lite';
export const FLASH = 'gemini-3.6-flash';
export const PRO = 'gemini-3.8-flash';
export const RESPALDO = 'gemini-3.1-flash-lite';

export function modeloActual(id) {
  if (id === 'gemini-2.5-flash') return FLASH;
  if (id === 'gemini-3.5-flash') return PRO;
  return id;
}

export const planes = {
  gratis:  { nombre: 'Gratis',      diarias: null, imagenes: 1,  salida: 2400, archivo: 500000,  entrada: 6000,  contexto: 5000 },
  semanal: { precio: 1, nombre: 'Semanal',     diarias: 30,   imagenes: 5,  salida: 4096, archivo: 3000000, entrada: 18000, contexto: 12000 },
  mensual: { precio: 2.5, nombre: 'Mensual VIP', diarias: 60,   imagenes: 10, salida: 8192, archivo: 3000000, entrada: 36000, contexto: 22000 }
};

export const fechaLocal = ms => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/El_Salvador', year:'numeric', month:'2-digit', day:'2-digit'
}).format(ms);
