// Solo se compone texto. El usuario revisa el mensaje antes de enviarlo al chat.
export const plantillas = [
  {
    icono:'GraduationCap', titulo:'Guía de estudio', descripcion:'Ejemplos y preguntas de práctica',
    campo:'¿Qué tema quieres estudiar?', ejemplo:'el uso de la energía solar en casa',
    opcion:'Nivel', opciones:['Básico','Intermedio','Avanzado'],
    pista:'Ej. Tengo 20 minutos para repasar.',
    pedido:(tema,nivel)=>'Crea una guía de estudio sobre '+tema+'\nUsa un nivel '+nivel.toLowerCase()+
      '. Explica las ideas clave con un ejemplo cotidiano. Incluye tres preguntas de práctica y deja las respuestas al final.'
  },
  {
    icono:'Megaphone', titulo:'Anuncio de venta', descripcion:'Un mensaje listo para publicar',
    campo:'¿Qué ofreces y a quién?', ejemplo:'Pan dulce artesanal para oficinas, 6 unidades por $3.50. Entregas los viernes.',
    opcion:'Canal', opciones:['WhatsApp','Instagram','Facebook'],
    pista:'Ej. Usa un tono cercano, sin emojis.',
    pedido:(tema,canal)=>'Redacta un anuncio breve de esta oferta para '+canal+'.\n'+tema+
      '\nDevuelve solo el texto para publicar. Destaca un beneficio concreto y cierra con una invitación a pedir información. No inventes precios, fechas ni contactos.'
  },
  {
    icono:'FileSpreadsheet', titulo:'Tabla comparativa', descripcion:'Compara precios, calidad o facilidad',
    campo:'¿Qué opciones quieres comparar?', ejemplo:'Plan A de $20 al mes con 10 GB y plan B de $28 al mes con 18 GB',
    opcion:'Prioridad', opciones:['Costo','Calidad','Facilidad de uso'],
    pista:'Ej. Uso 12 GB al mes y mi límite es $30.',
    pedido:(tema,criterio)=>'Prepara una tabla comparativa con los siguientes datos.\n'+tema+
      '\nPrioriza '+criterio.toLowerCase()+'. Incluye una columna por opción y una fila por criterio. Usa solo cifras proporcionadas y marca los datos que faltan. Termina con una recomendación justificada.'
  }
];

export function componer(guia,tema,opcion,detalle='') {
  if(!tema.trim() || !guia.opciones.includes(opcion))return '';
  const extra=detalle.trim();
  return guia.pedido(tema.trim(),opcion)+(extra?'\n'+extra:'');
}
