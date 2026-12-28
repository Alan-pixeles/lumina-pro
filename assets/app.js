import {ejemploRespuesta,separarRespuestas,reducirCaptura} from './respuestas.js';
import {guardarAvance,limpiarAvance,planLocal,conAvance,notaEjemplo,planEjemplo,separarPlan,ultimoPendiente} from './tareas.js';
import {vozValida,tonos} from './voz.js';
import { detenerLectura } from "./lectura.js";
import { plantillas, plantillasExtra, atajosDiarios, componer } from './plantillas.js';
import {dictar} from './dictado.js';
import { $, el, icono, boton, abrir, modal, panel, toast, copiar, respuesta, mostrarPlan, mostrarRespuestas } from './ui.js';
import { preferencias, elegirVoz } from './recuerdos.js';
import { opcionesValidas, recordar, sugerir, largoRecuerdo, maxRecuerdos } from './memoria.js';
import { entrar, miCuenta, instalarApp, activarInstalacion, esAppInstalada, contacto } from './cuenta.js';
import { modelos, proximosModelos, roles, contexto, recibir } from './conversacion.js';

import {vencePronto,plazo} from './negocio.js';
import { LITE, modeloActual, planes as niveles, fechaLocal } from './planes.js';
import { siguienteSaludo } from './bienvenida.js';
import { abrirEstudioImagen, describirCuotaImagen, mostrarEjemplosEstilos, mostrarTarjetaImagen, pintarCargandoImagen, registrarImagenEnSesion } from './imagen.js';
import { abrirEstudioArchivos, detectarFormatoArchivo } from './archivos.js';
import { tarjetasEspecialidad } from './especialidades.js';

const finPiloto=Number(document.querySelector('meta[name="lumina-piloto"]')?.content);
if(finPiloto){
  history.replaceState(null,'','/');
  const revisar=()=>{if(Date.now()>=finPiloto)location.replace('/');};
  setTimeout(revisar,Math.max(0,finPiloto-Date.now()+100));
  document.addEventListener('visibilitychange',revisar);
}
const phone='50370666258';
const H='lumina_historial_v1', PLAN='lumina_plan_activo_v1', DEVICE='lumina_device_id_v1';
const REF='lumina_ref_pendiente_v2', LEGACY='lumina_trial_credits_v5';
const leer=(k,fallback='')=>{try{return localStorage.getItem(k)??fallback;}catch{return fallback;}};
const guardar=(k,v)=>{try { if(v===null) localStorage.removeItem(k);else localStorage.setItem(k,v); return true; } catch { return false; }};
const json=(k,fallback)=>{try{return JSON.parse(leer(k))??fallback;}catch{return fallback;}};
const elegir=(map,k,otro)=>Object.hasOwn(map,k)?k:otro;
let model=elegir(modelos,modeloActual(leer('lumina_selected_model')),LITE);
let rol=elegir(roles,leer('lumina_selected_role'),'general');
let instalacion=leer('lumina_instalacion44');
if(!/^[a-f0-9-]{36}$/.test(instalacion)) {
  instalacion=crypto.randomUUID();
  guardar('lumina_instalacion44',instalacion);
}
const OPCIONES='lumina_preferencias43';
let memoria='', opcionesIA=opcionesValidas(), referencia='', pausa=false;
let deviceId=leer(DEVICE);
if(!/^\d{4}$/.test(deviceId)) deviceId=String(1000+crypto.getRandomValues(new Uint32Array(1))[0]%9000);
guardar(DEVICE,deviceId);
let plan=null, saldo=null, invitaciones=0, enlace='';
let uso=null;
let actual=null, archivo=null, leyendo=false, peticion=null, sesion=null, visita=false;
const scroll=$('scroll'), prompt=$('prompt'), messages=$('messages');
const movil=matchMedia('(max-width:850px)');
document.querySelectorAll('[data-icon]').forEach(n=>n.append(icono(n.dataset.icon)));

let cuenta=null, nube=null, pendiente=null, guardando=null, iniciando=true;
let estadoNube='', falloCuenta=false;
const CAMBIO='lumina_cambio_v42';
const cabeceras=()=>({'Content-Type':'application/json',...(cuenta && {'X-Lumina-Cuenta':cuenta.id})});
const datosLocales=()=>({chats:lista(),memoria,opciones:opcionesIA,deviceId,enlace,clave:pago()?.clave});
function recargar(nueva,importar,info) {
  pendiente=null;
  if(nueva) {
    if(importar && JSON.stringify(lista())===JSON.stringify(info.chats)) guardar(H,null);
    if(importar && leer('lumina_memoria_v4')===info.memoria) guardar('lumina_memoria_v4',null);
    if(importar && JSON.stringify(opcionesValidas(json(OPCIONES,{})))===JSON.stringify(info.opciones))guardar(OPCIONES,null);
    guardar(PLAN,null);guardar(DEVICE,null);guardar(REF,null);
  }
  guardar(CAMBIO,crypto.randomUUID());
  location.reload();
}
window.addEventListener('storage',e=>{if(e.key===CAMBIO) location.reload();});
window.addEventListener('pageshow',e=>{if(e.persisted) location.reload();});
window.addEventListener('beforeunload',e=>{if(pendiente){e.preventDefault();e.returnValue='';}});
function indicar(texto,tipo='') {
  estadoNube=texto;
  $('syncStatus').textContent=texto;
  $('syncStatus').dataset.state=tipo;
}
function instalarDatos(datos) {
  nube=datos;memoria=datos.memoria;opcionesIA=opcionesValidas(datos.opciones);modo();
  if(actual && !peticion) {
    const remoto=datos.chats.find(c=>c.id===actual.id);
    if(remoto?.revision!==actual.revision && !prompt.value && !archivo) mostrarChat(remoto||null);
  }
  historial();
  indicar('Sincronizado','ok');
}
function subir(cambio) {
  if(guardando) return guardando;
  pendiente=cambio;
  indicar('Guardando…');
  guardando=post('cuenta',{accion:'guardar',cambio}).then(datos=>{
    pendiente=null;
    if(cambio.tipo==='chat' && actual?.id===cambio.id) actual.revision=cambio.operacion;
    instalarDatos(datos);
    return true;
  }).catch(e=>{
    if(e.codigo==='conflicto' && cambio.tipo==='chat') {
      // Preservar ambos textos sin sobrescribir la versión de otro dispositivo.
      const chat={...cambio.chat,id:crypto.randomUUID(),titulo:'Copia · '+cambio.chat.titulo.slice(0,220)};
      pendiente={tipo:'chat',chat,id:chat.id,revision:null,operacion:crypto.randomUUID()};
      actual=chat;
      nube.chats=[chat,...nube.chats.filter(c=>c.id!==cambio.id)];
      historial();
      toast('Hay otra versión de este chat. Pulsa Sincronizar para guardar una copia.');
    } else if(e.codigo==='conflicto') {
      pendiente=null;
      if(cambio.tipo==='memoria') {memoria=nube.memoria;opcionesIA=opcionesValidas(nube.opciones);modo();}
      toast('Hay otra versión. Se conservó el cambio del otro dispositivo. Vuelve a sincronizar.');
    } else toast(e.codigo?e.message:'Falta guardar. Reintenta desde Mi cuenta antes de salir.');
    indicar(pendiente?'Cambios pendientes':'Actualizar cuenta','error');
    return false;
  }).finally(()=>{guardando=null;});
  return guardando;
}
async function actualizarNube() {
  if(guardando) return guardando;
  if(pendiente) return subir(pendiente);
  indicar('Sincronizando…');
  try {instalarDatos(await post('cuenta',{accion:'leer'}));return true;}
  catch(e) {indicar('Sin sincronizar','error');throw e;}
}
$('account').onclick=async()=>{
  if(peticion||leyendo||guardando) return toast('Espera a que termine la operación.');
  menu(false);
  if(sesion) await sesion;
  if(falloCuenta && !cuenta) {
    abrir('Sesión vencida');
    panel.append(el('p','Vuelve al modo invitado y entra con tu cuenta para recuperar tus datos.'),
      boton('Volver al modo invitado',async()=>{
        try {await post('cuenta',{accion:'salir'});recargar();} catch {toast('Vuelve a abrir Lumina.');}
      },'RefreshCw','primary'));
    return;
  }
  if(iniciando && !await sincronizar()) return toast('No se pudo recuperar tu sesión. Reintenta en un momento.');
  if(!cuenta) return entrar({post,datos:datosLocales,listo:sincronizar,recargar});
  miCuenta({cuenta,post,refrescar:sincronizar,recargar,datos:datosLocales,pendiente,estado:estadoNube});
};

function cambiarTema(light) {
  document.documentElement.dataset.theme=light?'light':'dark';
  document.querySelector('meta[name="theme-color"]').content=light?'#f8faff':'#090c14';
  $('theme').replaceChildren(icono(light?'Moon':'Sun'));
  guardar('lumina_tema',light?'light':'dark');
}
cambiarTema(leer('lumina_tema')==='light');
$('theme').onclick=()=>cambiarTema(document.documentElement.dataset.theme!=='light');

