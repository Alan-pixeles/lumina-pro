// Ante un formato inesperado se muestra la respuesta completa como texto del chat.
export function separarPlan(texto){
  if(typeof texto!=='string' || texto.includes('```'))return null;
  const lineas=texto.replace(/\r\n?/g,'\n').trim().split('\n');
  const titulo=s=>s.trim().replace(/^#{1,4}\s+/, '').replace(/\*\*/g,'').replace(/:$/,'').trim();
  const inicio=lineas.findIndex(l=>/^tareas(?: pendientes)?$/i.test(titulo(l)));
  if(inicio<0)return null;
  const tareas=[];
  let mensaje='';
  for(let i=inicio+1;i<lineas.length;i++){
    const linea=lineas[i].trim();
    if(!linea)continue;
    if(/^mensaje(?: (?:listo )?para (?:copiar|enviar))?$/i.test(titulo(linea))){
      mensaje=lineas.slice(i+1).join('\n').trim();
      if(!mensaje||/^#{1,6}\s/m.test(mensaje))return null;
      break;
    }
    const tarea=/^(?:[-*+]\s+|\d+[.)]\s+)(?:\[([ xX])\]\s*)?(.+)$/.exec(linea);
    if(!tarea||tareas.length===12)return null;
    tareas.push({texto:tarea[2].trim(),lista:!!tarea[1]?.trim()});
  }
  if(!tareas.length)return null;
  return {entrada:lineas.slice(0,inicio).join('\n').trim(),tareas,mensaje};
}

export function textoPlan(plan){
  const lista=plan.tareas.map(t=>'- ['+(t.lista?'x':' ')+'] '+t.texto).join('\n');
  return [plan.entrada,'## Tareas\n'+lista,plan.mensaje&&'## Mensaje\n'+plan.mensaje].filter(Boolean).join('\n\n');
}

// Solo se guardan marcas en el navegador, nunca una segunda copia del contenido.
const clave=id=>'lumina_avance47_'+id;
export function planLocal(texto,id,indice){
  const plan=separarPlan(texto);
  if(!plan)return null;
  try{
    const marcas=JSON.parse(localStorage.getItem(clave(id)))?.[indice];
    if(typeof marcas==='string'&&marcas.length===plan.tareas.length&&/^[01]+$/.test(marcas)){
      plan.tareas.forEach((t,i)=>t.lista=marcas[i]==='1');
    }
  }catch{}
  return plan;
}
export function guardarAvance(id,indice,plan){
  try{
    const prev=JSON.parse(localStorage.getItem(clave(id)));
    const valores=prev && typeof prev==='object' && !Array.isArray(prev)?prev:{};
    valores[indice]=plan.tareas.map(t=>t.lista?'1':'0').join('');
    localStorage.setItem(clave(id),JSON.stringify(valores));
    return true;
  }catch{return false;}
}
export function limpiarAvance(id){
  try{localStorage.removeItem(clave(id));}catch{}
}
export function conAvance(chat){
  if(!chat)return [];
  return chat.mensajes.map((m,i)=>{
    if(!m.plan||m.role!=='model')return m;
    const plan=planLocal(m.texto,chat.id,i);
    return plan?{...m,texto:textoPlan(plan)}:m;
  });
}
export const notaEjemplo='El viernes entrego 12 almuerzos a las 11. Ya compré los ingredientes. Falta pedirle a Ana la dirección y conseguir los envases.';
export const planEjemplo=`Primero confirma la dirección con Ana. Así sabrás a qué hora salir para llegar a las 11.
## Tareas
- [x] Comprar los ingredientes.
- [ ] Confirmar la dirección de entrega.
- [ ] Conseguir 12 envases.
- [ ] Entregar los almuerzos el viernes a las 11.
## Mensaje
Hola, Ana. ¿Me pasas la dirección para llevarte los 12 almuerzos el viernes a las 11? Gracias.`;

export function ultimoPendiente(chats){
  for(const chat of chats){
    for(let i=chat.mensajes.length-1;i>=0;i--){
      const m=chat.mensajes[i];
      if(!m?.plan || m.role!=='model')continue;
      const plan=planLocal(m.texto,chat.id,i);
      if(!plan)continue;
      const total=plan.tareas.length;
      const listas=plan.tareas.filter(t=>t.lista).length;
      if(listas<total)return {chat,indice:i,listas,total};
    }
  }
  return null;
}
