import {tonosRespuesta} from './respuestas.js';
import {textoPlan} from './tareas.js';
import { escuchar, detenerLectura } from "./lectura.js";
import { crearTarjetaArchivo } from './archivos.js';
import { infoLenguaje, crearLogoLenguaje, renderizarCodigoColoreado, descargarArchivoCodigo } from './codigo.js';
window.addEventListener("pagehide",detenerLectura);
export const $ = id => document.getElementById(id);
export function el(tag,text,clase) {
  const nodo=document.createElement(tag);
  if (clase) nodo.className=clase;
  if (text) nodo.textContent=text;
  return nodo;
}
export function icono(nombre) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg'), use=document.createElementNS(ns,'use');
  use.setAttribute('href','/assets/icons.svg#'+nombre);
  svg.setAttribute('aria-hidden','true');
  svg.append(use);
  return svg;
}

export function boton(texto, fn, icon, clase) {
  const b=el('button',texto,clase);
  b.type='button';
  if (icon) b.prepend(icono(icon));
  b.onclick=fn;
  return b;
}

export const panel=$('panel'), modal=$('modal');
export function abrir(titulo, grande=false) {
  $('modalTitle').textContent=titulo;
  panel.replaceChildren();
  modal.classList.toggle('wide',grande);
  if(!modal.open) modal.showModal();
  modal.scrollTop=0;
  return panel;
}
$('close').onclick=()=>modal.close();
modal.onclose=()=>{ if (!modal.open) panel.replaceChildren(); };
modal.onclick=e=>{
  if (e.target!==modal) return;
  const r=modal.getBoundingClientRect();
  if (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) modal.close();
};

let aviso;
export function toast(texto) {
  clearTimeout(aviso);
  const t=$('toast');
  (modal.open ? modal : document.body).append(t);
  t.textContent=texto;t.hidden=false;
  aviso=setTimeout(()=>t.hidden=true,3500);
}
export async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); toast('Copiado'); }
  catch {
    const t=el('textarea');
    t.value=texto;
    (modal.open?panel:document.body).append(t);
    t.select();
    toast(document.execCommand('copy')?'Copiado':'No se pudo copiar. Selecciona el texto manualmente.');
    t.remove();
  }
}

function probar(codigo,lenguaje) {
  abrir('Vista de código',true);
  const frame=el('iframe');
  frame.title='Vista previa aislada';
  frame.setAttribute('sandbox','allow-scripts');
  frame.referrerPolicy='no-referrer';
  const editor=el('textarea');
  editor.id='editor';editor.value=codigo;editor.spellcheck=false;
  editor.setAttribute('aria-label','Código de la vista previa');
  const ejecutar=()=>{
    const js=['js','javascript'].includes(lenguaje);
    const contenido=js ? '<script>'+editor.value.replace(/<\/script/gi,'<\\/script')+'</script>' : editor.value;
    const politica="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; form-action 'none'; base-uri 'none'";
    frame.srcdoc='<meta http-equiv="Content-Security-Policy" content="'+politica+'"><style>body{font:16px system-ui}</style>'+contenido;
    editor.hidden=true;frame.hidden=false;
  };
  const fila=el('div','','row');
  fila.append(boton('Editar',()=>{frame.hidden=true;editor.hidden=false;editor.focus();},'PencilLine'),
    boton('Ejecutar',ejecutar,'Play','primary'),boton('Copiar',()=>copiar(editor.value),'Copy'));
  panel.append(fila,editor,frame,el('small','La vista aislada ejecuta código local sin cargar recursos externos.'));
  ejecutar();
}

