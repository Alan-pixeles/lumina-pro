// Datos públicos compartidos por el navegador y el servidor. La API determina
// el plan a partir de una licencia verificada, nunca de un valor del cliente.
export const LITE = 'gemini-3.5-flash-lite';
export const planes = {
  gratis:  { nombre: 'Gratis',      diarias: null, salida: 800,  archivo: 500000,  entrada: 6000,  contexto: 5000 },
  semanal: { nombre: 'Semanal',     diarias: 30,   salida: 2000, archivo: 3000000, entrada: 18000, contexto: 12000 },
  mensual: { nombre: 'Mensual VIP', diarias: 60,   salida: 4000, archivo: 3000000, entrada: 36000, contexto: 22000 }
};

export const fechaLocal = ms => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/El_Salvador', year:'numeric', month:'2-digit', day:'2-digit'
}).format(ms);