function menu(abierto) {
  document.body.classList.toggle('open',abierto);
  $('shade').hidden=!abierto;
  document.querySelector('main').inert=abierto;
  $('menu').setAttribute('aria-expanded',String(abierto || (!movil.matches && !document.body.classList.contains('compact'))));
  if(abierto) $('closeMenu').focus();
}
$('menu').onclick=()=>{
  if(movil.matches) menu(true);
  else {document.body.classList.toggle('compact');menu(false);}
};
$('closeMenu').onclick=$('shade').onclick=()=>menu(false);
movil.addEventListener('change',()=>menu(false));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!modal.open) menu(false);});

let organizando=false, respondiendo=false, antesDeResponder=null, carga=0;
const recibido=$('received'), tiposArchivo=$('file').accept;
const esImagen=nombre=>/\.(png|jpe?g|gif|webp)$/i.test(nombre);
function modoRespuesta(activo){
  if(!activo){
    antesDeResponder=null;
    recibido.value='';
    carga++;
  }
  respondiendo=activo;
  $('replyForm').hidden=$('replyChip').hidden=!activo;
  $('replyError').hidden=true;
  $('file').accept=activo?'.png,.jpg,.jpeg,.webp,.gif':tiposArchivo;
  $('role').hidden=$('web').hidden=$('genImage').hidden=$('memoryMode').hidden=activo;
  $('composer').classList.toggle('planning',activo);
  prompt.placeholder=activo?'Escribe o dicta tu intención…':'Escribe a Lumina…';
  prompt.setAttribute('aria-label',activo?'Lo que quieres responder':'Mensaje a Lumina');
  ajustar();
}
function iniciarRespuesta(){
  if(peticion || leyendo)return;
  if(temaWeb)return toast('Quita la búsqueda web para preparar tu respuesta.');
  if(archivo && !esImagen(archivo.nombre))return toast('Quita el documento o adjunta una captura.');
  if(modal.open)modal.close();
  antesDeResponder={texto:prompt.value,archivo};
  organizar(false);
  $('welcome').hidden=true;
  modoRespuesta(true);
  scroll.scrollTop=0;
  $('replyTitle').focus({preventScroll:true});
}
$('startReply').onclick=iniciarRespuesta;
$('closeReply').onclick=()=>{
  prompt.value=antesDeResponder.texto;
  adjuntar(antesDeResponder.archivo);
  modoRespuesta(false);
  $('welcome').hidden=false;
  $('startReply').focus();
};
recibido.oninput=ajustar;
$('addScreen').onclick=()=>$('file').click();
$('viewScreen').onclick=()=>{
  if(!archivo||!respondiendo)return;
  const extension=archivo.nombre.split('.').pop().toLowerCase();
  const img=el('img');
  img.alt='Captura que vas a enviar';
  img.src='data:image/'+(extension==='jpg'?'jpeg':extension)+';base64,'+archivo.data;
  img.style.width='100%';
  abrir('Revisa tu captura',true).append(img);
};
const intenciones=['Aceptar','Decir que no con amabilidad','Pedir más detalles','Proponer otra hora'];
[...$('intentions').children].forEach((b,i)=>{
  b.onclick=()=>{
    const actual=prompt.value.trim();
    prompt.value=(!actual || intenciones.includes(actual))?intenciones[i]:actual+' · '+intenciones[i];
    ajustar();prompt.focus();
  };
});
$('demoReply').onclick=()=>{
  if(peticion)return;
  abrir('¿Qué respondo?');
  const muestra=el('div','','demo-plan');
  muestra.append(el('small','Ejemplo interactivo · Sin gastar créditos'),
    el('p',ejemploRespuesta.mensaje,'demo-note'),el('p',ejemploRespuesta.intencion));
  const resultado=el('div');
  mostrarRespuestas(resultado,separarRespuestas(ejemploRespuesta.texto));
  muestra.append(resultado);
  panel.append(muestra,boton('Probar con mi mensaje',iniciarRespuesta,'MessageCircle','primary'));
};
function organizar(activo){
  organizando=activo;
  $('planChip').hidden=!activo;
  $('startPlan').setAttribute('aria-pressed',String(activo));
  $('composer').classList.toggle('planning',activo);
  prompt.placeholder=activo?'Escribe o dicta tus notas…':temaWeb?'¿Qué quieres saber? (opcional)':'Escribe a Lumina…';
  ajustar();
}
function iniciarPlan(){
  if(peticion)return;
  if(temaWeb)return toast('Quita la búsqueda web para organizar tus notas.');
  if(modal.open)modal.close();
  organizar(true);prompt.focus();
}
$('startPlan').onclick=iniciarPlan;
$('removePlan').onclick=()=>{organizar(false);prompt.focus();};
$('demoPlan').onclick=()=>{
  if(peticion)return;
  abrir('De notas a plan');
  const muestra=el('div','','demo-plan');
  muestra.append(el('small','Ejemplo interactivo · Sin gastar créditos'),el('p',notaEjemplo,'demo-note'));
  mostrarPlan(muestra,separarPlan(planEjemplo));
  panel.append(muestra,boton('Crear mi plan',iniciarPlan,'ListChecks','primary'));
};

let modoInicio='guias';
const botonesInicio={guias:'guias',estudio:'catEstudio',trabajo:'catTrabajo',negocio:'catNegocio',rapidas:'rapidas'};
function elegirInicio(modo){
  modoInicio=modo;
  pintarInicio();
}
for(const [clave,id] of Object.entries(botonesInicio)) {
  $(id).onclick=()=>elegirInicio(clave);
}

function prepararMensaje(texto,revisar=false){
  if(texto.length>prompt.maxLength)return toast('El mensaje es demasiado largo. Acorta el texto antes de continuar.');
  organizar(false);
  prompt.value=texto;
  if(modal.open)modal.close();
  ajustar();prompt.focus();
  const cursor=revisar?0:texto.length;
  prompt.setSelectionRange(cursor,cursor);
  if(revisar)prompt.scrollTop=0;
}

function abrirGuia(guia){
  if(peticion)return;
  abrir(guia.titulo);
  const tema=el('textarea'), detalle=el('textarea'), opcion=el('select');
  tema.rows=3;tema.maxLength=prompt.maxLength;tema.placeholder=guia.ejemplo;tema.value=prompt.value;
  detalle.rows=2;detalle.maxLength=1200;detalle.placeholder=guia.pista;
  for(const valor of guia.opciones)opcion.add(new Option(valor,valor));
  const campo=(titulo,nodo)=>{
    const label=el('label',titulo,'guide-field');
    label.append(nodo);return label;
  };
  const ejemplo=boton('Usar ejemplo',()=>{
    if(!tema.value.trim()){tema.value=guia.ejemplo;estado();tema.focus();}
  },'Sparkles','example');
  const pie=el('div','','guide-foot');
  const revisar=boton('Revisar mensaje',()=>{
    const texto=componer(guia,tema.value,opcion.value,detalle.value);
    if(texto)prepararMensaje(texto,true);
  },'ArrowUpRight','primary');
  function estado(){
    ejemplo.disabled=!!tema.value.trim();
    revisar.disabled=!tema.value.trim();
  }
  tema.oninput=estado;
  estado();
  pie.append(ejemplo,el('small','Revisar es gratis'));
  panel.append(campo(guia.campo,tema),pie,campo(guia.opcion,opcion),campo('Detalles opcionales',detalle),revisar);
}

let saludoActual={inicio:'¿Qué tienes ',enfasis:'en mente?',subtitulo:'Pregunta, crea archivos PDF/Word/Excel o genera imágenes con IA.'};
function rotarSaludo(){
  saludoActual=siguienteSaludo({recurrente:lista().length>0||!!pago()});
  pintarInicio();
}
function pintarInicio(){
  const [,,,inicio,fin,ideas]=roles[rol];
  const esGeneral=rol==='general';
  const esp=!esGeneral ? tarjetasEspecialidad[rol] : null;
  $('welcome').classList.toggle('general',esGeneral);
  $('toolsHome').hidden=!esGeneral;
  $('planHome').hidden=!esGeneral;
  if(!esGeneral && organizando)organizar(false);
  $('atajos').hidden=!esGeneral;
  $('subtitle').hidden=false;
  $('subtitle').textContent=esp?.subtitulo || saludoActual.subtitulo;
  for(const [clave,id] of Object.entries(botonesInicio)) {
    $(id).setAttribute('aria-pressed',String(modoInicio===clave));
  }
  if(esGeneral){
    $('title').replaceChildren(saludoActual.inicio,el('em',saludoActual.enfasis));
  }else{
    $('title').replaceChildren(inicio+' ',el('em',fin));
  }
  const cajaRol=$('roleCards');
  cajaRol.hidden=!esp;
  cajaRol.replaceChildren();
  if(esp) {
    for(const t of esp.tarjetas) {
      const sec=el('section','',t.tema);
      sec.setAttribute('aria-label',t.titulo);
      const copy=el('div','','plan-copy');
      const h2=el('h2',t.titulo);
      if(t.etiqueta) h2.append(' ',el('small',t.etiqueta,'role-pill'));
      const p=el('p',t.descripcion);
      const btns=el('div','','start-buttons');
      const b1=boton(t.principal.texto,()=>prepararMensaje(t.principal.prompt),t.icono,'role-cta');
      const b2=boton(t.secundario.texto,()=>prepararMensaje(t.secundario.prompt),null,'role-sec');
      btns.append(b1,b2);
      copy.append(h2,p,btns);
      const img=el('img','','plan-art');
      img.src=t.imagen;img.alt='';img.width=252;img.height=190;
      sec.append(copy,img);
      cajaRol.append(sec);
    }
  }
  const destino=$('ideas');
  destino.replaceChildren();
  function tarjeta(icon,titulo,desc,accion){
    const b=boton('',accion,null,'idea');
    b.title=desc;
    const iq=el('i','','art'),arrow=icono('ArrowUpRight');
    iq.append(icono(icon));arrow.classList.add('arrow');
    b.append(iq,arrow,el('strong',titulo),el('span',desc));destino.append(b);
  }
  if(esGeneral && modoInicio==='guias') {
    for(const guia of [...plantillas,...plantillasExtra])tarjeta(guia.icono,guia.titulo,guia.descripcion,()=>abrirGuia(guia));
  }else if(esGeneral && atajosDiarios[modoInicio]) {
    for(const [icon,titulo,desc,texto,rolSugerido] of atajosDiarios[modoInicio]){
      tarjeta(icon,titulo,desc,()=>{
        if(rolSugerido && Object.hasOwn(roles,rolSugerido) && rol!==rolSugerido){
          rol=rolSugerido;guardar('lumina_selected_role',rol);selectores();
        }
        prepararMensaje(texto);
      });
    }
  }else{
    for(const [icon,titulo,desc,texto] of ideas){
      tarjeta(icon,titulo,desc,()=>{
        const anterior=ideas.find(idea=>prompt.value.startsWith(idea[3]));
        prepararMensaje(texto+prompt.value.slice(anterior?.[3].length||0));
      });
    }
  }
}

