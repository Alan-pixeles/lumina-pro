import { $, el, icono, boton, abrir, modal, panel, toast, copiar } from './ui.js';

export function contacto() {
  const correo=document.querySelector('meta[name="lumina-soporte"]')?.content;
  if(!correo) return document.createDocumentFragment();
  const enlace=el('a','Soporte · '+correo,'statslink');
  enlace.href='mailto:'+correo+'?subject=Lumina%20Pro';
  enlace.prepend(icono('Mail'));
  return enlace;
}

let acceso;
async function prepararGoogle(post) {
  if(!acceso) acceso=(async()=>{
    const config=await post('cuenta',{accion:'config'});
    if(config.pendiente) return null;
    const [app,sdk]=await Promise.all([
      import('https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js')
    ]);
    const auth=sdk.initializeAuth(app.initializeApp(config,'lumina-google'),{
      persistence:sdk.inMemoryPersistence,popupRedirectResolver:sdk.browserPopupRedirectResolver
    });
    const proveedor=new sdk.GoogleAuthProvider();
    proveedor.setCustomParameters({prompt:'select_account'});
    return async()=>{
      try {
        const {user}=await sdk.signInWithPopup(auth,proveedor);
        return await user.getIdToken();
      } finally {await sdk.signOut(auth);}
    };
  })().catch(e=>{acceso=null;throw e;});
  return acceso;
}

function aviso(e) {
  if(e.codigo) return e.message;
  if(e.code==='auth/popup-closed-by-user') return 'Cerraste Google. Puedes volver a intentarlo.';
  if(e.code==='auth/popup-blocked') return 'Permite ventanas emergentes para Lumina o abre este enlace en Chrome.';
  if(e.code==='auth/unauthorized-domain') return 'Usa el enlace de pruebas autorizado para iniciar sesión.';
  if(e.code==='auth/admin-restricted-operation') return 'El registro todavía no está habilitado.';
  return 'No se pudo conectar. Comprueba tu conexión y vuelve a intentarlo.';
}

