// Los apuntes por especialidad nunca se añaden al contexto de otra especialidad.
export const especialidades=['general','profesor','software','negocios','traductor','redactor','seguridad'];
export function opcionesValidas(valor) {
  const porRol={};
  for(const rol of especialidades) {
    const nota=valor?.porRol?.[rol];
    if (typeof nota==='string' && nota.trim()) porRol[rol]=nota.trim().slice(0,350);
  }
  return {porRol,pausada:valor?.pausada===true,ahorro:valor?.ahorro!==false};
}
export function recordar(memoria,opciones,rol) {
  if (opciones.pausada) return '';
  const textos=[memoria,opciones.porRol[rol]].filter(Boolean);
  return [...new Set(textos)].join('\n');
}