function selectores() {
  modo();
  if (!pago()) model=LITE;
  $('modelName').textContent=modelos[model][0];
  $('roleName').textContent=roles[rol][0];
  $('role').setAttribute('aria-label','Especialidad · '+roles[rol][0]);
  $('roleShort').textContent=({general:'General',profesor:'Tutor',software:'Software',negocios:'Negocios',traductor:'Traducir',redactor:'Redactar',seguridad:'Seguridad',salud:'Salud'})[rol];
  $('footnote').textContent=rol==='salud'?'Orientación informativa: no reemplaza a un médico. En una emergencia llama al número de emergencias de tu país. No compartas datos personales sensibles.':'Verifica las respuestas. Evita compartir datos personales o confidenciales.';
  $('roleIcon').replaceChildren(icono(roles[rol][1]));
  pintarInicio();
}
function opciones(esModelo) {
  if(peticion) return toast('Espera a que termine la respuesta.');
  abrir(esModelo?'Modelo de IA':'Especialidad');
  for(const [k,[nombre,icon,desc]] of Object.entries(esModelo?modelos:roles)) {
    const activo=k===(esModelo?model:rol);
    const bloqueado=esModelo && k!==LITE && !pago();
    const b=boton('',()=>{
      if(bloqueado) return planes();
      if(esModelo) model=k; else rol=k;
      guardar(esModelo?'lumina_selected_model':'lumina_selected_role',k);
      selectores();modal.close();
    },null,activo?'pick selected':'pick');
    b.setAttribute('aria-pressed',String(activo));
    const art=el('i','','art');art.append(icono(icon));
    const label=el('span');label.append(el('b',nombre),el('small',desc));
    b.append(art,label);
    if(bloqueado) {
      const marca=el('span','Con pase','locked');marca.prepend(icono('LockKeyhole'));b.append(marca);
    } else if(activo)b.append(icono('Check'));
    panel.append(b);
  }
  if(esModelo) {
    for(const [nombre,icon,desc] of proximosModelos) {
      const b=boton('',()=>{
        toast(nombre+' llegará pronto para llevar tus proyectos al siguiente nivel.');
      },null,'pick upcoming');
      b.setAttribute('aria-disabled','true');
      const art=el('i','','art');art.append(icono(icon));
      const label=el('span');label.append(el('b',nombre),el('small',desc));
      const marca=el('span','Próximamente','soon-pill');marca.prepend(icono('Clock3'));
      b.append(art,label,marca);
      panel.append(b);
    }
    panel.append(el('small','Si un modelo llega al límite interno o no está disponible, Lumina puede responder con Lite y te lo indicará.'));
  }
}
$('model').onclick=()=>opciones(true);
$('role').onclick=()=>opciones(false);
function modo() {
  const activo=!opcionesIA.pausada && ((opcionesIA.tono||'natural')!=='natural'||(opcionesIA.trato||'auto')!=='auto');
  $('myTone').classList.toggle('chosen',!!activo);
  $('myTone').title='Cómo te habla Lumina · '+(activo?tonos[opcionesIA.tono]||'Natural':'Natural');
  $('memoryMode').setAttribute('aria-label',opcionesIA.pausada?'Memoria en pausa. Personalizar':'Personalizar memoria y ahorro');
  $('memoryMode').classList.toggle('enabled',!!recordar(memoria,opcionesIA,rol));
  $('memoryMode').classList.toggle('paused',opcionesIA.pausada);
  $('memoryMode').title=opcionesIA.pausada?'Memoria en pausa':'Memoria y ahorro';
}
function seleccion(titulo,detalle,activo) {
  const label=el('label','','check-sync option43'),input=el('input');
  input.type='checkbox';input.checked=activo;
  const text=el('span',titulo);text.append(el('small',detalle));
  label.append(input,text);return {label,input};
}
async function guardarPreferencias(nuevaMemoria,nuevasOpciones){
  if(peticion||sesion||guardando||pendiente)return toast('Espera a que termine la sincronización.');
  memoria=nuevaMemoria;
  opcionesIA=opcionesValidas(nuevasOpciones);
  modo();modal.close();
  if(cuenta) {
    if(await subir({tipo:'memoria',memoria,opciones:opcionesIA,revision:nube.revMemoria})) toast('Preferencias sincronizadas');
  } else {
    const ok=guardar('lumina_memoria_v4',memoria)&&guardar(OPCIONES,JSON.stringify(opcionesIA));
    toast(ok?'Preferencias guardadas':'Solo se aplicarán en esta pestaña.');
  }
}
async function personalizar(sugerencia='',soloVoz=false) {
  if(peticion||leyendo)return toast('Espera a que termine la consulta.');
  if(sesion) await sesion;
  if(guardando)await guardando;
  if(iniciando || (cuenta&&!nube)||pendiente)return toast('Actualiza la sesión en Mi cuenta antes de cambiar las preferencias.');
  menu(false);abrir(soloVoz?'Cómo te habla Lumina':'Personalizar');
  const voz=elegirVoz(opcionesIA);
  if(soloVoz){
    panel.append(voz.caja,
      el('small',opcionesIA.pausada?'Tu memoria está en pausa. Puedes guardar el tono y activarlo en Personalizar.':'Este estilo se aplica al conversar. Puedes pedir otro tono en cualquier mensaje.'),
      boton('Guardar tono',()=>guardarPreferencias(memoria,{...opcionesIA,...voz.leer()}),'Check','primary'));
    if(opcionesIA.pausada)panel.append(boton('Ir a Personalizar',()=>personalizar(),'Settings2'));
    return;
  }
  const input=el('textarea');input.rows=2;input.maxLength=700;input.value=memoria;
  input.placeholder='Por ejemplo, usa palabras sencillas y ejemplos de El Salvador.';
  const general=sugerencia && (sugerencia.length>largoRecuerdo || opcionesIA.recuerdos?.length>=maxRecuerdos);
  const favoritos=preferencias(opcionesIA,general?'':sugerencia);
  if(general) {
    if((memoria+'\n'+sugerencia).trim().length<=700){input.value=(memoria+'\n'+sugerencia).trim();toast('Revisa la sugerencia en Memoria general.');}
    else toast('No hay espacio para toda la sugerencia. Revisa tu memoria.');
  }
  const label=el('label','Memoria general');label.append(input);
  const selector=el('select'),nota=el('textarea');
  selector.setAttribute('aria-label','Especialidad de la nota');
  for(const [id,[nombre]] of Object.entries(roles))selector.add(new Option(nombre,id));
  const notas={...opcionesIA.porRol};
  selector.value=rol;nota.value=notas[rol]||'';nota.rows=2;nota.maxLength=350;
  nota.placeholder='Esta nota se usa solo con la especialidad elegida.';
  nota.setAttribute('aria-label','Nota para esta especialidad');
  nota.oninput=()=>{notas[selector.value]=nota.value;};
  selector.onchange=()=>{nota.value=notas[selector.value]||'';};
  const grupo=el('label','Memoria por especialidad');grupo.append(selector);
  const pausar=seleccion('Usar mi memoria','Al desactivarla se conservan tus notas y se omiten en las consultas siguientes.',!opcionesIA.pausada);
  const ahorro=seleccion('Ahorro de tokens','Reduce el contexto y la extensión de respuestas breves. Puedes pedir más detalle.',opcionesIA.ahorro);
  const tema=boton('Cambiar tema claro u oscuro',()=>$('theme').onclick(),'Sun');
  const borrar=boton('Vaciar todas las notas',()=>{
    favoritos.vaciar();input.value=nota.value='';for(const k of Object.keys(notas))delete notas[k];
    toast('Pulsa Guardar para confirmar el borrado.');
  },'Trash2');
  panel.append(el('small',cuenta?'Estas preferencias se sincronizan con tu cuenta. Evita incluir datos privados.':'Tus preferencias se guardan en este navegador. Evita incluir datos privados.'),
    voz.caja,favoritos.caja,label,grupo,nota,pausar.label,ahorro.label,
    boton('Guardar preferencias',()=>guardarPreferencias(input.value.trim(),{
      ...voz.leer(),...favoritos.leer(),porRol:notas,pausada:!pausar.input.checked,ahorro:ahorro.input.checked
    }),'Check','primary'),borrar,el('hr'),tema,instalarApp(),contacto());
}
$('myTone').onclick=()=>personalizar('',true);
$('prefs').onclick=$('memoryMode').onclick=()=>personalizar();
let vencido=false,ocultado='';
function avisoPase() {
  const ver=vencePronto(plan?.expiraEn);
  const aviso=$('renewal');
  aviso.hidden=pausa || (!ver&&!vencido) || ocultado===(ver?String(plan.expiraEn):'vencido');
  if(!aviso.hidden)$('renewText').textContent=ver?plazo(plan.expiraEn):'Tu pase venció';
}
$('hideRenew').onclick=()=>{ocultado=plan?String(plan.expiraEn):'vencido';avisoPase();};
$('renew').onclick=planes;
setInterval(()=>{
  if(document.hidden || !plan)return;
  if(plan.expiraEn<=Date.now())actualizar();
  else avisoPase();
},60000);
function pago() {
  if(plan && (!['semanal','mensual'].includes(plan.tipo) || (!cuenta && !plan.clave) || !(Number(plan.expiraEn)>Date.now()))) {
    if(plan.expiraEn<=Date.now())vencido=true;
    if(!cuenta)guardar(PLAN,null);
    plan=null;
  }
  return plan;
}
function restantes(vip) {
  if(!vip) return null;
  if(uso?.tipo!==vip.tipo) return null;
  return uso.fecha===fechaLocal(Date.now()) ? uso.restantes : niveles[vip.tipo].diarias;
}
function actualizar() {
  const vip=pago();
  if (!vip && model!==LITE) selectores();
  const hoy=restantes(vip);
  $('attach').title='Adjuntar archivo · hasta '+(vip?'3 MB':'500 KB');
  const dias=vip?Math.ceil((plan.expiraEn-Date.now())/86400000):0;
  const horas=vip?Math.ceil((plan.expiraEn-Date.now())/3600000):0;
  const plazoCorto=horas>24?dias+' d':horas>1?horas+' h':'≤1 h';
  const texto=pausa?'En pausa':vip?(plan.tipo==='mensual'?'VIP':'Pase')+' · '+plazoCorto:saldo===null?'Planes':saldo+(saldo===1?' crédito':' créditos');
  $('credits').textContent=texto;
  $('balance').setAttribute('aria-label',texto+'. Ver planes');
  $('planTitle').textContent=vip?plan.nombre:'Ver planes';
  $('planDetail').textContent=pausa?'En pausa · Contacta con soporte':vip?(hoy===null?'Vence el '+new Date(plan.expiraEn).toLocaleDateString('es-SV'):hoy+' de '+niveles[vip.tipo].diarias+' disponibles hoy'):'Desde $1.00 por semana';
  $('balance').title=pausa?'En pausa. Ver planes':hoy===null?'Ver planes':hoy+' consultas disponibles hoy';
  $('invite').hidden=!!finPiloto||!!vip||invitaciones>=3;
  avisoPase();
}
async function post(path,body) {
  const r=await fetch('/api/'+path,{method:'POST',referrerPolicy:'same-origin',redirect:'error',headers:cabeceras(),body:JSON.stringify(body),signal:AbortSignal.timeout(16000)});
  const data=await r.json().catch(()=>null);
  if(!r.ok||!data) {
    if(data?.codigo==='cuenta_sesion' && cuenta) {
      falloCuenta=true;
      // Quitar los datos de la pestaña si se revocó la sesión en otro dispositivo.
      // Con cambios sin subir, conservar la opción de descargar una copia.
      if(!pendiente)location.reload();
    }
    const mensaje = typeof data?.error === 'string' ? data.error :
      'Servicio no disponible. Revisa la sesión de pruebas.';
    throw Object.assign(new Error(mensaje), { codigo: data?.codigo || 'servicio' });
  }
  return data;
}