function bloque(parent,codigo,lenguaje,soloVista) {
  const info=infoLenguaje(lenguaje,codigo);
  const box=el('div','','block'), bar=el('div','','actions'), pre=el('pre'), codeEl=el('code');
  const numLineas=renderizarCodigoColoreado(codeEl,codigo,info);
  const langBox=el('div','','code-lang');
  const dots=el('span','','code-dots');
  dots.setAttribute('aria-hidden','true');
  dots.append(el('i'),el('i'),el('i'));
  langBox.append(dots,crearLogoLenguaje(info),el('strong',info.nombre),el('span',numLineas+(numLineas===1?' línea':' líneas'),'code-lines-pill'));
  bar.append(langBox,el('span','','spacer'));
  if (['html','htm','js','javascript','svg'].includes(lenguaje)||/^\s*<(!doctype html|html)/i.test(codigo)) {
    bar.append(boton('Probar',()=>probar(codigo,lenguaje),'Play','code-run-btn'));
  }
  bar.append(
    boton('Copiar',()=>copiar(codigo),'Copy'),
    boton('.'+info.ext,()=>descargarArchivoCodigo(codigo,info),'Download')
  );
  pre.append(codeEl);
  if(!soloVista)box.append(bar);
  box.append(pre);
  parent.append(box);
}

// Los mensajes se construyen como nodos de texto. El HTML solo se ejecuta en la vista aislada solicitada.
function inline(destino,texto) {
  const rx=/`([^`\n]+)`|\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)|(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\(.+?\\\)|\$[^\n$]+\$)|\*([^*\n]+)\*/g;
  let pos=0;
  for (const m of texto.matchAll(rx)) {
    destino.append(texto.slice(pos,m.index));
    if(m[1]) destino.append(el('code',m[1]));
    else if(m[2]) destino.append(el('strong',m[2]));
    else if(m[3]) {
      const a=el('a',m[3]);
      a.href=m[4];a.target='_blank';a.rel='noopener noreferrer';
      destino.append(a);
    } else if(m[5] && window.katex) {
      const grande=m[5].startsWith('$$')||m[5].startsWith('\\[');
      const n=grande||m[5].startsWith('\\')?2:1;
      const span=el('span');
      try { window.katex.render(m[5].slice(n,-n),span,{displayMode:grande,throwOnError:false,trust:false}); }
      catch { span.textContent=m[5]; }
      destino.append(span);
    } else if (m[6]) destino.append(el('em',m[6]));
    else destino.append(m[0]);
    pos=m.index+m[0].length;
  }
  destino.append(texto.slice(pos));
}
function formato(destino,texto) {
  const lineas=texto.trim().split('\n');
  const item=/^\s*(?:[-*+]|\d+\.)\s+/;
  let lista, parrafo;
  for(let i=0;i<lineas.length;i++) {
    const linea=lineas[i];
    if (linea.includes('|') && /^\s*\|?\s*:?-{3,}.*\|/.test(lineas[i+1]||'')) {
      const tabla=el('table'), box=el('div','','table');
      let tipo='th';
      while (i<lineas.length && lineas[i].includes('|')) {
        const tr=el('tr');
        for(const celda of lineas[i].trim().replace(/^\||\|$/g,'').split(/(?<!\\)\|/)) {
          const c=el(tipo); inline(c,celda.trim().replace(/\\\|/g,'|')); tr.append(c);
        }
        tabla.append(tr);
        i+=tipo==='th'?2:1;tipo='td';
      }
      i--; box.append(tabla); destino.append(box); parrafo=lista=null;
    } else if (/^#{1,6} +/.test(linea)) {
      const h=el('h2');inline(h,linea.replace(/^#+ +/,''));destino.append(h);parrafo=lista=null;
    } else if(item.test(linea)) {
      const tag=/^\s*\d/.test(linea)?'ol':'ul';
      if(!lista||lista.localName!==tag) {lista=el(tag);destino.append(lista);}
      const li=el('li');inline(li,linea.replace(item,''));lista.append(li);parrafo=null;
    } else if(linea.trim()) {
      lista=null;
      if(!parrafo){parrafo=el('p');destino.append(parrafo);} else parrafo.append('\n');
      if (linea.trim()==='$$'||linea.trim()==='\\[') {
        const cierre=linea.trim()==='$$'?'$$':'\\]';
        const j=lineas.indexOf(cierre,i+1);
        if (j>i) {inline(parrafo,lineas.slice(i,j+1).join('\n'));i=j;continue;}
      }
      inline(parrafo,linea);
    } else parrafo=lista=null;
  }
}
function renderizar(destino,texto,soloVista=false) {
  destino.replaceChildren();
  destino.className='answer';
  let pos=0;
  for(const bloqueCodigo of texto.matchAll(/```([\w.+#-]*)[ \t]*\n?([\s\S]*?)(?:```|$)/g)) {
    formato(destino,texto.slice(pos,bloqueCodigo.index));
    bloque(destino,bloqueCodigo[2].replace(/\n$/,''),bloqueCodigo[1].toLowerCase(),soloVista);
    pos=bloqueCodigo.index+bloqueCodigo[0].length;
  }
  formato(destino,texto.slice(pos));
}

