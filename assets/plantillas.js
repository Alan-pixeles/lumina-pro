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

export const plantillasExtra = [
  {
    icono:'FileText', titulo:'Crear PDF o Word', descripcion:'Informe, ensayo o carta lista para bajar',
    campo:'¿Sobre qué tema necesitas tu documento?', ejemplo:'Informe de avances del trimestre con objetivos logrados y próximos pasos',
    opcion:'Formato', opciones:['PDF','Word'],
    pista:'Ej. Tono profesional, extensión media, incluye una tabla resumen.',
    pedido:(tema,formato)=>'Crea un documento '+formato+' profesional y listo para descargar sobre:\n'+tema+
      '\nUsa un título principal (#), subtítulos claros (##), redacción natural y listas o tablas si ayudan.'
  },
  {
    icono:'Calculator', titulo:'Cotización o Excel', descripcion:'Presupuesto o tabla lista en .xlsx / PDF',
    campo:'¿Qué conceptos o productos quieres incluir?', ejemplo:'Diseño de logo $45, manejo de redes 1 mes $80 y 10 publicaciones extra $35',
    opcion:'Formato', opciones:['Excel','PDF'],
    pista:'Ej. Moneda en USD, incluye columna de subtotal y total final.',
    pedido:(tema,formato)=>'Prepara una cotización o presupuesto en '+formato+' listo para descargar con estos datos:\n'+tema+
      '\nIncluye una tabla Markdown limpia con encabezados, cantidades, precios numéricos claros y un resumen de condiciones.'
  },
  {
    icono:'Mail', titulo:'CV o correo laboral', descripcion:'Destaca en trabajo o entrevistas',
    campo:'¿Qué puesto o situación quieres redactar?', ejemplo:'Correo para postularme al puesto de asistente administrativo con 2 años de experiencia',
    opcion:'Tipo', opciones:['Currículum Word','Correo formal','Carta de presentación'],
    pista:'Ej. Menciona disponibilidad inmediata y manejo de Excel.',
    pedido:(tema,tipo)=>'Redacta un '+tipo.toLowerCase()+' claro, humano y profesional con esta información:\n'+tema+
      '\nEntrega el documento estructurado y listo para usar o descargar sin rellenos innecesarios.'
  }
];

export const atajosDiarios = {
  estudio: [
    ['GraduationCap','Guía de estudio PDF','Resumen claro y preguntas de repaso','Crea un PDF con una guía de estudio clara, ejemplos sencillos y 5 preguntas de práctica con respuestas sobre: ','profesor'],
    ['Calculator','Resolver paso a paso','Entiende cada fórmula y operación','Explícame paso a paso y de forma muy clara cómo resolver este ejercicio: ','profesor'],
    ['ClipboardList','Simulador de examen','Practica antes de tu prueba','Hazme un examen de práctica de 5 preguntas, una por una, evaluando cada respuesta sobre: ','profesor']
  ],
  trabajo: [
    ['FileText','Informe ejecutivo PDF','Listo para presentar o enviar','Crea un informe ejecutivo en PDF bien estructurado con resumen, puntos clave y tabla de próximos pasos sobre: ','general'],
    ['PencilLine','Currículum en Word','Editable y listo para postular','Crea un currículum profesional en Word (.docx) limpio y moderno con esta información: ','redactor'],
    ['Mail','Correo profesional','Claro, cortés y sin rodeos','Redacta un correo laboral claro, natural y listo para enviar sobre: ','redactor']
  ],
  negocio: [
    ['Calculator','Cotización en PDF','Tabla de precios lista para cliente','Crea una cotización profesional en PDF con tabla de conceptos, totales en USD y condiciones para: ','negocios'],
    ['FileSpreadsheet','Control en Excel','Gastos, ventas o inventario .xlsx','Crea una hoja de Excel (.xlsx) organizada con tabla clara y números limpios para llevar el control de: ','negocios'],
    ['Megaphone','Vender por WhatsApp','Mensaje atractivo que convierte','Redacta un mensaje breve y persuasivo para vender por WhatsApp e Instagram lo siguiente: ','negocios']
  ]
};

export function componer(guia,tema,opcion,detalle='') {
  if(!tema.trim() || !guia.opciones.includes(opcion))return '';
  const extra=detalle.trim();
  return guia.pedido(tema.trim(),opcion)+(extra?'\n'+extra:'');
}