const ref=new URLSearchParams(location.search).get('ref');
if (ref) {
  if (/^(?:\d{4}|[0-9a-f]{24})$/.test(ref)&&ref!==deviceId&&!leer('lumina_ref_registrado_v2')) guardar(REF,ref);
  const url=new URL(location.href);url.searchParams.delete('ref');history.replaceState(null,'',url);
}
function sincronizar() {
  if(sesion) return sesion;
  sesion=(async()=>{
    try {
      const body={action:'sincronizar',miId:deviceId,instalacion,clave:iniciando?json(PLAN,null)?.clave:pago()?.clave,inicio:iniciando};
      if (leer(LEGACY)!=='') body.saldoAnterior=Number(leer(LEGACY));
      // La segunda pestaña debe esperar a que la primera reciba la cookie de invitado.
      const consultar=()=>post('referidos',body);
      const datos=await (iniciando && navigator.locks?.request
        ? navigator.locks.request('lumina-inicio44',consultar) : consultar());
      if(!Number.isInteger(datos.saldo)||!datos.enlace) throw new Error();
      const primera=iniciando;iniciando=false;falloCuenta=false;deviceId=datos.deviceId;
      if(datos.paseVencido)vencido=true;
      if(datos.cuenta) {
        if(!cuenta) {
          detenerLectura();modoRespuesta(false);organizar(false);modoWeb(false);
          memoria='';nube=null;actual=null;messages.replaceChildren();$('history').replaceChildren();
          $('welcome').hidden=false;messages.hidden=true;prompt.value='';adjuntar(null);$('search').value='';
          if(modal.open)modal.close();
        }
        cuenta=datos.cuenta;
        plan=datos.plan||null;
        await actualizarNube();
        if(primera) {model=elegir(modelos,modeloActual(leer('lumina_selected_model')),LITE);selectores();}
      } else {
        if(primera) {
          memoria=leer('lumina_memoria_v4');opcionesIA=opcionesValidas(json(OPCIONES,{}));plan=json(PLAN,null);
          model=elegir(modelos,modeloActual(leer('lumina_selected_model')),LITE);
          selectores();historial();
        }
        guardar(DEVICE,deviceId);
        if(datos.paseInvalido && plan?.clave===body.clave) {
          plan=null;guardar(PLAN,null);if(!datos.paseVencido)toast('Revisa tu pase. Ya puedes usar Lumina Lite.');
        }
        guardar(LEGACY,null);
      }
      if(plan)vencido=false;
      referencia=datos.referencia||'';pausa=!!(datos.pausado||datos.pasePausado);
      uso=datos.uso;
      saldo=datos.saldo;enlace=datos.enlace;invitaciones=datos.total;
      actualizar();$('notice').hidden=!pausa;
      if(pausa)$('noticeText').textContent=datos.pausado?'Consultas en pausa. Contacta con soporte.':'Pase en pausa. Contacta con soporte.';
      if(!visita){visita=true;post('visitas',{accion:'visita'}).catch(()=>{});}
      refrescarCuotaImagen();
      return true;
    }catch(err){
      if(err.codigo==='cuenta_sesion') {
        falloCuenta=true;indicar('Revisar sesión','error');
      }
      $('noticeText').textContent=err.codigo ? err.message :
        'No se pudo actualizar tu saldo. Comprueba la conexión.';
      $('notice').hidden=false;
      return false;
    }finally{sesion=null;}
  })();
  return sesion;
}
$('installBtn').hidden=esAppInstalada();
$('installBtn').onclick=()=>{menu(false);activarInstalacion();};
setInterval(()=>{
  if(!document.hidden && visita && !iniciando) post('visitas',{heartbeat:true,accion:'activo'}).catch(()=>{});
},180000);
$('retrySync').onclick=sincronizar;
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden && !peticion && !guardando && !modal.open){if(!cuenta&&!iniciando)plan=json(PLAN,null);actualizar();sincronizar();historial();}
});
window.addEventListener('online',sincronizar);

let cuotaImagen=null;
function actualizarCuotaImagenUI() {
  const vip=pago();
  const res=describirCuotaImagen(cuotaImagen,vip);
  const pill=$('imageQuotaHome');
  if(pill){
    pill.textContent=res.restantes===null?res.corto:res.restantes+'/'+res.limite+(cuotaImagen?.periodo==='hoy'?' hoy':' prueba');
    pill.classList.toggle('agotado',res.restantes!==null&&res.restantes<=0);
    pill.hidden=false;
  }
  $('genImage').title='Crear imagen IA (FLUX) · '+(res.restantes===null?res.corto:res.restantes+' de '+res.limite+(cuotaImagen?.periodo==='hoy'?' hoy':' disponibles'));
}
async function refrescarCuotaImagen() {
  if(!enlace||pausa)return null;
  try {
    const info=await post('imagen',{accion:'estado',deviceId,clave:pago()?.clave,conPase:!!pago()});
    if(info?.ok){cuotaImagen=info;actualizarCuotaImagenUI();}
    return info;
  } catch {
    actualizarCuotaImagenUI();
    return null;
  }
}

