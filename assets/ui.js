import { escuchar, detenerLectura } from "./lectura.js";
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

function bloque(parent,codigo,lenguaje) {
  const box=el('div','','block'), bar=el('div','','actions'), pre=el('pre');
  bar.append(el('strong',lenguaje||'código'),el('span','','spacer'),boton('Copiar',()=>copiar(codigo),'Copy'));
  if (['html','htm','js','javascript','svg'].includes(lenguaje)||/^\s*<(!doctype html|html)/i.test(codigo)) {
    bar.append(boton('Probar',()=>probar(codigo,lenguaje),'Play'));
  }
  pre.append(el('code',codigo));
  box.append(bar,pre);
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
        for(const celda of lineas[i].trim().replace(/^\||\|$/g,'').split('|')) {
          const c=el(tipo); inline(c,celda.trim()); tr.append(c);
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
export function respuesta(destino,texto) {
  destino.replaceChildren();
  destino.className='answer';
  let pos=0;
  for(const bloqueCodigo of texto.matchAll(/```([\w.+#-]*)[ \t]*\n?([\s\S]*?)(?:```|$)/g)) {
    formato(destino,texto.slice(pos,bloqueCodigo.index));
    bloque(destino,bloqueCodigo[2].replace(/\n$/,''),bloqueCodigo[1].toLowerCase());
    pos=bloqueCodigo.index+bloqueCodigo[0].length;
  }
  formato(destino,texto.slice(pos));
  const fila=el('div','','row answer-tools');
  const pintar=activo=>{
    leer.replaceChildren(icono(activo?'Square':'Play'),activo?'Detener':'Escuchar');
    leer.setAttribute('aria-pressed',String(activo));
  };
  const leer=boton('Escuchar',()=>escuchar(texto,pintar,toast),'Play');
  const copia=boton('Copiar',()=>copiar(texto),'Copy');
  copia.setAttribute('aria-label','Copiar respuesta');
  fila.append(copia,leer,boton('Descargar',()=>exportar(texto),'Download'));
  destino.after(fila);
}

async function exportar(texto){
  abrir('Descargar respuesta');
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