export function descargar(chats,memoria,opciones) {
  const a=el('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify({chats,memoria,opciones},null,2)],{type:'application/json'}));
  a.download='Lumina-mis-chats.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}

export async function entrar({post,datos,listo,recargar}) {
  abrir('Mi cuenta');
  const error=el('p','','error');error.setAttribute('role','alert');
  const acceso=boton('Preparando Google…',null,'ShieldCheck','primary');
  acceso.disabled=true;
  const crear=boton('Crear cuenta con código',()=>vincular(),'LockKeyhole');
  panel.append(el('h3','Tu Lumina en cada dispositivo'),
    el('p','Conserva tu pase, créditos, chats y preferencias al cambiar de celular.'),
    acceso,crear,boton('Ya tengo un código privado',restaurar,'Smartphone'),error,
    el('small','Tus datos de invitado se mantienen aparte si entras a una cuenta existente.'),
    boton('Seguir como invitado',()=>modal.close()),contacto());
  let autenticar;
  try {autenticar=await prepararGoogle(post);}
  catch(e) {error.textContent=aviso(e);}
  if(!autenticar) {
    acceso.replaceWith(el('small','El acceso con Google está en preparación.'));
    crear.className='primary';
    return;
  }
  acceso.replaceChildren(icono('ShieldCheck'),'Continuar con Google');
  acceso.disabled=false;
  acceso.onclick=async()=>{
    acceso.disabled=true;error.textContent='';
    try {
      const token=await autenticar();
      if(!acceso.isConnected || !modal.open) return;
      const r=await post('cuenta',{accion:'google',token});
      if(r.ok) return recargar();
      if(r.confirmar && acceso.isConnected && modal.open) vincular(token,r.nombre);
    } catch(e){error.textContent=aviso(e);}
    finally{acceso.disabled=false;}
  };

  function restaurar() {
    abrir('Recuperar cuenta');
    error.textContent='';
    const codigo=el('input');codigo.type='password';codigo.maxLength=90;codigo.autocomplete='off';
    codigo.spellcheck=false;codigo.placeholder='Pega tu código privado';
    const etiqueta=el('label','Código privado de Lumina');etiqueta.append(codigo);
    const acceder=boton('Iniciar sesión',async()=>{
      acceder.disabled=true;error.textContent='';
      try {
        const r=await post('cuenta',{accion:'ingresarPrivada',codigo:codigo.value});
        if(r.ok) {codigo.value='';recargar();}
      } catch(e) {error.textContent=aviso(e);acceder.disabled=false;}
    },'Check','primary');
    codigo.onkeydown=e=>{if(e.key==='Enter')acceder.click();};
    panel.append(el('p','Usa el código que guardaste al crear tu cuenta. La clave de un pase solo sirve para activarlo.'),
      etiqueta,acceder,error,boton('Volver',()=>$('account').click()));
    codigo.focus();
  }

  function vincular(token,nombre) {
    const local=datos();
    abrir(token?'Vincular con Google':'Crear cuenta Lumina');
    error.textContent='';
    const marcar=el('input');marcar.type='checkbox';
    const etiqueta=el('label','','check-sync');
    etiqueta.append(marcar,'Incluir mis chats ('+local.chats.length+') y preferencias');
    const confirmar=el('input');confirmar.type='checkbox';
    let codigo;
    if(token) panel.append(el('p',nombre,'status'));
    else {
      codigo=generarCodigo();
      const clave=el('textarea');clave.rows=2;clave.readOnly=true;clave.value=codigo;clave.className='private-code';
      clave.setAttribute('aria-label','Código privado de recuperación');
      const guardado=el('label','','check-sync');
      guardado.append(confirmar,'Ya guardé mi código en un lugar seguro');
      panel.append(el('p','Guarda este código privado. Quien lo tenga podrá abrir tus chats y usar tu saldo. Solo se muestra aquí. No lo envíes a soporte. Si lo pierdes, no podremos recuperarlo.'),
        clave,boton('Copiar código privado',()=>copiar(codigo),'Copy'),guardado,el('hr'));
    }
    const unir=boton('Vincular mi cuenta',async()=>{
      unir.disabled=true;error.textContent='';
      try {
        if(!await listo()) throw new Error();
        if(!unir.isConnected || !modal.open) return;
        const info=datos();
        if(info.deviceId!==local.deviceId) throw new Error();
        const importar=marcar.checked;
        const final=await post('cuenta',{accion:token?'vincular':'crearPrivada',token,codigo,deviceId:info.deviceId,
          enlace:info.enlace,clave:info.clave,chats:importar?info.chats:[],opciones:importar?info.opciones:{},memoria:importar?info.memoria:''});
        if(final.ok) recargar(true,importar,info);
      } catch(e){error.textContent=aviso(e);unir.disabled=false;}
    },'Check','primary');
    unir.disabled=!token;
    confirmar.onchange=()=>{unir.disabled=!confirmar.checked;};
    panel.append(el('p','Tu saldo y tu pase del ID '+local.deviceId+' pasarán a esta cuenta una sola vez.'),
      etiqueta,el('small','Si marcas la opción, moveremos a Firebase el texto de los chats y las preferencias. Se incluyen los nombres de los adjuntos, sin los archivos. Si la dejas sin marcar, seguirán en este navegador como invitado.'),
      unir,error,boton('Cancelar',()=>modal.close()));
  }
}

function generarCodigo() {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase().match(/.{8}/g).join('-');
}
function proteger(post,rotar=false) {
  abrir(rotar?'Cambiar código privado':'Seguridad de la cuenta');
  const actual=el('input');actual.type='password';actual.maxLength=90;actual.autocomplete='off';
  const etiqueta=el('label','Código privado actual');etiqueta.append(actual);
  const calificar=el('p','','error');calificar.setAttribute('role','alert');
  const nuevo=rotar?generarCodigo():null;
  const confirmar=boton(rotar?'Cambiar código y cerrar otras sesiones':'Cerrar otras sesiones',async()=>{
    if(!actual.value.trim())return actual.focus();
    confirmar.disabled=true;
    try {
      await post('cuenta',{accion:'proteger',actual:actual.value,nuevo});
      actual.value='';modal.close();toast(rotar?'Código cambiado y otras sesiones cerradas.':'Se cerraron las demás sesiones.');
    }catch(e){calificar.textContent=aviso(e);confirmar.disabled=false;}
  },'ShieldCheck','primary');
  if(rotar) {
    const texto=el('textarea','','private-code');texto.readOnly=true;texto.rows=3;texto.value=nuevo;
    texto.setAttribute('aria-label','Nuevo código privado');
    const guardado=el('label','','check-sync'),aceptar=el('input');aceptar.type='checkbox';
    guardado.append(aceptar,'Guardé el nuevo código en un lugar seguro');
    confirmar.disabled=true;aceptar.onchange=()=>{confirmar.disabled=!aceptar.checked;};
    panel.append(el('p','Este código sustituirá al anterior. Guarda una copia antes de continuar. No lo compartas, ni siquiera con soporte.'),
      texto,boton('Copiar nuevo código',()=>copiar(nuevo),'Copy'),guardado);
  }
  panel.append(el('small','Los demás dispositivos perderán acceso a la cuenta en su próxima conexión. Este dispositivo seguirá conectado. Se conservarán tus chats y tu saldo.'),
    etiqueta,confirmar,calificar);
  if(!rotar)panel.append(boton('Cambiar código privado',()=>proteger(post,true),'LockKeyhole'));
  panel.append(boton('Volver',()=>$('account').click()));
}

export function miCuenta({cuenta,post,refrescar,recargar,datos,pendiente,estado}) {
  abrir('Mi cuenta');
  const error=el('p','','error');error.setAttribute('role','alert');
  const avisoEstado=el('p',estado,'status');
  const actualizar=boton('Sincronizar ahora',async()=>{
    actualizar.disabled=true;
    try {await refrescar();}finally{if(actualizar.isConnected) $('account').click();}
  },'RefreshCw','primary');
  const cerrar=boton('Cerrar sesión',async()=>{
    if(pendiente) {
      abrir('Hay cambios sin guardar');
      panel.append(el('p','Al salir se perderán los cambios pendientes en esta pestaña. Puedes descargar una copia antes de continuar.'),
        copia,boton('Volver',()=>$('account').click()),
        boton('Salir sin guardar',salir,'X','destructive'),error);
      return;
    }
    await salir();
  },'X','destructive');
  async function salir() {
    cerrar.disabled=true;
    try {await post('cuenta',{accion:'salir'});recargar();}
    catch(e){error.textContent=aviso(e);cerrar.disabled=false;}
  }
  const asociar=boton('Vincular también con Google',async()=>{
    abrir('Añadir acceso con Google');
    error.textContent='';
    const campo=el('input');
    campo.type='password';campo.autocomplete='off';campo.maxLength=90;
    const etiqueta=el('label','Confirma tu código privado');etiqueta.append(campo);
    const confirmar=boton('Continuar con Google',null,'ShieldCheck','primary');
    confirmar.disabled=true;
    panel.append(el('p','Podrás acceder a esta misma cuenta con Google o con tu código privado. Elige una cuenta de Google que aún no uses en Lumina.'),
      etiqueta,confirmar,error,boton('Cancelar',()=>$('account').click()));
    try {
      const autenticar=await prepararGoogle(post);
      if(!autenticar) return;
      confirmar.disabled=false;
      confirmar.onclick=async()=>{
        if(!campo.value.trim())return campo.focus();
        confirmar.disabled=true;
        try {
          const token=await autenticar();
          if(!modal.open || !campo.isConnected)return;
          await post('cuenta',{accion:'asociarGoogle',codigo:campo.value,token});
          campo.value='';cuenta.puedeAsociar=false;modal.close();toast('Google vinculado a tu cuenta Lumina.');
        }catch(e){error.textContent=aviso(e);confirmar.disabled=false;}
      };
    }catch(e){error.textContent=aviso(e);}
  },'ShieldCheck');
  asociar.hidden=!cuenta.puedeAsociar || !!pendiente;
  const seguridad=boton('Seguridad de la cuenta',()=>proteger(post),'ShieldCheck');
  seguridad.hidden=!cuenta.privada || !!pendiente;
  const copia=boton('Descargar copia de mis chats',()=>descargar(datos().chats,datos().memoria,datos().opciones),'Download');
  panel.append(el('h3',cuenta.nombre),avisoEstado,
    el('p','Se guardan tus últimos 50 chats, hasta 800 KB en total. Los archivos originales quedan fuera. La sesión dura siete días.'),
    actualizar,asociar,seguridad,copia,cerrar,error,contacto());
}

let instalar;
export const esAppInstalada = () =>
  matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  instalar = e;
  const b = $('installBtn');
  if (b && !esAppInstalada()) b.hidden = false;
});
window.addEventListener('appinstalled', () => {
  instalar = null;
  const b = $('installBtn');
  if (b) b.hidden = true;
  toast('Lumina Pro instalada como aplicación');
});

export async function activarInstalacion() {
  if (esAppInstalada()) {
    toast('Ya estás usando Lumina Pro como aplicación.');
    return;
  }
  if (instalar) {
    const evento = instalar;
    instalar = null;
    await evento.prompt();
    return;
  }
  const esIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  abrir('Instalar Lumina Pro como app');
  panel.append(
    el('p', esIOS
      ? 'En Safari toca el botón Compartir (cuadro con flecha hacia arriba) y selecciona «Añadir a pantalla de inicio».'
      : 'En Chrome (Android o PC), toca el menú de tres puntos (⋮) y elige «Instalar aplicación» o «Añadir a pantalla de inicio». Se instalará en tu celular como una app nativa sin ocupar espacio extra.'),
    el('small', 'Tendrás su propio icono de Lumina Pro en pantalla completa y acceso instantáneo.'),
    boton('Entendido', () => modal.close(), 'Check', 'primary')
  );
}

export function instalarApp() {
  if (esAppInstalada()) return el('small', 'Ya estás usando Lumina como aplicación.');
  return boton('Instalar Lumina Pro', activarInstalacion, 'Smartphone');
}