function pintarUso(tarjeta) {
  const vip=pago(), hoy=restantes(vip);
  const imgInfo=describirCuotaImagen(cuotaImagen,vip);
  tarjeta.replaceChildren();
  const cabecera=el('div','','usage-top');
  const nombre=vip?vip.nombre:'Lumina Lite · Gratis';
  const dias=vip?Math.max(1,Math.ceil((plan.expiraEn-Date.now())/86400000)):0;
  const estadoPlan=pausa?'En pausa':vip?'Activo · '+dias+(dias===1?' día restante':' días restantes'):'Cuenta gratuita';
  cabecera.append(el('b',nombre),el('strong',estadoPlan));
  tarjeta.append(cabecera);

  if(!pausa) {
    const medidores=el('div','','usage-meters');
    // Medidor 1: Consultas IA
    const mChat=el('div','','meter-box');
    const hChat=el('div','','meter-head');
    const lChat=el('span');lChat.append(icono('Zap'),'Consultas IA');
    const maxChat=vip?niveles[vip.tipo].diarias:5;
    const valChat=vip?(hoy===null?maxChat:hoy):(saldo===null?0:Math.min(maxChat,saldo));
    const txtChat=vip?(hoy===null?maxChat+' / día':hoy+' / '+maxChat+' hoy'):(saldo===null?'…':saldo+(saldo===1?' crédito':' créditos'));
    hChat.append(lChat,el('strong',txtChat));
    const bChat=el('progress');bChat.max=maxChat;bChat.value=valChat;
    bChat.setAttribute('aria-label','Consultas IA disponibles');
    mChat.append(hChat,bChat);

    // Medidor 2: Imágenes FLUX
    const mImg=el('div','','meter-box img-meter');
    const hImg=el('div','','meter-head');
    const lImg=el('span');lImg.append(icono('WandSparkles'),'Imágenes FLUX');
    const txtImg=imgInfo.restantes===null?imgInfo.corto:imgInfo.restantes+' / '+imgInfo.limite+(cuotaImagen?.periodo==='hoy'?' hoy':' prueba');
    hImg.append(lImg,el('strong',txtImg));
    const bImg=el('progress');bImg.max=imgInfo.limite;bImg.value=imgInfo.restantes===null?imgInfo.limite:imgInfo.restantes;
    bImg.setAttribute('aria-label','Imágenes IA disponibles');
    mImg.append(hImg,bImg);

    medidores.append(mChat,mImg);
    tarjeta.append(medidores);
  }

  tarjeta.append(el('small',pausa?'Contacta con soporte y comparte tu referencia para revisar la pausa.':vip?'Tu cupo diario de consultas e imágenes se renueva a medianoche en El Salvador. Vence el '+new Date(plan.expiraEn).toLocaleString('es-SV',{timeZone:'America/El_Salvador',dateStyle:'medium',timeStyle:'short'})+'.':
    '5 créditos iniciales · 1 imagen IA de prueba · 7 especialidades · Archivos de hasta 500 KB'));
  const id=el('div','','device');
  id.append(el('span','ID de dispositivo'),el('b',deviceId));
  tarjeta.append(id);
  if(referencia) {
    const codigo=el('div','','device support-ref');
    codigo.append(el('span','Ref. de soporte'),boton(referencia,()=>copiar(referencia),'Copy'));
    tarjeta.append(codigo);
  }
}

function planes() {
  menu(false);abrir('Pases de Lumina Pro',true);
  const tarjeta=el('div','','usage');
  pintarUso(tarjeta);
  panel.append(tarjeta);
  const actualizarTarjeta=async()=>{
    if(sesion) await sesion;
    await refrescarCuotaImagen();
    if(tarjeta.isConnected) pintarUso(tarjeta);
  };
  actualizarTarjeta();

  const catalogo=[
    {
      tipo:'semanal',dias:7,monto:'1.00',vip:false,
      badge:'Flexible',iconoBadge:'Zap',
      subtitulo:'Ideal para tareas, proyectos cortos y pruebas intensivas.',
      ahorro:'',
      beneficios:[
        '30 consultas IA al día (Lite, Flash y Pro)',
        '5 imágenes IA FLUX al día (hasta 35 en 7 días)',
        'Archivos PDF, Word y Excel hasta 3 MB',
        'Prioridad de respuesta y búsqueda web'
      ],
      cta:'Pedir Pase Semanal'
    },
    {
      tipo:'mensual',dias:30,monto:'2.50',vip:true,
      badge:'Más popular',iconoBadge:'Crown',
      subtitulo:'Máxima capacidad diaria para estudio, trabajo y diseño.',
      ahorro:'Ahorra 38%',
      beneficios:[
        '60 consultas IA al día (doble capacidad)',
        '10 imágenes IA FLUX al día (hasta 300 al mes)',
        'Respuestas más largas y mayor contexto',
        'Archivos hasta 3 MB + prioridad máxima'
      ],
      cta:'Pedir Pase Mensual VIP'
    }
  ];

  const grid=el('div','','plan-grid');
  for(const item of catalogo) {
    const {nombre}=niveles[item.tipo];
    const card=el('section','',item.vip?'plan-card vip':'plan-card');
    const head=el('div','','plan-card-head');
    const titleBox=el('div','','plan-card-title');
    titleBox.append(el('h3',nombre),el('span',item.subtitulo));
    const badge=el('span',item.badge,'plan-badge');
    badge.prepend(icono(item.iconoBadge));
    head.append(titleBox,badge);

    const precio=el('div','','plan-price-row');
    precio.append(el('strong','$'+item.monto),el('small','USD / '+item.dias+' días'));
    if(item.ahorro) precio.append(el('span',item.ahorro,'plan-save'));

    const listaBenef=el('ul','','plan-features');
    for(const texto of item.beneficios) {
      const li=el('li');
      li.append(icono('Check'),el('span',texto));
      listaBenef.append(li);
    }

    const cta=boton(item.cta,()=>{
      const msg='Hola Lumina Pro, quiero el pase '+nombre+' de '+item.dias+' días ($'+item.monto+' USD) para el dispositivo '+deviceId+'.';
      window.open('https://wa.me/'+phone+'?text='+encodeURIComponent(msg),'_blank','noopener,noreferrer');
    },'ArrowUpRight',item.vip?'plan-cta primary':'plan-cta');

    card.append(head,precio,listaBenef,cta);
    grid.append(card);
  }
  panel.append(grid);

  const pagos=el('section','','pay-methods');
  pagos.setAttribute('aria-label','Métodos de pago disponibles');
  const pagosHead=el('div','','pay-methods-head');
  const pagosTitulo=el('strong','Métodos de pago disponibles');
  pagosTitulo.prepend(icono('ShieldCheck'));
  pagosHead.append(pagosTitulo,el('span','Activación rápida por WhatsApp'));
  const pagosLista=el('div','','pay-methods-list');
  for(const [nombre,detalle] of [
    ['Banco Agrícola','El Salvador'],
    ['PayPal','Pagos internacionales'],
    ['Binance','Pagos internacionales']
  ]) {
    const chip=el('div','','pay-chip');
    chip.append(el('b',nombre),el('small',detalle));
    pagosLista.append(chip);
  }
  const pagosPie=el('div','','pay-methods-foot');
  const btnOtro=boton('Consultar por WhatsApp',()=>{
    const msg='Hola Lumina Pro, no cuento con esos métodos de pago y quiero consultar otra opción para comprar una clave de acceso.';
    window.open('https://wa.me/'+phone+'?text='+encodeURIComponent(msg),'_blank','noopener,noreferrer');
  },'MessageCircle','pay-wa-btn');
  pagosPie.append(el('span','¿No tienes ninguno de estos métodos? Consúltanos por WhatsApp.'),btnOtro);
  pagos.append(pagosHead,pagosLista,pagosPie);
  panel.append(pagos);

  const cajaActivar=el('div','','activate-box');
  const campo=el('input');
  campo.type='password';campo.autocomplete='off';campo.maxLength=90;campo.spellcheck=false;
  campo.autocapitalize='off';campo.placeholder='Escribe o pega tu clave (ej. LP7-… o LP30-…)';
  const ver=boton('Mostrar',()=>{
    const visible=campo.type==='text';
    campo.type=visible?'password':'text';
    ver.textContent=visible?'Mostrar':'Ocultar';
    ver.setAttribute('aria-pressed',String(!visible));
  });
  ver.setAttribute('aria-pressed','false');
  const entrada=el('div','','clave');entrada.append(campo,ver);
  const msg=el('p','','error');msg.setAttribute('role','alert');
  const label=el('label','¿Ya tienes una clave de acceso?');campo.id='clave-pase';label.htmlFor=campo.id;
  const btn=boton('Activar pase',async()=>{
    if(!campo.value.trim()) {campo.focus();return;}
    btn.disabled=true;campo.readOnly=true;msg.textContent='';btn.textContent='Verificando…';
    try {
      if (sesion) await sesion;
      if (!campo.isConnected) return;
      const data=await post('activar',{deviceId,clave:campo.value.trim()});
      if(!data.ok||(!cuenta&&!data.clave)) throw new Error('No se pudo activar el pase.');
      vencido=false;ocultado='';plan={...data,activadoEn:Date.now()};
      const ok=!!cuenta||guardar(PLAN,JSON.stringify(plan));
      uso=null;cuotaImagen=null;actualizar();actualizarCuotaImagenUI();campo.value='';if (campo.isConnected) modal.close();
      sincronizar();
      toast(ok?'Pase activo hasta el '+new Date(plan.expiraEn).toLocaleDateString('es-SV'):'Pase activo. Conserva tu clave para volver a ingresar.');
    }catch(err){
      msg.textContent=err.codigo ? err.message : 'No se confirmó la activación. Comprueba la conexión y vuelve a intentarlo con la misma clave.';
    }finally{
      btn.replaceChildren(icono('Check'),'Activar pase');btn.disabled=false;campo.readOnly=false;
    }
  },'Check','primary');
  campo.onkeydown=e=>{if(e.key==='Enter')btn.click();};
  const filaActivar=el('div','','activate-row');
  filaActivar.append(entrada,btn);
  cajaActivar.append(label,filaActivar,msg);
  panel.append(cajaActivar);
}
$('balance').onclick=$('plans').onclick=planes;
$('invite').onclick=async()=>{
  menu(false);
  const guard=el('p','Actualizando tu enlace…');
  abrir('Invita a tus amigos').append(guard);
  const ok=await sincronizar();
  if(!guard.isConnected) return;
  if(!ok){guard.textContent='No se pudo crear el enlace. Vuelve a intentarlo.';return;}
  const link=location.origin+location.pathname+'?ref='+enlace;
  const campo=el('input');campo.readOnly=true;campo.value=link;campo.setAttribute('aria-label','Enlace personal');
  guard.textContent='Recibe dos créditos por cada amigo que haga su primera consulta desde tu enlace y otra red. Hasta tres amigos.';
  panel.append(el('p',invitaciones+' de 3 amigos · '+(2*invitaciones)+' créditos ganados','status'),campo,
    boton('Copiar enlace',()=>copiar(link),'Copy'),
    boton('Compartir por WhatsApp',()=>window.open('https://wa.me/?text='+encodeURIComponent('Prueba Lumina Pro '+link),'_blank','noopener,noreferrer'),'Share2','primary'));
};

