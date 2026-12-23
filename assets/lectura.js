// Una sola lectura por ventana, también al cambiar de conversación o dictar.
let activa;
export function detenerLectura(){
  if(!activa)return;
  const anterior=activa;
  activa=null;
  anterior.pintar(false);
  try{window.speechSynthesis.cancel();}catch{}
}

export function fragmentos(texto){
  let t=texto.split('\n\n### Fuentes consultadas\n')[0]
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)\s]+\)/g,'$1')
    .replace(/^\s*- \[x\] /gim,'Completado. ').replace(/^\s*- \[ \] /gm,'Pendiente. ')
    .replace(/https?:\/\/\S+/g,'enlace').replace(/^\s*\|?[\s|:-]{3,}$/gm,'')
    .replace(/[*#\x60]/g,'').replace(/\|/g,', ').replace(/\s+/g,' ').trim();
  const partes=[];
  while(t.length>180){
    const corte=t.slice(0,180);
    let n=Math.max(corte.lastIndexOf('. '),corte.lastIndexOf('? '),corte.lastIndexOf('! '));
    if(n<55)n=corte.lastIndexOf(' ');
    const fin=n<1?(/[\ud800-\udbff]/.test(corte.at(-1))?179:180):n+1;
    partes.push(t.slice(0,fin).trim());t=t.slice(fin).trimStart();
  }
  if(t)partes.push(t);
  return partes;
}

export function escuchar(texto,pintar,avisar){
  const misma=activa?.pintar===pintar;
  detenerLectura();
  if(misma)return;
  const voz=window.speechSynthesis;
  if(!voz||!window.SpeechSynthesisUtterance)return avisar('Este navegador no ofrece lectura en voz alta.');
  const partes=fragmentos(texto);
  if(!partes.length)return avisar('No hay texto para leer.');
  const sesion={pintar,i:0};
  activa=sesion;pintar(true);
  function fallo(){
    if(activa!==sesion)return;
    detenerLectura();avisar('Revisa las voces de español y el volumen de tu dispositivo.');
  }
  function siguiente(){
    if(activa!==sesion)return;
    if(sesion.i===partes.length){activa=null;pintar(false);return;}
    try {
      const frase=sesion.frase=new window.SpeechSynthesisUtterance(partes[sesion.i++]);
      const voces=voz.getVoices().filter(v=>/^es\b/i.test(v.lang));
      const elegida=voces.find(v=>v.localService&&v.lang==='es-SV')||voces.find(v=>v.localService)||voces[0];
      frase.lang=elegida?.lang||'es-SV';
      if(elegida)frase.voice=elegida;
      frase.onend=siguiente;frase.onerror=fallo;voz.speak(frase);
    }catch{fallo();}
  }
  siguiente();
}
