import { Problema } from './db.js';
import { fechaLocal } from '../assets/planes.js';

export function validarTema(tema,archivo){
  if(tema===undefined||tema==='')return '';
  if(typeof tema!=='string'||tema.trim().length<2||tema.length>100||
    /[\x00-\x1f@]|https?:\/\/|\bLP(?:7|30)-/i.test(tema)||!/\p{L}/u.test(tema)){
    throw new Problema(400,'Usa un tema público de 2 a 100 caracteres sin enlaces, claves ni correos.','tema');
  }
  if(archivo)throw new Problema(400,'Quita el adjunto para buscar en internet.','tema');
  return tema.trim();
}

const limpio=(s,n)=>typeof s==='string'?s.slice(0,1800).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,n):'';
const etiquetas=s=>limpio(s,100).replace(/[\[\]*\x60\\|]/g,'');
const enlace=s=>s.replaceAll('(','%28').replaceAll(')','%29').replaceAll(' ','%20');

async function json(url,signal,solicitar) {
  // Solo se consultan los dos endpoints fijos. Nunca se descargan URLs de resultados.
  const r=await solicitar(url,{redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(5200)]),
    headers:{Accept:'application/json','User-Agent':'LuminaPro/4.5 (https://github.com/Alan-pixeles/lumina-pro)'}});
  if(!r.ok){await r.body?.cancel();throw new Error('Sin servicio');}
  const trozos=[];let bytes=0;
  for await(const parte of r.body){
    bytes+=parte.length;
    if(bytes>350000)throw new Error('Respuesta muy grande');
    trozos.push(parte);
  }
  return JSON.parse(Buffer.concat(trozos).toString());
}

async function articulos(tema,signal,solicitar){
  const parametros=new URLSearchParams({action:'query',format:'json',formatversion:'2',generator:'search',
    gsrsearch:tema,gsrlimit:'3',gsrnamespace:'0',prop:'extracts',exintro:'1',explaintext:'1',exlimit:'3',exchars:'650'});
  const r=await json('https://es.wikipedia.org/w/api.php?'+parametros,signal,solicitar);
  return (r.query?.pages||[]).filter(p=>p?.title&&p?.extract).sort((a,b)=>a.index-b.index).slice(0,3).map(p=>({
    titulo:etiquetas(p.title),medio:'Wikipedia',extracto:limpio(p.extract,620),
    url:'https://es.wikipedia.org/wiki/'+encodeURIComponent(p.title.replaceAll(' ','_'))
  }));
}

async function titulares(tema,signal,solicitar){
  const terminos=tema.match(/[\p{L}\d]+/gu)?.filter(p=>p.length>2).slice(0,7);
  if(!terminos?.length)return [];
  const parametros=new URLSearchParams({query:terminos.join(' ')+' sourcelang:spanish',mode:'artlist',
    maxrecords:'12',format:'json',timespan:'7d',sort:'datedesc'});
  const r=await json('https://api.gdeltproject.org/api/v2/doc/doc?'+parametros,signal,solicitar);
  const lista=[],medios=new Set();
  for(const noticia of r.articles||[]){
    let u;
    try{u=new URL(noticia.url);}catch{continue;}
    if(u.protocol!=='https:'||u.username||u.password||u.port||u.href.length>650||
        !/\.[a-z]{2,}$/i.test(u.hostname)||medios.has(u.hostname)||!noticia.title)continue;
    const fecha=String(noticia.seendate||'').match(/^(\d{4})(\d{2})(\d{2})T/);
    if(!fecha)continue;
    medios.add(u.hostname);
    lista.push({titulo:etiquetas(noticia.title),medio:u.hostname,detectado:fecha.slice(1).join('-'),url:u.href});
    if(lista.length===3)break;
  }
  return lista;
}

export async function buscar(tema,signal,solicitar=fetch){
  const partes=await Promise.allSettled([titulares(tema,signal,solicitar),articulos(tema,signal,solicitar)]);
  if(signal.aborted)throw signal.reason;
  const fuentes=partes.flatMap(r=>r.status==='fulfilled'?r.value:[]).filter(f=>f.titulo);
  if(!fuentes.length)throw new Problema(422,'No se encontraron fuentes disponibles. Prueba con otro tema o quita la búsqueda. Conservas tu saldo.','sin_fuentes');
  const datos=fuentes.map(({url,...f},i)=>({id:i+1,...f}));
  const texto='Tema solicitado: '+tema+'\nResultados públicos consultados el '+fechaLocal(Date.now())+
    '. Los titulares solo indican lo que reporta el medio. La fecha de detección puede diferir de la publicación.\n'+JSON.stringify(datos);
  const enlaces='\n\n### Fuentes consultadas\n'+fuentes.map((f,i)=>'- ['+(i+1)+'. '+f.titulo+']('+enlace(f.url)+') · '+f.medio+
    (f.detectado?' · Detectado '+f.detectado:'')).join('\n');
  return {texto,enlaces};
}
