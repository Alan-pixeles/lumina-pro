import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { soloPiloto,piloto } from '../lib/edicion.js';
import { recibirInvitacion,comprobar } from '../lib/piloto.js';
import { fallo } from '../lib/db.js';

async function plantilla(){
  const html=await readFile(join(process.cwd(),'index.html'),'utf8');
  if(!html.includes('id="composer"'))throw new Error('Plantilla de chat no disponible');
  return html;
}

export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Frame-Options','DENY');
  if(!soloPiloto)return res.status(404).json({error:'Esta dirección no corresponde a la invitación.'});
  try{
    if(req.method==='GET' && req.query?.chat==='1'){
      try{await comprobar(req);}
      catch(e){
        if(![403,410].includes(e.status))throw e;
        res.setHeader('Location','/');
        return res.status(303).end();
      }
      let html=await plantilla();
      const soporte=process.env.LUMINA_SOPORTE||'';
      if(/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(soporte))
        html=html.replace('</head>','<meta name="lumina-soporte" content="'+soporte+'"></head>');
      html=html.replace('</head>','<meta name="lumina-piloto" content="'+piloto.hasta+'"></head>');
      res.setHeader('Content-Type','text/html; charset=utf-8');
      return res.status(200).end(html);
    }
    // No ofrecer ni ocupar plazas si el despliegue carece de la plantilla privada.
    await plantilla();
    const estado=await recibirInvitacion(req,res);
    return res.status(estado==='completo'?409:200).json({estado});
  }catch(e){return fallo(res,e);}
}