function lista() {
  if(iniciando)return [];
  if(cuenta)return nube?.chats||[];
  const datos=json(H,[]);
  return Array.isArray(datos)?datos.filter(c=>c?.id&&Array.isArray(c.mensajes)):[];
}
function guardarChat() {
  let chats=[actual,...lista().filter(c=>c.id!==actual.id)].slice(0,50);
  if(cuenta) {
    nube.chats=chats;
    subir({tipo:'chat',id:actual.id,chat:actual,revision:actual.revision||null,operacion:crypto.randomUUID()});
  } else if (!guardar(H,JSON.stringify(chats))) toast('Sin espacio para guardar este chat. Puedes borrar chats antiguos.');
  historial();
}
function accesoPlan(chats){
  const acceso=$('resumePlan');
  const siguiente=ultimoPendiente(chats);
  acceso.hidden=!siguiente;
  $('demoPlan').hidden=!!siguiente;
  acceso.onclick=null;
  if(!siguiente)return;
  const {chat,indice,listas,total}=siguiente;
  acceso.textContent='Retomar · '+listas+'/'+total;
  acceso.setAttribute('aria-label','Retomar plan con '+listas+' de '+total+' tareas completadas');
  acceso.onclick=()=>{
    if(leyendo||prompt.value.trim()||archivo||temaWeb)return toast('Termina o quita el borrador antes de abrir el plan.');
    if(peticion)return;
    mostrarChat(chat);
    const bloque=messages.children[indice]?.querySelector('.plan-result');
    if(bloque)bloque.scrollIntoView({block:'start'});
  };
}
function historial() {
  const q=$('search').value.trim().toLocaleLowerCase();
  const chats=lista();
  if(!actual)accesoPlan(chats);
  const filtrados=chats.filter(c=>!q||[c.titulo,...c.mensajes.map(m=>m.texto)].join(' ').toLocaleLowerCase().includes(q));
  const destino=$('history');destino.replaceChildren();
  if(!filtrados.length) destino.append(el('p',q?'No hay coincidencias.':cuenta?'Aquí aparecerán los chats de tu cuenta.':'Tus conversaciones aparecerán aquí, en este navegador.','empty'));
  for(const chat of filtrados) {
    const fila=el('div','','history-item'+(chat.id===actual?.id?' active':''));
    const b=boton('',()=>mostrarChat(chat),chat.mensajes.some(m=>m.plan)?'ListChecks':'MessageSquareText');
    b.append(el('span',chat.titulo));b.title=chat.titulo;
    const borrar=boton('',()=>{
      if(peticion)return toast('Espera a que termine la respuesta.');
      menu(false);abrir('¿Eliminar este chat?');
      panel.append(el('p',chat.titulo),boton(cuenta?'Eliminar en todos mis dispositivos':'Eliminar del historial',async()=>{
        if(cuenta) {
          if(pendiente || sesion) return toast('Sincroniza primero desde Mi cuenta.');
          if(!await subir({tipo:'borrar',id:chat.id,revision:chat.revision}))return;
        } else if(!guardar(H,JSON.stringify(lista().filter(c=>c.id!==chat.id))))return toast('No se pudo eliminar.');
        limpiarAvance(chat.id);
        modal.close();
        if(actual?.id===chat.id)mostrarChat(null);
        historial();
      },'Trash2','destructive'),boton('Cancelar',()=>modal.close()));
    },'Trash2','icon');
    borrar.setAttribute('aria-label','Eliminar '+chat.titulo);
    fila.append(b,borrar);destino.append(fila);
  }
}
function usuario(texto,nombre) {
  const bubble=el('article','','user');
  if(nombre)bubble.append(el('small','Adjunto · '+nombre));
  bubble.append(texto);messages.append(bubble);
}
function asistente(modelo) {
  const item=el('article'), by=el('div','','byline'), marca=el('img'), detalle=el('small',modelo);
  marca.src='/assets/lumina.svg';marca.width=24;marca.alt='';
  by.append(marca,'Lumina',detalle);
  const content=el('div','','answer');
  item.append(by,content);messages.append(item);
  return {item,content,detalle};
}
function mostrarRespuesta(content,chat,indice){
  const m=chat.mensajes[indice];
  if(m.imagen)return mostrarTarjetaImagen(content,m.imagen,(p,e)=>generarImagenIA(p,e));
  const opciones=m.respuestas && separarRespuestas(m.texto);
  if(opciones)return mostrarRespuestas(content,opciones);
  const plan=m.plan && planLocal(m.texto,chat.id,indice);
  const previa=chat.mensajes[indice-1]?.role==='user'?chat.mensajes[indice-1].texto:'';
  const formatoArchivo=!plan?detectarFormatoArchivo(previa,m.texto||''):null;
  const esUltima=indice===chat.mensajes.length-1;
  respuesta(content,m.texto||'',plan,p=>guardarAvance(chat.id,indice,p),{
    formatoArchivo,
    onSeguir:esUltima?(textoSeguir=>{
      if(peticion||leyendo)return;
      prompt.value=textoSeguir;
      ajustar();
      enviar();
    }):null
  });
}
function mostrarChat(chat) {
  if (peticion) return toast('Espera a que termine la respuesta.');
  detenerLectura();modoRespuesta(false);organizar(false);modoWeb(false);menu(false);actual=chat;messages.replaceChildren();adjuntar(null);prompt.value='';ajustar();
  messages.hidden=!chat;$('welcome').hidden=!!chat;
  if (chat) {
    rol=elegir(roles,chat.rol,rol);model=elegir(modelos,modeloActual(chat.model),model);selectores();
    for (const [indice,m] of chat.mensajes.entries()) {
      if(m.role==='user')usuario(m.texto,m.adjuntoNombre);
      else mostrarRespuesta(asistente(m.modelo).content,chat,indice);
    }
    if(chat.mensajes.some(m=>m.adjuntoNombre)) toast('Para consultar el archivo original, vuelve a adjuntarlo.');
  } else {
    rotarSaludo();
  }
  historial();
  scroll.scrollTop=chat?scroll.scrollHeight:0;
}
$('search').oninput=historial;
$('new').onclick=$('newMobile').onclick=()=>{mostrarChat(null);prompt.focus();};
scroll.onscroll=()=>{$('bottom').hidden=messages.hidden||scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<110;};
$('bottom').onclick=()=>{scroll.scrollTop=scroll.scrollHeight;};

let temaWeb='';
function modoWeb(tema){
  temaWeb=tema||'';
  $('web').setAttribute('aria-pressed',String(!!tema));
  $('topic').hidden=!tema;
  $('editTopic').textContent=tema?'Web · '+tema:'';
  prompt.placeholder=tema?'¿Qué quieres saber? (opcional)':'Escribe a Lumina…';
  ajustar();
}
function buscarWeb(){
  if(organizando)return toast('Quita el modo de plan para buscar en internet.');
  if(leyendo||archivo)return toast('Quita el adjunto para buscar en internet.');
  abrir('Buscar en internet');
  const label=el('label','Tema de búsqueda'),tema=el('input');
  tema.placeholder='Ej. Energía solar en El Salvador';tema.maxLength=100;
  tema.value=temaWeb||'';
  label.append(tema);
  const activar=()=>{
    if(tema.value.trim().length<2){tema.focus();return toast('Escribe el tema de tu búsqueda.');}
    modoWeb(tema.value.trim());modal.close();prompt.focus();
  };
  tema.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();activar();}};
  panel.append(label,el('p','Solo se compartirá este tema con Wikipedia y GDELT para buscar artículos y titulares recientes. Evita datos privados.'),
    el('small','Se aplica al próximo envío. La respuesta con fuentes usa una consulta de tu plan.'),
    boton('Usar en este mensaje',activar,'Globe','primary'));
  tema.focus();
}
$('web').onclick=$('editTopic').onclick=buscarWeb;
$('clearTopic').onclick=()=>modoWeb(false);

