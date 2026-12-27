import {esRespuesta} from '../assets/respuestas.js';
import { proteger } from '../lib/piloto.js';
import { database, bodyOf, fallo, Problema } from '../lib/db.js';
import { sesionCuenta } from '../lib/cuentas.js';
import { verificar } from '../lib/pases.js';
import { reservar, finalizar, idSesion, red } from '../lib/saldo.js';
import { registrarIntento, autorizarWeb } from '../lib/uso.js';
import { validarTema, buscar } from '../lib/busqueda.js';
import { salidaBajoPresion } from '../lib/contexto.js';
import { preparar, generar } from '../lib/motor.js';

async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, no-transform');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });
  const controller = new AbortController();
  const cerrar = () => { if (!res.writableEnded) controller.abort(); };
  res.on('close', cerrar);
  let db, reserva, consumo;
  const escribir = evento => res.write(JSON.stringify(evento) + '\n');
  try {
    const body = bodyOf(req);
    const tema=validarTema(body.temaWeb,body.archivo);
    if (typeof body.deviceId !== 'string' || !/^\d{4}$/.test(body.deviceId)) throw new Problema(401, 'Actualiza la sesión e inténtalo de nuevo.', 'sesion');
    db = await database();
    const s = await sesionCuenta(db, req);
    const id = s?.saldoId || idSesion(req);
    if (!id) throw new Problema(401, 'Vuelve a abrir Lumina.', 'sesion');
    const huella = red(req);
    const clave = s ? s.datosSaldo.claveCuenta : body.clave;
    const plan = clave ? await verificar(db, body.deviceId, clave).catch(err=>{
      if (s && err.codigo==='pase_vencido' && !body.conPase) return null;
      throw err;
    }) : null;
    if (s && body.conPase && !plan) throw new Problema(409, 'Actualiza tu pase antes de continuar.', 'sesion');
    const tipo = plan?.tipo || 'gratis';
    reserva = await reservar(db, id, body.deviceId, tipo, Date.now(), s?.propietario);
    reserva.huella = huella;
    const payload = await preparar(body, tipo);
    reserva.funcion = tema?'web':esRespuesta(body)?'responder':
      body.modo==='plan' && body.rol==='general'?'plan':body.archivo?'archivo':'chat';
    let fuentes;
    if(tema){
      await autorizarWeb(db,reserva);
      fuentes=await buscar(tema,controller.signal);
      payload.contents.at(-1).parts.push({text:fuentes.texto});
    }
    const ahorro=salidaBajoPresion(body,tipo);
    reserva.adaptable=ahorro<payload.generationConfig.maxOutputTokens;
    const control = {
      tipo,
      async antes(entrada, modelo) {
        if (controller.signal.aborted) throw new Error('Consulta cancelada');
        const reducir=await registrarIntento(db, reserva, entrada, Date.now(), modelo);
        reserva.intentos++;
        reserva.entrada = entrada;
        if(reducir)return ahorro;
      },
      consumo(valor) { consumo = valor; }
    };
    const resultado = await generar(payload, body.model, (texto, modelo) => {
      if (controller.signal.aborted) throw new Error('Consulta detenida');
      if (!res.headersSent) {
        res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
        res.setHeader('X-Accel-Buffering', 'no');
      }
      escribir({ texto, modelo });
    }, controller.signal, fetch, control);
    if (controller.signal.aborted) throw new Error('Consulta detenida');
    if(fuentes)escribir({texto:fuentes.enlaces,modelo:resultado.modelo});
    const estado = await finalizar(db, reserva, true, body.refId, huella, consumo);
    reserva = null;
    escribir({ fin: true, ...estado, ...resultado });
    res.end();
  } catch (err) {
    if (reserva) {
      try { await finalizar(db, reserva, false, null, null, consumo); }
      catch { console.warn('La reserva se liberará por vencimiento.'); }
    }
    if (controller.signal.aborted) return;
    if (!res.headersSent) return fallo(res,err);
    escribir({ error: err instanceof Problema ? err.message : 'Se interrumpió la respuesta. Intenta otra vez.' });
    res.end();
  } finally {
    res.off('close', cerrar);
  }
}

export default proteger(handler);
