import {abrir,boton,el,icono,modal,panel,toast} from './ui.js';

const problemas={
  'not-allowed':'El permiso de micrófono está bloqueado. Puedes usar el dictado del teclado.',
  'service-not-allowed':'El navegador no permite el servicio de voz. Prueba el micrófono del teclado.',
  'audio-capture':'No se pudo usar el micrófono. Revisa si otra aplicación lo está usando.',
  'no-speech':'No se oyó tu voz. Acércate al micrófono y vuelve a intentar.',
  'language-not-supported':'Elige otra variante de español o usa el micrófono del teclado.',
  'network':'No se pudo conectar al servicio de voz. Revisa tu conexión.',
  'aborted':'Dictado cancelado.'
};

export function dictar(prompt,ajustar) {
  const Reconocer=window.SpeechRecognition||window.webkitSpeechRecognition;
  const original=prompt.value;
  const cursor=prompt.selectionStart??original.length;
  const fin=prompt.selectionEnd??cursor;
  abrir('Dictar mensaje');
  const teclado=boton('Usar mi teclado',()=>{modal.close();prompt.focus();},'Smartphone');
  if(!Reconocer || !window.isSecureContext){
    panel.append(el('p','Este navegador no admite el dictado de Lumina. Toca «Usar mi teclado» y luego el micrófono del teclado de tu celular.'),teclado);
    return;
  }
  let voz=null,temporizador,previo='',terminado=false;
  const indicador=el('div','','voice-state'),estado=el('span','Listo para dictar');
  estado.setAttribute('role','status');indicador.append(icono('Mic'),estado);
  const texto=el('textarea');
  texto.rows=4;texto.placeholder='Aquí aparecerá lo que digas. Puedes corregirlo antes de insertarlo.';
  texto.setAttribute('aria-label','Texto dictado');texto.maxLength=prompt.maxLength;
  const idioma=el('select');idioma.setAttribute('aria-label','Idioma del dictado');
  for(const [id,nombre] of [['es-SV','Español · El Salvador'],['es-MX','Español · México'],['es-ES','Español · España']])idioma.add(new Option(nombre,id));
  function pintar(mensaje) {
    estado.textContent=mensaje;
    indicador.classList.toggle('listening',!!voz);
    idioma.disabled=texto.readOnly=!!voz;
    micro.replaceChildren(icono(voz?'Square':'Mic'),voz?'Detener':texto.value.trim()?'Seguir dictando':'Iniciar dictado');
    insertar.disabled=!!voz||!texto.value.trim();
  }
  function terminar(mensaje,cancelar=false) {
    const activa=voz;voz=null;clearTimeout(temporizador);
    if(activa){
      activa.onstart=activa.onend=activa.onerror=activa.onresult=null;
      if(cancelar)try{activa.abort();}catch{}
    }
    micro.disabled=false;pintar(mensaje);
  }
  function parar() {
    if(!voz)return;
    clearTimeout(temporizador);
    estado.textContent='Terminando…';micro.disabled=true;
    temporizador=setTimeout(()=>terminar('Revisa el texto dictado.',true),4000);
    try{voz.stop();}catch{terminar('Revisa el texto dictado.',true);}
  }
  function iniciar(){
    if(voz)return parar();
    if(terminado||!modal.open||document.hidden)return;
    previo=texto.value.trim();
    try{
      const r=voz=new Reconocer();
      r.lang=idioma.value;r.continuous=false;r.interimResults=true;r.maxAlternatives=1;
      r.onstart=()=>{if(voz===r)pintar('Escuchando…');};
      r.onresult=e=>{
        if(r!==voz)return;
        // Cada evento trae la lista actualizada y sustituye las hipótesis provisionales.
        const frase=Array.from(e.results,x=>x[0].transcript.trim()).join(' ');
        texto.value=[previo,frase].filter(Boolean).join(' ');
      };
      r.onerror=e=>{if(voz===r)terminar(problemas[e.error]||'No se pudo dictar. Inténtalo de nuevo.',true);};
      r.onend=()=>{if(voz===r)terminar(texto.value.trim()===previo?'No se detectó texto. Reintenta.':'Revisa el texto antes de insertarlo.');};
      pintar('Activando micrófono…');
      temporizador=setTimeout(parar,45000);
      r.start();
    }catch{terminar('El micrófono no está disponible. Usa el teclado.',true);}
  }
  const micro=boton('',iniciar,'Mic','voice-toggle');
  const insertar=boton('Insertar en el mensaje',()=>{
    if(voz||!texto.value.trim())return;
    if(prompt.value!==original)return toast('El borrador cambió. Copia el texto antes de salir.');
    const a=original.slice(0,cursor),b=original.slice(fin);
    const fragmento=(/\S$/.test(a)?' ':'')+texto.value.trim()+(/^\S/.test(b)&&!/^[,.:;!?]/.test(b)?' ':'');
    if(a.length+fragmento.length+b.length>prompt.maxLength)return toast('Acorta el dictado para que quepa en el mensaje.');
    prompt.setRangeText(fragmento,cursor,fin,'end');ajustar();modal.close();prompt.focus();
  },'Check','primary');
  texto.oninput=()=>{insertar.disabled=!texto.value.trim();};
  panel.append(indicador,idioma,el('small','Tu navegador puede enviar el audio a su servicio de voz. Lumina solo recibe el texto al enviar el mensaje.'),
    micro,texto,insertar,teclado);
  pintar('Listo para dictar');
  const ocultar=()=>{if(document.hidden&&voz)terminar('Se detuvo el micrófono al salir de Lumina.',true);};
  const cerrar=()=>{
    terminado=true;terminar('Dictado detenido',true);
    document.removeEventListener('visibilitychange',ocultar);
    window.removeEventListener('pagehide',cerrar);
  };
  modal.addEventListener('close',cerrar,{once:true});
  document.addEventListener('visibilitychange',ocultar);
  window.addEventListener('pagehide',cerrar,{once:true});
}
