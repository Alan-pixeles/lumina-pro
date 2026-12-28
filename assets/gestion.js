import {cartera,plazo} from './negocio.js';
import {horaVentas,borrarMetricas,cargarMetricas,previsionVenta,editarGastos} from './metricas.js';
import { planes } from './planes.js';

const $=id=>document.getElementById(id);
const el=(tag,txt='',cls='')=>{const n=document.createElement(tag);n.textContent=txt;n.className=cls;return n;};
function boton(txt,fn,cls='') {
  const b=el('button',txt,cls);b.type='button';b.onclick=fn;return b;
}
const dinero=n=>'$'+Number(n).toFixed(2);
const fecha=ms=>new Intl.DateTimeFormat('es-SV',{timeZone:'America/El_Salvador',dateStyle:'medium'}).format(ms);
const pill=estado=>{const p=el('span',estado,'pill');p.dataset.state=estado;return p;};
const estado=v=>v.expiraEn && v.expiraEn<=horaVentas()?'Vencido':v.pausado?'En pausa':v.expiraEn?'Activo':'Sin activar';
const panel=$('panel'),dialogo=$('action');
let ventas=[],parcial=false,maximo=12,indice=0,filtro='',bloqueo=false;
let pedir,epoca=0;

export function iniciar(solicitar) {pedir=solicitar;}
export function limpiar() {
  borrarMetricas();epoca++;ventas=[];indice=0;filtro='';maximo=12;bloqueo=false;
  if($('exportSalesCsv')) $('exportSalesCsv').disabled=true;
  dialogo.close();panel.replaceChildren();
  for(const key of ['device','findSale','status']) if($(key)) $(key).value='';
  for(const key of ['users','records','noticeAdmin','saleInfo','userInfo']) if($(key)) $(key).replaceChildren();
}
function abrir(titulo) {
  panel.replaceChildren();$('actionTitle').textContent=titulo;$('actionError').textContent='';
  if(!dialogo.open)dialogo.showModal();
  dialogo.scrollTop=0;
}
$('cancel').onclick=()=>{if(!bloqueo)dialogo.close();};
dialogo.oncancel=e=>{if(bloqueo)e.preventDefault();};
dialogo.onclose=()=>{if(!dialogo.open)panel.replaceChildren();};