export function mostrarPlan(destino,plan,guardar){
  const caja=el('div','','plan-result');
  if(plan.entrada)formato(destino,plan.entrada);
  const cabeza=el('div','','task-head'),total=el('span');
  total.setAttribute('role','status');
  cabeza.append(icono('ListChecks'),el('strong','Tu plan'),total);
  const barra=el('progress');barra.max=plan.tareas.length;
  barra.setAttribute('aria-label','Avance del plan');
  function avance(){
    const n=plan.tareas.filter(t=>t.lista).length;
    total.textContent=n===barra.max?'Completado':n+' de '+barra.max;
    barra.value=n;
  }
  caja.append(cabeza,barra);
  for(const t of plan.tareas){
    const fila=el('label','','task'),marca=el('input'),texto=el('span');
    marca.type='checkbox';marca.checked=t.lista;
    // Evitar controles interactivos, enlaces o HTML dentro de las etiquetas.
    texto.textContent=t.texto.replace(/\*\*(.+?)\*\*/g,'$1');
    marca.onchange=()=>{
      t.lista=marca.checked;
      avance();
      if(guardar && !guardar(plan))toast('El avance solo se conservará en esta vista.');
    };
    fila.append(marca,texto);caja.append(fila);
  }
  avance();destino.append(caja);
  if(plan.mensaje){
    const mensaje=el('div','','ready-message'),cabecera=el('div','','task-head');
    cabecera.append(icono('MessageCircle'),el('strong','Mensaje'),boton('Copiar',()=>copiar(plan.mensaje),'Copy'));
    mensaje.append(cabecera,el('p',plan.mensaje));
    destino.append(mensaje);
  }
  if(guardar)destino.append(el('small','Avance en este navegador. Lumina lo usa al continuar el chat.','task-info'));
}

// Una copia por tono. Los cambios en este editor no se envían ni sobrescriben el chat.
export function mostrarRespuestas(destino,opciones){
  destino.className='answer reply-result';
  const grupo=el('div','','reply-choice'), texto=el('p'), editor=el('textarea');
  grupo.setAttribute('role','group');grupo.setAttribute('aria-label','Estilo de respuesta');
  texto.setAttribute('aria-live','polite');
  editor.rows=4;editor.maxLength=24000;
  const copias=[...opciones];
  let indice=0;
  const botones=tonosRespuesta.map((t,i)=>boton(t,()=>seleccionar(i)));
  const copiarTexto=boton('Copiar',()=>copiar(copias[indice]),'Copy','primary');
  const editar=boton('Editar',()=>{edicion(editor.hidden);if(!editor.hidden)editor.focus();},'PencilLine');
  const restaurar=boton('',()=>{copias[indice]=opciones[indice];seleccionar(indice);},'RotateCw','icon');
  restaurar.title='Restaurar original';restaurar.setAttribute('aria-label',restaurar.title);
  const pie=el('div','','reply-actions');
  function edicion(activa){
    editor.hidden=!activa;texto.hidden=activa;
    texto.textContent=copias[indice];
    editar.replaceChildren(icono(activa?'Check':'PencilLine'),activa?'Listo':'Editar');
    actualizar();
  }
  function actualizar(){
    copiarTexto.disabled=!copias[indice].trim();
    restaurar.hidden=copias[indice]===opciones[indice];
    editar.disabled=!editor.hidden&&copiarTexto.disabled;
  }
  function seleccionar(i){
    indice=i;
    botones.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)));
    editor.value=copias[i];
    editor.setAttribute('aria-label','Editar respuesta '+tonosRespuesta[i].toLowerCase());
    edicion(!copias[i].trim());
  }
  editor.oninput=()=>{copias[indice]=editor.value;actualizar();};
  grupo.append(...botones);
  pie.append(restaurar,editar,copiarTexto);
  destino.replaceChildren(grupo,texto,editor,pie);
  seleccionar(0);
}

