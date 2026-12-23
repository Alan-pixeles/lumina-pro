// Compartido por el cliente y la función de Vercel.
export const esRespuesta = body => body.modo==='responder' && body.rol==='general' && !body.temaWeb;
export const tonosRespuesta=['Breve','Cercana','Formal'];
export const ejemploRespuesta={
  mensaje:'Hola, ¿podés entregar el pedido hoy a las 4?',
  intencion:'Hoy no puedo. Ofrecer mañana a las 10.',
  texto:`## Breve
Hoy a las 4 no puedo. ¿Te sirve mañana a las 10?

## Cercana
¡Hola! Hoy se me complica entregártelo a las 4. ¿Te queda bien si te lo llevo mañana a las 10?

## Formal
Buenas tardes. Hoy no me será posible entregar el pedido a las 4. ¿Le conviene recibirlo mañana a las 10?`
};

// Ante un formato inesperado se muestra la respuesta completa en el chat.
export function separarRespuestas(texto) {
  const limpio=texto.trim().replace(/\r\n?/g,'\n');
  const titulos=[...limpio.matchAll(/^(?:#{1,4}[ \t]+|\*\*)?(Breve|Cercana|Formal):?(?:\*\*)?:?[ \t]*$/gmi)];
  if(titulos.length!==3 || titulos[0].index!==0)return null;
  const opciones=titulos.map((m,i)=>limpio.slice(m.index+m[0].length,titulos[i+1]?.index).trim());
  if(opciones.some((t,i)=>!t || /^#/m.test(t) || titulos[i][1].toLowerCase()!==tonosRespuesta[i].toLowerCase()))return null;
  return opciones;
}

// No se envía la captura a ningún servicio para cambiarle el tamaño.
export async function reducirCaptura(file,limite){
  if(file.size<=limite)return file;
  if(file.size>12_000_000 || /\.gif$/i.test(file.name))throw Error();
  const imagen=await createImageBitmap(file);
  try{
    if(imagen.width*imagen.height>24_000_000)throw Error();
    const canvas=document.createElement('canvas');
    for(const [lado,calidad] of [[2400,.9],[1800,.83],[1440,.76],[1200,.69]]){
      const escala=Math.min(1,lado/Math.max(imagen.width,imagen.height));
      canvas.width=Math.max(1,Math.round(imagen.width*escala));
      canvas.height=Math.max(1,Math.round(imagen.height*escala));
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(imagen,0,0,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',calidad));
      if(blob?.size && blob.type==='image/jpeg' && blob.size<=limite)return new File([blob],'captura.jpg',{type:blob.type});
    }
    throw Error();
  }finally{imagen.close();}
}