async function ejecutar(fn) {
  if(bloqueo)return;
  const inicio=epoca;
  bloqueo=true;$('cancel').disabled=true;$('actionError').textContent='';
  const elementos=[...panel.querySelectorAll('input,button,select')].filter(n=>!n.disabled);
  elementos.forEach(n=>n.disabled=true);
  try {await fn();}
  catch(e) {if(inicio===epoca)$('actionError').textContent=e.message;}
  finally {
    bloqueo=false;$('cancel').disabled=false;
    elementos.forEach(n=>n.disabled=false);
  }
}
function confirmar(titulo,detalle,etiqueta,cambio,refrescar,estilo='primary') {
  abrir(titulo);
  panel.append(el('p',detalle),boton(etiqueta,()=>ejecutar(async()=>{
    await pedir(cambio);dialogo.close();$('noticeAdmin').textContent='Cambio aplicado correctamente.';
    await refrescar();
  }),estilo),boton('Cancelar',()=>dialogo.close()));
}
function entregar(clave,venta) {
  abrir('Clave del pase lista');
  const campo=el('textarea','','private-code');
  campo.readOnly=true;campo.value=clave;campo.rows=2;campo.setAttribute('aria-label','Clave de activación');
  const nombrePlan=planes[venta.tipo]?.nombre||'Pase';
  const mensajeWa=[
    `¡Hola${venta.cliente && venta.cliente!=='Sin nombre' ? ' '+venta.cliente : ''}! Gracias por elegir Lumina Pro ✨`,
    '',
    `Tu *${nombrePlan}* está listo para activar:`,
    `🔑 Clave: ${clave}`,
    `📱 ID de dispositivo: ${venta.deviceId}`,
    '',
    'Para activarlo:',
    `1. Entra a ${location.origin}`,
    '2. Toca «Ver planes» → pega tu clave → «Activar pase».',
    'El plazo comienza en el momento en que la actives.'
  ].join('\n');
  panel.append(
    el('p',nombrePlan+' · ID '+venta.deviceId+' · '+dinero(venta.monto),'status'),
    campo,
    el('small','Entrégala solo al cliente de esta venta. El plazo comienza con la activación.'),
    boton('Copiar clave',async e=>{
      try {await navigator.clipboard.writeText(clave);e.target.textContent='Clave copiada';}
      catch {campo.focus();campo.select();$('actionError').textContent='Selecciona la clave y cópiala manualmente.';}
    },'primary'),
    boton('Enviar por WhatsApp',()=>{
      window.open('https://wa.me/?text='+encodeURIComponent(mensajeWa),'_blank','noopener,noreferrer');
    },'wa-btn'),
    boton('Listo',()=>dialogo.close())
  );
}
function campo(titulo,control) {const l=el('label',titulo);l.append(control);return l;}
function elegir(opciones) {
  const s=el('select');for(const [v,n] of opciones)s.add(new Option(n,v));
  return s;
}
function nueva(deviceId='',nombre='',tipo='semanal') {
  abrir('Generar clave y registrar venta');
  const id=el('input');id.inputMode='numeric';id.maxLength=4;id.value=deviceId;id.placeholder='Ej. 1234';
  const cliente=el('input');cliente.maxLength=80;cliente.value=nombre;cliente.autocomplete='off';cliente.placeholder='Nombre del cliente o WhatsApp';
  const plan=elegir(['semanal','mensual'].map(k=>[k,planes[k].nombre+' · '+dinero(planes[k].precio)]));plan.value=tipo;
  const metodo=elegir(['','Efectivo','Transferencia','Tarjeta','PayPal','Binance USDT'].map(m=>[m,m||'Selecciona el método']));
  const pago=el('input');pago.type='checkbox';
  const verificado=el('label','Confirmo que ya recibí el pago','check-sync');verificado.prepend(pago);
  const operacion=crypto.randomUUID();
  const guardar=boton('Registrar y generar clave',()=>ejecutar(async()=>{
    if(!/^\d{4}$/.test(id.value)||!metodo.value||!pago.checked)throw new Error('Revisa el ID (4 dígitos), el método y la confirmación del pago.');
    const r=await pedir({accion:'registrar',operacion,deviceId:id.value,cliente:cliente.value,tipo:plan.value,metodo:metodo.value});
    entregar(r.clave,r.venta);
    $('findSale').value='';$('status').value='';
    if(!$('sales').hidden)await cargar('sales');
  }),'primary');
  guardar.disabled=true;
  pago.onchange=()=>{guardar.disabled=!pago.checked;};
  const aviso=el('small','','sale-warning');
  const revisar=()=>{aviso.textContent=previsionVenta(id.value,plan.value);};
  revisar();
  for(const control of [id,cliente,plan,metodo]) control.oninput=()=>{pago.checked=false;guardar.disabled=true;revisar();};
  panel.append(campo('ID de dispositivo',id),campo('Nombre o alias (opcional)',cliente),campo('Pase',plan),campo('Método de pago',metodo),
    el('small','Cada venta genera una clave única. Una renovación del mismo plan suma días al activarse.'),aviso,verificado,guardar);
}
export function abrirNuevaVenta(deviceId='',nombre='',tipo='semanal') {
  nueva(deviceId,nombre,tipo);
}

function pintarResumenEstados() {
  const {proximos,vigentes,pendientes}=cartera(ventas,horaVentas());
  const pausados=ventas.filter(v=>estado(v)==='En pausa').length;
  const vencidos=ventas.filter(v=>estado(v)==='Vencido').length;
  const lista=$('passSummary');
  lista.replaceChildren();
  const chips=[
    [ventas.length,'todos',''],
    [vigentes.size,vigentes.size===1?'activo':'activos','Activo'],
    [proximos.length,'por vencer · 72 h','Por vencer'],
    [pendientes.length,'sin activar','Sin activar'],
    [pausados,'en pausa','En pausa'],
    [vencidos,'vencidos','Vencido']
  ];
  const actual=$('status').value;
  for(const [n,texto,valor] of chips) {
    const cls=(valor==='Por vencer'&&n?'urgent':'')+(actual===valor?' active-filter':'');
    const b=boton(n+' '+texto,()=>{
      $('status').value=valor;$('findSale').value='';maximo=12;pintarVentas();
    },cls.trim());
    lista.append(b);
  }
}

