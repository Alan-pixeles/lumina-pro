const boton=document.getElementById('entrar');
const estados={
  disponible:['Te damos la bienvenida','Tu lugar se reserva cuando pulses el botón. Prueba el chat, busca en internet y descarga documentos.','Entrar a la prueba'],
  completo:['Cupo completo','Los cinco lugares de esta prueba ya están ocupados. Si ya participaste, abre la invitación en el mismo navegador que usaste la primera vez.'],
  fin:['La prueba ha terminado','Gracias por tu interés en Lumina Pro. Esta invitación ya venció.'],
  cookies:['Necesitamos las cookies','Abre este enlace en tu navegador habitual y permite las cookies para conservar tu lugar.','Volver a comprobar'],
  error:['No pudimos comprobar tu acceso','Revisa la conexión e inténtalo de nuevo desde este mismo navegador.','Volver a comprobar']
};
function mostrar(modo){
  const [titulo,detalle,accion]=estados[modo];
  document.querySelector('main').dataset.modo=modo;
  document.getElementById('titulo').textContent=titulo;
  document.getElementById('detalle').textContent=detalle;
  document.getElementById('nota').hidden=modo!=='disponible';
  boton.hidden=!accion;
  boton.disabled=false;
  boton.textContent=accion||'';
  boton.onclick=()=>consultar(modo==='disponible');
}
async function consultar(entrar=false){
  boton.disabled=true;
  if(entrar)boton.textContent='Reservando tu lugar…';
  async function ejecutar(){
    const r=await fetch('/api/piloto',{method:entrar?'POST':'GET',cache:'no-store',
      credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(18000),
      ...(entrar&&{headers:{'Content-Type':'application/json'},body:JSON.stringify({accion:'entrar'})})});
    const dato=await r.json();
    if(r.status===410)return mostrar('fin');
    if(dato.codigo==='cookies')return mostrar('cookies');
    if(r.status===409&&dato.estado==='completo')return mostrar('completo');
    if(!r.ok)throw new Error();
    if(dato.estado==='admitido')return location.replace('/api/piloto?chat=1');
    if(dato.estado==='disponible')return mostrar('disponible');
    throw new Error();
  }
  try {
    // Dos pestañas abiertas a la vez deben compartir la cookie de entrada.
    if(navigator.locks)await navigator.locks.request('lumina-entrada-45',ejecutar);
    else await ejecutar();
  }catch{mostrar('error');}
}
consultar();