function ajustar() {
  prompt.style.height='auto';prompt.style.height=prompt.scrollHeight+'px';
  const incompleto=respondiendo?(!prompt.value.trim()||(!recibido.value.trim()&&!archivo)):
    (!prompt.value.trim()&&!archivo&&!temaWeb);
  $('send').disabled=!peticion&&(leyendo||incompleto);
  $('attach').disabled=$('addScreen').disabled=peticion!==null||leyendo;
  $('viewScreen').hidden=!respondiendo||!archivo||leyendo||!!peticion;
  if(respondiendo)$('addScreen').replaceChildren(icono('Image'),leyendo?'Preparando imagen…':archivo?'Cambiar captura':'Adjuntar captura');
}
function adjuntar(f) {
  archivo=f;$('attachment').hidden=!f;
  $('attachment').querySelector('span').textContent=f?f.nombre+' · Solo en este envío':'';
  ajustar();
}
$('dictate').onclick=()=>{detenerLectura();dictar(prompt,ajustar);};
$('attach').onclick=()=>temaWeb?toast('Quita la búsqueda para adjuntar un archivo.'):$('file').click();
$('removeFile').onclick=()=>adjuntar(null);
$('file').onchange=async e=>{
  let file=e.target.files[0];e.target.value='';
  if(!file || peticion || temaWeb || leyendo) return;
  if(respondiendo && !esImagen(file.name))return toast('Elige una imagen PNG, JPG, GIF o WebP.');
  if(file.name.length>220)return toast('Acorta el nombre del archivo antes de subirlo.');
  const nivel=niveles[pago()?.tipo || 'gratis'];
  if(!file.size||(!respondiendo && file.size>nivel.archivo))return toast('Elige un archivo con contenido de hasta '+(pago()?'3 MB.':'500 KB.'));
  if(!/\.(pdf|docx|xlsx|png|jpe?g|gif|webp|md|txt|csv|js|py|html|css|json|sql|ts|xml)$/i.test(file.name)) return toast('Usa PDF, DOCX, XLSX, texto o una imagen.');
  const original=actual, turno=++carga;
  const reducir=respondiendo && file.size>nivel.archivo;
  leyendo=true;ajustar();
  try {
    if(reducir)file=await reducirCaptura(file,nivel.archivo);
    const data=await new Promise((resolve,reject)=>{
      const lector=new FileReader();
      lector.onload=()=>resolve(String(lector.result).split(',')[1]);
      lector.onerror=reject;lector.readAsDataURL(file);
    });
    if(original===actual && carga===turno){
      adjuntar({nombre:file.name,data});
      if(reducir)toast('Captura reducida en este dispositivo. Revisa que se lea bien.');
    }
  } catch{
    if(carga===turno)toast(reducir?'Recorta la captura y vuelve a adjuntarla.':'No se pudo leer el archivo.');
  }
  finally{leyendo=false;ajustar();}
};
prompt.oninput=ajustar;
prompt.onkeydown=e=>{
  if (e.key==='Enter'&&!e.isComposing&&!e.shiftKey&&!matchMedia('(pointer:coarse)').matches) {
    e.preventDefault();
    if(!peticion) enviar();
  }
};
function ocupado(v) {
  $('send').replaceChildren(icono(v?'Square':'ArrowUp'));
  $('send').setAttribute('aria-label',v?'Detener respuesta':'Enviar mensaje');
  prompt.readOnly=v && respondiendo;
  for(const b of $('intentions').children)b.disabled=v;
  for(const id of ['startReply','closeReply','received','demoReply','attach','removeFile','startPlan','removePlan','resumePlan','startImage','demoImage','genImage','startDoc','quickExcel','role','model','new','newMobile','dictate','web','editTopic','clearTopic'])$(id).disabled=v;
  messages.setAttribute('aria-busy',String(v));
  ajustar();
}
function reposo() {
  peticion=null;ocupado(false);
}

async function consultarEstadoImagen() {
  if ((sesion || !enlace) && !(await sincronizar())) return null;
  const info = await post('imagen', {
    accion: 'estado',
    deviceId,
    clave: pago()?.clave,
    conPase: !!pago(),
  });
  if (info?.ok) {
    cuotaImagen = info;
    actualizarCuotaImagenUI();
  }
  return info;
}

function abrirGeneradorImagen(textoInicial = '') {
  if (peticion || leyendo) return toast('Espera a que termine la consulta actual.');
  if (pausa) return toast('Revisa la pausa de tu perfil o pase.');
  abrirEstudioImagen({
    estadoInicial: textoInicial || prompt.value.trim(),
    cuotaInicial: cuotaImagen,
    planActivo: pago(),
    consultarEstado: consultarEstadoImagen,
    alGenerar: (texto, estilo) => generarImagenIA(texto, estilo),
    abrirPlanes: planes,
  });
}

async function generarImagenIA(promptTexto, estilo = 'libre') {
  const texto = String(promptTexto || '').trim();
  if (texto.length < 3 || peticion || leyendo) return;
  if (guardando) await guardando;
  if (peticion) return;
  if (pendiente || (cuenta && !nube) || falloCuenta) {
    return toast('Revisa la sincronización en Mi cuenta antes de generar una imagen.');
  }
  const controller = new AbortController();
  detenerLectura();
  peticion = controller;
  ocupado(true);

  if ((sesion || !enlace) && !(await sincronizar())) return reposo();
  if (controller.signal.aborted || pendiente || (cuenta && !nube)) return reposo();
  if (pausa && (!(await sincronizar()) || pausa)) {
    reposo();
    return toast('Revisa la pausa de tu perfil o pase.');
  }

  $('welcome').hidden = true;
  messages.hidden = false;
  const etiqueta = 'Imagen IA · ' + estilo + '\n' + texto;
  usuario(etiqueta);
  if (prompt.value.trim() === texto) {
    prompt.value = '';
    ajustar();
  }
  const { content, item } = asistente('Lumina Imagen · FLUX');
  pintarCargandoImagen(content, texto);
  scroll.scrollTop = scroll.scrollHeight;

  const timeout = setTimeout(() => controller.abort(), 46000);
  try {
    const r = await fetch('/api/imagen', {
      method: 'POST',
      referrerPolicy: 'same-origin',
      redirect: 'error',
      headers: cabeceras(),
      body: JSON.stringify({
        deviceId,
        clave: pago()?.clave,
        conPase: !!pago(),
        prompt: texto,
        estilo,
      }),
      signal: controller.signal,
    });
    const data = await r.json().catch(() => null);
    if (!r.ok || !data?.ok || !data.imageUrl) {
      if (Number.isFinite(Number(data?.imagenesRestantes)) && Number.isFinite(Number(data?.limite))) {
        cuotaImagen = {
          ok: true,
          imagenesRestantes: Number(data.imagenesRestantes),
          limite: Number(data.limite),
          periodo: data.periodo || (pago() ? 'hoy' : 'prueba'),
          plan: pago()?.tipo || 'gratis',
        };
        actualizarCuotaImagenUI();
      }
      throw Object.assign(
        new Error(data?.error || 'No se pudo generar la imagen. Intenta de nuevo.'),
        { codigo: data?.codigo || 'imagen_error' }
      );
    }

    const imagenId = crypto.randomUUID();
    registrarImagenEnSesion(imagenId, data.imageUrl);
    if (!actual) {
      actual = {
        id: crypto.randomUUID(),
        titulo: ('Imagen · ' + texto).replace(/\s+/g, ' ').slice(0, 55),
        creadoEn: Date.now(),
        mensajes: [],
      };
    }
    const metaImagen = { id: imagenId, prompt: texto, estilo: data.estilo || estilo };
    actual.mensajes.push(
      { role: 'user', texto: etiqueta },
      {
        role: 'model',
        texto: 'Imagen generada con FLUX.1 (' + metaImagen.estilo + '): ' + texto,
        modelo: 'Lumina Imagen · FLUX',
        imagen: metaImagen,
      }
    );
    Object.assign(actual, { rol, model, actualizadoEn: Date.now() });
    guardarChat();
    mostrarTarjetaImagen(content, { ...metaImagen, imageUrl: data.imageUrl }, (p, e) => generarImagenIA(p, e));
    const restantesImg = Number(data.imagenesRestantes);
    if (Number.isFinite(restantesImg)) {
      cuotaImagen = {
        ok: true,
        imagenesRestantes: restantesImg,
        limite: Number(data.limite) || (pago()?.tipo === 'mensual' ? 10 : pago()?.tipo === 'semanal' ? 5 : 1),
        periodo: data.periodo || (pago() ? 'hoy' : 'prueba'),
        plan: pago()?.tipo || 'gratis',
      };
      actualizarCuotaImagenUI();
      toast(
        data.periodo === 'hoy'
          ? 'Imagen creada · Quedan ' + restantesImg + ' de ' + data.limite + ' hoy'
          : restantesImg > 0
            ? 'Imagen creada · Queda ' + restantesImg + ' prueba gratis'
            : 'Imagen de prueba creada · Con pase generas hasta 10 al día'
      );
    }
    scroll.scrollTop = scroll.scrollHeight;
  } catch (err) {
    content.className = 'answer';
    content.replaceChildren();
    const motivo = controller.signal.aborted ? 'Generación detenida.' : err.message;
    item.append(
      el('p', motivo, 'error'),
      boton('Intentar de nuevo', () => abrirGeneradorImagen(texto), 'WandSparkles')
    );
    if (['pase_invalido', 'pase_vencido'].includes(err.codigo)) {
      vencido = err.codigo === 'pase_vencido';
      plan = null;
      if (!cuenta) guardar(PLAN, null);
      actualizar();
      planes();
    } else if (err.codigo === 'sin_imagenes') {
      planes();
    } else if (['perfil_pausado', 'pase_pausado', 'cuenta_sesion', 'sesion'].includes(err.codigo)) {
      sincronizar();
    }
    scroll.scrollTop = scroll.scrollHeight;
  } finally {
    clearTimeout(timeout);
    reposo();
  }
}