function pintarVentas() {
  pintarResumenEstados();
  const q=$('findSale').value.trim().toLocaleLowerCase(),f=$('status').value;
  const {proximos,vigentes}=cartera(ventas,horaVentas());
  const fuente=f==='Por vencer'?proximos:f==='Activo'?[...vigentes.values()]:ventas;
  const visibles=fuente.filter(v=>(!f||f==='Por vencer'||estado(v)===f)&&(!q||(v.cliente+' '+v.deviceId+' '+v.metodo).toLocaleLowerCase().includes(q)));
  $('saleInfo').textContent=(parcial?'Totales parciales de las últimas 500 ventas. ':'')+visibles.length+' de '+ventas.length+' registros · El Salvador';
  const destino=$('records');destino.replaceChildren();
  if(!visibles.length)destino.append(el('p',ventas.length?'Ninguna clave coincide con el filtro.':'Todavía no hay ventas registradas.','empty'));
  for(const v of visibles.slice(0,maximo)) {
    const fila=el('section','','item'),top=el('div','','personal'),acciones=el('div','','controls');
    const fase=estado(v);
    if(proximos.includes(v))top.append(el('span',plazo(v.expiraEn,horaVentas()),'expiry'));
    top.append(el('b',v.cliente),pill(fase));
    const nombre=planes[v.tipo]?.nombre||'Pase';
    const detalle='ID '+v.deviceId+' · '+nombre+' · '+v.metodo;
    const fechas='Emitida '+fecha(v.creadoEn)+(v.expiraEn?' · '+(fase==='Vencido'?'Venció ':'Vence ')+fecha(v.expiraEn):' · Pendiente de activación');
    if(fase!=='Vencido') {
      if(!v.pausado) acciones.append(boton('Ver clave',()=>{
        abrir('Clave del pase');panel.append(el('p','Consultando la clave…'));
        ejecutar(async()=>entregar((await pedir({accion:'clave',id:v.id})).clave,v));
      }));
      const verbo=v.pausado?'Reanudar':'Pausar';
      acciones.append(boton(verbo,()=>confirmar(verbo+' pase',detalle+'. La fecha de vencimiento se mantiene.',verbo+' pase',
        {accion:'pase',id:v.id,pausado:!v.pausado},()=>cargar('sales'),v.pausado?'primary':'destructive')));
    }
    acciones.append(boton('Renovar',()=>nueva(v.deviceId,v.cliente,v.tipo)));
    acciones.append(boton('Eliminar',()=>confirmar(
      'Revocar y eliminar clave',
      detalle+'. Esta acción desactiva inmediatamente la clave (aunque ya esté en uso) y elimina este registro del panel. No se puede deshacer.',
      'Eliminar definitivamente',
      {accion:'eliminar',id:v.id},
      ()=>cargar('sales'),
      'destructive'
    ),'danger-btn'));
    fila.append(top,el('strong',dinero(v.monto)),el('p',detalle),el('small',fechas),acciones);destino.append(fila);
  }
  $('more').hidden=visibles.length<=maximo;
}

function pintarUsuarios(datos) {
  const destino=$('users');destino.replaceChildren();
  $('userInfo').textContent=(filtro?'ID '+filtro:'Últimos 120 perfiles registrados')+' · Página '+(indice+1);
  if (!datos.usuarios.length) destino.append(el('p','Aún no hay perfiles aquí. Aparecerán al abrir Lumina Pro.','empty'));
  for(const u of datos.usuarios) {
    const fila=el('section','','item'),top=el('div','','personal'),acciones=el('div','','controls');
    top.append(el('b','ID '+u.deviceId),pill(u.pausado?'En pausa':u.cuenta?'Cuenta':'Invitado'));
    const info='ID '+u.deviceId+' · Ref. '+u.referencia;
    const base={deviceId:u.deviceId,referencia:u.referencia,revision:u.revision};
    const refrescar=()=>cargar('people');
    acciones.append(boton('Créditos',()=>{
      abrir('Añadir créditos');
      panel.append(el('p',info,'status'),el('p','Saldo actual de '+u.saldo+' créditos. Elige cuántos créditos sumar:'));
      for(const cantidad of [1,5]) panel.append(boton('Añadir '+cantidad+(cantidad===1?' crédito':' créditos'),()=>
        confirmar('Confirmar saldo',info+' · De '+u.saldo+' a '+(u.saldo+cantidad)+' créditos.','Confirmar ajuste',
          {...base,accion:'creditos',cantidad,operacion:crypto.randomUUID()},refrescar),cantidad===1?'primary':''));
    }),boton('Generar clave',async e=>{
      const b=e.currentTarget;
      b.disabled=true;
      try {
        if(await cargar('sales') && b.isConnected && !$('people').hidden)nueva(u.deviceId);
      } finally {b.disabled=false;}
    }),boton(u.pausado?'Reanudar':'Pausar',()=>{
      const verbo=u.pausado?'Reanudar':'Pausar';
      confirmar(verbo+' consultas',info+'. El cambio afecta las nuevas consultas de este perfil. El saldo y los chats se conservan.',verbo,
        {...base,accion:'acceso',pausado:!u.pausado,operacion:crypto.randomUUID()},refrescar,u.pausado?'primary':'destructive');
    }));
    fila.append(top,el('strong',u.saldo+(u.saldo===1?' crédito':' créditos')),el('p','Ref. '+u.referencia),
      el('small',u.consultas+' consultas · Alta '+fecha(u.creadoEn)),acciones);
    destino.append(fila);
  }
  $('next').hidden=!datos.mas;$('back').hidden=!indice;
}

