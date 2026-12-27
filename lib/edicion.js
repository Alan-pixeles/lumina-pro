// Solo una compilación de Preview se destina a la invitación externa.
// El despliegue de administración se compila con invitacion desactivada.
const invitacion = false;
export const esPrueba = (env=process.env) =>
  env.VERCEL_ENV==='preview' && env.VERCEL_GIT_COMMIT_REF==='lumina-pro-4.0';
export const soloPiloto = invitacion && esPrueba();
export const piloto = Object.freeze({
  id:'lumina45_diciembre26',
  hasta: Date.parse('2026-12-23T19:25:23-06:00'),
  limite:5
});