$('genImage').onclick = () => abrirGeneradorImagen();
$('startImage').onclick = () => abrirGeneradorImagen();
$('demoImage').onclick = () => {
  if (peticion || leyendo) return;
  mostrarEjemplosEstilos((ej) => abrirGeneradorImagen(ej));
};
function abrirCreadorDocumento(formatoInicial = 'pdf') {
  if (peticion || leyendo) return toast('Espera a que termine la consulta actual.');
  if (pausa) return toast('Revisa la pausa de tu perfil o pase.');
  abrirEstudioArchivos({
    valorInicial: prompt.value.trim(),
    formatoInicial,
    alCrear: (instruccion) => {
      organizar(false);
      modoWeb(false);
      prompt.value = instruccion;
      ajustar();
      enviar();
    },
  });
}
$('startDoc').onclick = () => abrirCreadorDocumento('pdf');
$('quickExcel').onclick = () => abrirCreadorDocumento('xlsx');

async function enviar() {
  const texto=prompt.value.trim();
  const esRespuesta=respondiendo;
  const mensaje=recibido.value.trim();
  if(esRespuesta && (!texto||(!mensaje&&!archivo)))return;
  const esPlan=organizando && !temaWeb && rol==='general';
  const pregunta=esRespuesta?'Mensaje recibido\n'+(mensaje||'Ver captura adjunta')+'\n\nMi intención\n'+texto:temaWeb?'Búsqueda web · '+temaWeb+(texto?'\n'+texto:''):texto||(archivo?(esPlan?'Organiza las notas del archivo adjunto.':'Resume el archivo adjunto.'):'');
  if (leyendo||!pregunta||peticion) return;
  if(guardando) await guardando;
  if(peticion)return;
  if(pendiente || (cuenta && !nube) || falloCuenta) return toast('Revisa la sincronización en Mi cuenta antes de enviar.');
  const controller=new AbortController();
  detenerLectura();peticion=controller;ocupado(true);
  if ((sesion || !enlace || (!pago()&&!saldo)) && !(await sincronizar())) return reposo();
  if(esRespuesta!==respondiendo || controller.signal.aborted||pendiente||(cuenta&&!nube))return reposo();
  if(pausa && (!await sincronizar() || pausa)) {reposo();return toast('Revisa la pausa de tu perfil o pase.');}
  if (!pago() && !saldo) {reposo();planes();return;}
  if (!pago() && model!==LITE) selectores();
  if(restantes(pago())===0) {reposo();planes();return;}
  const adjunto=esRespuesta && archivo?{...archivo,nombre:'captura.'+archivo.nombre.split('.').pop().toLowerCase()}:archivo;
  const nombre=adjunto?.nombre;
  const history=esRespuesta?[{role:'user',text:JSON.stringify({mensaje,intencion:texto})}]:
    contexto(temaWeb?[]:conAvance(actual),pregunta);
  const body={history,model,rol,temaWeb,...(esPlan&&{modo:'plan'}),...(esRespuesta&&{modo:'responder'}),
    ...(!temaWeb && !opcionesIA.pausada && {voz:vozValida(opcionesIA)}),
    memoria:temaWeb||esRespuesta?'':recordar(memoria,opcionesIA,rol),ahorro:opcionesIA.ahorro,archivo:adjunto,deviceId,clave:pago()?.clave,conPase:!!pago(),refId:cuenta?'':leer(REF)};
  if (new Blob([JSON.stringify(body)]).size>4400000) {
    reposo();toast('Reduce el documento o abre un nuevo chat para enviarlo.');return;
  }
  $('welcome').hidden=true;messages.hidden=false;
  if(esRespuesta)$('replyForm').hidden=true;
  usuario(pregunta,nombre);
  prompt.value='';ajustar();
  const {content,detalle,item}=asistente(modelos[model][0]);
  content.classList.add('streaming');content.textContent=esRespuesta?'Preparando tres respuestas…':temaWeb?'Consultando fuentes públicas…':esPlan?'Ordenando tus notas…':'Preparando respuesta…';
  scroll.scrollTop=scroll.scrollHeight;
  let parcial='';
  const demora=setTimeout(()=>{
    if(!parcial && !controller.signal.aborted) content.textContent='El modelo está tardando. Si hace falta, Lumina usará un respaldo sin cobrarte otra consulta.';
  },6000);
  const timeout=setTimeout(()=>controller.abort(),68000);
  try {
    const response=await fetch('/api/gemini',{method:'POST',headers:cabeceras(),body:JSON.stringify(body),signal:controller.signal});
    const data=await recibir(response,(texto,motor)=>{
      const seguir=scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<105;
      parcial=texto;if(!esRespuesta)content.textContent=texto;
      detalle.textContent=motor===model?modelos[model][0]:(modelos[motor]?.[0] || 'Lumina Lite')+' · respaldo';
      if(seguir)scroll.scrollTop=scroll.scrollHeight;
    });
    saldo=data.saldo;uso=data.uso;actualizar();
    if(body.temaWeb){modoWeb(false);detalle.textContent+=' · Web';}
    if(esRespuesta){modoRespuesta(false);detalle.textContent+=' · Respuestas';}
    if(esPlan){organizar(false);detalle.textContent+=' · Plan';}
    if(data.optimizada)detalle.textContent+=' · Ahorro';
    if(nombre) adjuntar(null);
    if (body.refId) {guardar(REF,null);guardar('lumina_ref_registrado_v2','1');}
    if (!actual) actual={id:crypto.randomUUID(),titulo:(esRespuesta?'Responder · '+texto:pregunta).replace(/\s+/g,' ').slice(0,55),creadoEn:Date.now(),mensajes:[]};
    actual.mensajes.push({role:'user',texto:pregunta,adjuntoNombre:nombre},{role:'model',texto:data.texto,modelo:detalle.textContent,...(esPlan&&{plan:true}),...(esRespuesta&&{respuestas:true})});
    Object.assign(actual,{rol,model,actualizadoEn:Date.now()});guardarChat();
    const seguir=scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<105;
    mostrarRespuesta(content,actual,actual.mensajes.length-1);
    const sugerencia=!esRespuesta&&sugerir(pregunta,memoria,opcionesIA,rol);
    if(sugerencia) {
      item.append(boton('Revisar y guardar en memoria',()=>personalizar(sugerencia),'Brain','save-note'));
    }
    if(data.truncada)item.append(boton('Continuar desde aquí',()=>{if(peticion||leyendo)return;prompt.value='Continúa exactamente desde donde te quedaste sin repetir lo anterior.';ajustar();enviar();},'ArrowUpRight','primary'));
    if(seguir)scroll.scrollTop=scroll.scrollHeight;
  } catch (err) {
    content.className='answer';
    const motivo=controller.signal.aborted?'Respuesta detenida.':err.message;
    if(esRespuesta){
      messages.replaceChildren();messages.hidden=true;
      $('replyForm').hidden=false;
      $('replyError').textContent=motivo;
      $('replyError').hidden=false;
      prompt.value=texto;
    }else{
      content.replaceChildren();
      if(parcial)content.append(el('p',parcial));
      item.append(el('p',motivo,'error'));
      if (!prompt.value) prompt.value=body.temaWeb?texto:pregunta;
      item.append(boton('Recuperar pregunta',()=>{
        if(body.temaWeb&&!archivo)modoWeb(body.temaWeb);
        prompt.value=temaWeb&&body.temaWeb?texto:pregunta;ajustar();prompt.focus();
      },'RotateCw'));
    }
    if (['pase_invalido','pase_vencido'].includes(err.codigo)) {
      vencido=err.codigo==='pase_vencido';plan=null;if(!cuenta)guardar(PLAN,null);actualizar();planes();
    } else if(['cupo_diario','perfil_pausado','pase_pausado'].includes(err.codigo)) {sincronizar();}
    else if(err.codigo==='sin_creditos'){saldo=0;actualizar();planes();}
    else if(err.codigo==='cuenta_sesion'||err.codigo==='sesion'||controller.signal.aborted||err instanceof TypeError)sincronizar();
    scroll.scrollTop=scroll.scrollHeight;
  } finally {
    clearTimeout(demora);clearTimeout(timeout);reposo();
  }
}
$('composer').onsubmit=e=>{e.preventDefault();if(peticion)peticion.abort();else enviar();};
selectores();actualizar();mostrarChat(null);sincronizar();
