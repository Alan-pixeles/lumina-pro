import { Problema } from './db.js';
import { fechaLocal } from '../assets/planes.js';
import { periodos } from '../assets/negocio.js';

// Un importe diario en centavos. La revisión evita que dos pestañas se sobrescriban.
const mes=(db,fecha)=>db.collection('saldos_v4').doc('gastos44_'+fecha.slice(0,7));
export async function leerGastos(db,hoy) {
  const [anterior,actual]=await Promise.all([mes(db,periodos(hoy).desde).get(),mes(db,hoy).get()]);
  return {...anterior.data()?.dias,...actual.data()?.dias};
}
export async function guardarGasto(db,{fecha,centavos,revision},ahora=Date.now()) {
  const hoy=fechaLocal(ahora);
  if (typeof fecha!=='string' || !/^\d{4}-\d\d-\d\d$/.test(fecha) || fecha<periodos(hoy).desde || fecha>hoy ||
      !Number.isFinite(Date.parse(fecha)) || new Date(fecha).toISOString().slice(0,10)!==fecha ||
      !Number.isSafeInteger(centavos)||centavos<0||centavos>99999999||!Number.isSafeInteger(revision)||revision<0) {
    throw new Problema(400,'Revisa la fecha y el total de gastos del día.');
  }
  const ref=mes(db,fecha);
  return db.runTransaction(async t=>{
    const dias=(await t.get(ref)).data()?.dias||{};
    const previo=dias[fecha];
    if((previo?.revision||0)!==revision) {
      if(previo?.centavos===centavos)return {gasto:previo};
      throw new Problema(409,'El gasto cambió en otro dispositivo. Actualiza Ventas.');
    }
    const gasto={centavos,revision:revision+1};
    t.set(ref,{dias:{...dias,[fecha]:gasto}});
    return {gasto};
  });
}
