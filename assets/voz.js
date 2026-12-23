// Los códigos son opcionales. Nunca se admite una instrucción libre en estos campos.
export const tonos={
  natural:'Natural', cercano:'Cercano', directo:'Directo', profesional:'Profesional'
};
export const tratos={auto:'Automático',tu:'Tú',vos:'Vos',usted:'Usted'};

export function vozValida(valor){
  const salida={};
  for(const [campo,opciones] of [['tono',tonos],['trato',tratos]]){
    const v=valor?.[campo];
    if(typeof v==='string' && Object.hasOwn(opciones,v))salida[campo]=v;
  }
  return salida;
}

export function ejemploVoz(tono,trato){
  const usted=trato==='usted', vos=trato==='vos';
  const tienes=usted?'tiene':vos?'tenés':'tienes';
  const puedes=usted?'puede':vos?'podés':'puedes';
  switch(tono){
    case 'cercano':return 'Vamos por partes. Con los diez minutos que '+tienes+', '+puedes+' ensayar el inicio en voz alta. Los detalles pueden esperar.';
    case 'directo':return (usted?'Ensaye':vos?'Ensayá':'Ensaya')+' dos veces el inicio. '+(usted?'Acorte':vos?'Acortá':'Acorta')+' la frase que cueste más decir.';
    case 'profesional':return (usted?'Le':'Te')+' propongo dedicar estos diez minutos a la introducción. Un ensayo en voz alta permitirá detectar qué conviene acortar.';
    default:return 'Si solo '+tienes+' diez minutos, yo empezaría por la primera frase. ¿Cómo se lo '+(usted?'contaría':'contarías')+' a un amigo?';
  }
}