export function respuesta(destino,original,plan,guardar,opciones={}) {
  const texto=()=>plan?textoPlan(plan):original;
  if(plan){
    destino.replaceChildren();destino.className='answer';
    mostrarPlan(destino,plan,guardar);
  }else renderizar(destino,original);
  const fila=el('div','','row answer-tools');
  const pintar=activo=>{
    leer.replaceChildren(icono(activo?'Square':'Play'),activo?'Detener':'Escuchar');
    leer.setAttribute('aria-pressed',String(activo));
  };
  const leer=boton('Escuchar',()=>escuchar(texto(),pintar,toast),'Play');
  const copia=boton('Copiar',()=>copiar(texto()),'Copy');
  copia.setAttribute('aria-label','Copiar respuesta');
  // Borrador privado de esta respuesta. No forma parte del historial ni del contexto.
  let borrador;
  const editar=boton('Editar',()=>editarCopia(texto(),borrador??texto(),valor=>{
    borrador=valor===texto()?undefined:valor;
    editar.classList.toggle('draft',borrador!==undefined);
    editar.replaceChildren(icono('PencilLine'),borrador===undefined?'Editar':'Mi copia');
  }),'PencilLine');
  const descargar=boton('Descargar',()=>{
    if(!borrador?.trim())return exportar(texto());
    abrir('¿Qué quieres descargar?');
    panel.append(boton('Mi copia editada',()=>exportar(borrador,()=>editar.click()),'PencilLine','primary'),
      boton('Respuesta original',()=>exportar(texto()),'FileText'));
  },'Download');
  fila.append(copia,leer,editar,descargar);

  if(!plan && opciones.formatoArchivo) {
    const tarjeta=crearTarjetaArchivo(texto(),opciones.formatoArchivo,()=>editar.click());
    destino.append(tarjeta);
  }
  destino.after(fila);
  if(!plan && typeof opciones.onSeguir==='function') {
    const sugerencias=el('div','','followups');
    const acciones=[
      ['Más corto','Resume tu respuesta anterior en puntos más cortos y directos.','Zap'],
      ['Dame un ejemplo','Dame un ejemplo práctico y real de lo que acabas de explicar.','Sparkles'],
      ...(!opciones.formatoArchivo?[['Pasar a PDF','Organiza la respuesta anterior como un documento PDF limpio con título (#) y secciones listas para descargar.','FileText']]:[])
    ];
    for(const [etiqueta,pedido,ic] of acciones) {
      sugerencias.append(boton(etiqueta,()=>opciones.onSeguir(pedido),ic,'followup-chip'));
    }
    fila.after(sugerencias);
  }
}

