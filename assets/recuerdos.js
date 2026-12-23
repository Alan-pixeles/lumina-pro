import {tonos,tratos,ejemploVoz} from './voz.js';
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

export function elegirVoz(opciones){
  const caja=el('section','','voice-prefs'),linea=el('div','','tone-fields');
  const campo=(titulo,opciones,valor)=>{
    const label=el('label',titulo),lista=el('select');
    for(const [id,nombre] of Object.entries(opciones))lista.add(new Option(nombre,id));
    if(valor)lista.value=valor;
    label.append(lista);linea.append(label);
    return lista;
  };
  const tono=campo('Tono',tonos,opciones.tono);
  const trato=campo('Cómo me habla',tratos,opciones.trato);
  const muestra=el('div','','tone-example'),texto=el('p');
  texto.setAttribute('aria-live','polite');
  muestra.append(el('small','Ejemplo · «Expongo en diez minutos»'),texto);
  const pintar=()=>texto.textContent=ejemploVoz(tono.value,trato.value);
  tono.onchange=trato.onchange=pintar;pintar();
  caja.append(linea,muestra);
  return {caja,leer:()=>({tono:tono.value,trato:trato.value})};
}