function exportarVentasCsv() {
  if(!ventas.length) return;
  const esc=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
  const filas=[['Fecha emisión','Cliente','ID dispositivo','Plan','Monto USD','Método','Estado','Vencimiento']];
  for(const v of ventas) {
    filas.push([
      fecha(v.creadoEn),v.cliente,v.deviceId,planes[v.tipo]?.nombre||v.tipo,
      Number(v.monto).toFixed(2),v.metodo,estado(v),v.expiraEn?fecha(v.expiraEn):'Sin activar'
    ]);
  }
  const csv='\uFEFF'+filas.map(r=>r.map(esc).join(',')).join('\n');
  const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='lumina-pro-claves-ventas.csv';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1500);
}

let consulta=0;
export async function cargar(vista) {
  const numero=++consulta,ep=epoca;
  const destino=$(vista==='sales'?'records':'users');
  if(vista==='sales'){
    $('sell').disabled=$('expenses').disabled=true;
    if($('exportSalesCsv')) $('exportSalesCsv').disabled=true;
    $('sales').setAttribute('aria-busy','true');
  }
  destino.replaceChildren(el('p','Actualizando…','empty'));
  try {
    const datos=await pedir(vista==='sales'?{accion:'ventas'}:{accion:'usuarios',pagina:indice,deviceId:filtro});
    if(numero!==consulta||ep!==epoca)return;
    if(vista==='sales') {
      ventas=datos.ventas;parcial=datos.parcial;
      cargarMetricas(datos,filtro=>{
        $('status').value=filtro;$('findSale').value='';maximo=12;pintarVentas();
        $('passSummary').scrollIntoView({block:'start'});
      });
      if($('exportSalesCsv')) $('exportSalesCsv').disabled=!ventas.length;
      pintarVentas();
    }
    else pintarUsuarios(datos);
    return true;
  } catch(e) {
    if(numero===consulta&&ep===epoca) {
      destino.replaceChildren(el('p',e.message,'error'));
      if(vista==='sales' && $('sales').hidden)$('error').textContent=e.message;
    }
    return false;
  } finally {
    if(vista==='sales')$('sales').removeAttribute('aria-busy');
  }
}

$('expenses').onclick=()=>{
  abrir('Gastos diarios');
  editarGastos(panel,boton,ejecutar,pedir,async()=>{
    dialogo.close();$('noticeAdmin').textContent='Gastos actualizados.';await cargar('sales');
  });
};
$('sell').onclick=()=>nueva();
if($('exportSalesCsv')) $('exportSalesCsv').onclick=exportarVentasCsv;
$('findSale').oninput=$('status').onchange=()=>{maximo=12;pintarVentas();};
$('more').onclick=()=>{maximo+=12;pintarVentas();};
$('findUser').onsubmit=e=>{e.preventDefault();indice=0;filtro=$('device').value;cargar('people');};
$('allUsers').onclick=()=>{$('device').value='';$('findUser').requestSubmit();};
if($('clearUsers')) $('clearUsers').onclick=async()=>{
  const resp=window.prompt(
    'Esto vaciará la lista de usuarios visibles en tu panel para empezar a ver usuarios reales desde cero.\n\nLas claves generadas y ventas NO se tocarán.\n\nEscribe LIMPIAR en mayúsculas para confirmar:'
  );
  if(resp!=='LIMPIAR') return;
  const btn=$('clearUsers');
  btn.disabled=true;
  try {
    const res=await pedir({accion:'limpiar_usuarios',confirmar:'LIMPIAR'});
    $('device').value='';filtro='';indice=0;
    await cargar('people');
    $('noticeAdmin').textContent=`Lista de usuarios vaciada (${res.borrados||0} índices limpiados). Las claves generadas siguen intactas.`;
  } catch(e) {
    $('noticeAdmin').textContent=e.message||'No se pudo vaciar la lista de usuarios.';
  } finally {
    btn.disabled=false;
  }
};
$('back').onclick=()=>{indice=Math.max(0,indice-1);cargar('people');};
$('next').onclick=()=>{indice++;cargar('people');};
