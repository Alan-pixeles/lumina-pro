import {boton,el} from './ui.js';
import {estilos,maxRecuerdos,largoRecuerdo} from './memoria.js';

export function preferencias(opciones,sugerencia) {
  const caja=el('details','','favorites');
  const titulo=el('summary'),contenido=el('div'),lista=el('div','','mem-list');
  const etiqueta=el('label','Estilo de respuesta'),estilo=el('select');
  estilo.add(new Option('Según la pregunta',''));
  for(const [id,texto] of Object.entries(estilos))estilo.add(new Option(texto,id));
  estilo.value=opciones.estilo||'';etiqueta.append(estilo);
  const estado=()=>{
    titulo.textContent='Estilo y recuerdos · '+lista.children.length+' de '+maxRecuerdos;
    nuevo.hidden=lista.children.length>=maxRecuerdos;
  };
  const agregar=(texto,enfocar=false)=>{
    if(lista.children.length>=maxRecuerdos)return;
    const fila=el('div'),campo=el('input');
    campo.value=texto;campo.maxLength=largoRecuerdo;campo.placeholder='Ej. Uso dólares en mi negocio';
    campo.setAttribute('aria-label','Recuerdo para todos los chats');
    const quitar=boton('',()=>{fila.remove();estado();},'Trash2','icon');
    quitar.setAttribute('aria-label','Quitar este recuerdo');
    fila.append(campo,quitar);lista.append(fila);
    if(enfocar)campo.focus();
    estado();
  };
  const nuevo=boton('Añadir recuerdo',()=>agregar('',true),'Plus');
  for(const texto of opciones.recuerdos||[])agregar(texto);
  if(sugerencia) {
    caja.open=true;
    agregar(sugerencia);
  }
  estado();
  contenido.append(etiqueta,el('small','Estos recuerdos se usan en tus próximos chats. Revisa los cambios y pulsa Guardar preferencias.'),lista,nuevo);
  caja.append(titulo,contenido);
  return {caja,leer:()=>({estilo:estilo.value,recuerdos:[...lista.querySelectorAll('input')].map(n=>n.value)}),
    vaciar(){estilo.value='';lista.replaceChildren();estado();}};
}