function editarCopia(original,borrador,guardar){
  detenerLectura();
  abrir('Editar una copia',true);
  const escritorio=el('div','','workspace'), modos=el('div','','segmentos');
  modos.setAttribute('role','group');
  modos.setAttribute('aria-label','Modo del editor');
  const entrada=el('textarea'), vista=el('div','','answer'), cuenta=el('small');
  entrada.value=borrador;
  entrada.setAttribute('aria-label','Copia editable de la respuesta');
  entrada.maxLength=Math.max(50000,original.length+10000);
  vista.tabIndex=0;
  vista.setAttribute('aria-label','Vista previa de la copia');
  const escribir=boton('Editar',()=>cambiar(false),'PencilLine');
  const ver=boton('Vista previa',()=>cambiar(true),'BookOpen');
  modos.append(escribir,ver);
  const barra=el('div','','editor-bar');
  barra.append(modos,cuenta);
  const volver=()=>editarCopia(original,entrada.value,guardar);
  const copiarCopia=boton('Copiar',()=>copiar(entrada.value),'Copy');
  const descargar=boton('Descargar',()=>exportar(entrada.value,volver),'Download','primary');
  const restaurar=boton('Restaurar original',()=>{
    abrir('¿Restaurar el original?');
    panel.append(el('p','Se perderán los cambios de tu copia.'),boton('Restaurar',()=>{
      entrada.value=original;guardar(original);volver();
    },'RotateCw','destructive'),boton('Cancelar',volver));
  },'RotateCw','restore');
  function cambiar(lectura){
    escribir.setAttribute('aria-pressed',String(!lectura));
    ver.setAttribute('aria-pressed',String(lectura));
    entrada.hidden=lectura;vista.hidden=!lectura;
    if(lectura){renderizar(vista,entrada.value,true);vista.scrollTop=0;}
  }
  function actualizar(){
    const texto=entrada.value.trim();
    const n=texto.match(/[\p{L}\p{N}]+(?:[.,'-][\p{L}\p{N}]+)*/gu)?.length||0;
    cuenta.textContent=n+(n===1?' palabra':' palabras');
    ver.disabled=copiarCopia.disabled=descargar.disabled=!texto;
    restaurar.disabled=entrada.value===original;
  }
  entrada.oninput=()=>{guardar(entrada.value);actualizar();};
  const pie=el('div','','editor-bar editor-actions');
  const acciones=el('div','','editor-buttons');
  acciones.append(copiarCopia,descargar);
  pie.append(restaurar,acciones);
  escritorio.append(barra,entrada,vista,pie);
  panel.append(escritorio,el('small','Copia temporal, sin costo. Descárgala antes de cambiar de chat o recargar. La respuesta original se conserva.'));
  cambiar(false);actualizar();
}

async function exportar(texto,volver){
  abrir(volver?'Descargar mi copia':'Descargar respuesta');
  if(volver)panel.append(boton('Volver a mi copia',volver,'PencilLine','back-copy'));
  const etiqueta=el('label','Nombre del archivo'),nombre=el('input');
  nombre.maxLength=70;
  nombre.value=texto.split('\n\n### Fuentes consultadas\n')[0].match(/^#{1,4} +(.+)/m)?.[1]?.replace(/[*_]/g,'').slice(0,65)||'Lumina Pro';
  etiqueta.append(nombre);
  panel.append(etiqueta,el('p','El archivo se crea en este dispositivo sin usar más créditos.'));
  const formatos=[
    ['pdf','PDF','Para leer, compartir o imprimir','FileText'],
    ['docx','Word','Texto y tablas editables','PencilLine'],
    ['xlsx','Excel','Tablas en celdas y texto por filas','FileSpreadsheet']
  ];
  try{
    const {descargar}=await import('./documentos.js');
    if(!etiqueta.isConnected)return;
    for(const [ext,titulo,descripcion,icon] of formatos){
      const opcion=boton('',()=>{
        try{descargar(texto,nombre.value,ext);modal.close();}
        catch{toast('No se pudo crear el archivo. Prueba con otro formato o una respuesta más corta.');}
      },null,'pick format '+ext);
      const arte=el('i','','art'),cuerpo=el('span');
      arte.append(icono(icon));
      cuerpo.append(el('b',titulo+' · .'+ext),el('small',descripcion));
      opcion.append(arte,cuerpo,icono('Download'));
      panel.append(opcion);
    }
  }catch{if(etiqueta.isConnected)toast('No se pudo cargar el exportador. Revisa tu conexión.');}
}
