// Exportación local. El contenido de la conversación nunca se envía a un conversor.
const utf8 = t => new TextEncoder().encode(t);
const limpiar = t => t.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,'$1 ($2)')
  .replace(/\*\*([^*]+)\*\*|\x60([^\x60]+)\x60/g,'$1$2');
const celdas = s => s.trim().replace(/^\||\|$/g,'').split(/(?<!\\)\|/).map(v=>limpiar(v.trim().replace(/\\\|/g,'|')));

export function filas(texto) {
  const lineas=texto.replace(/\r\n?/g,'\n').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').split('\n');
  const salida=[];
  let codigo=false;
  for(let i=0;i<lineas.length;i++) {
    const linea=lineas[i];
    if(/^\s*\x60{3}/.test(linea)){codigo=!codigo;continue;}
    if(codigo){salida.push({tipo:'codigo',valores:[linea.replace(/\t/g,'    ')]});continue;}
    if(!linea.trim())continue;
    if(linea.includes('|') && lineas[i+1]?.includes('|') && celdas(lineas[i+1]).every(s=>/^:?-{2,}:?$/.test(s))) {
      const tabla=[celdas(linea)];
      i++;
      while(lineas[i+1]?.includes('|'))tabla.push(celdas(lineas[++i]));
      const columnas=Math.max(...tabla.map(f=>f.length));
      if(columnas<=128){
        tabla.forEach((valores,k)=>salida.push({tipo:k?'celda':'cabecera',valores,columnas}));
      }else for(const valores of tabla)salida.push({tipo:'texto',valores:[valores.join(' | ')]});
      continue;
    }
    const titulo=/^#{1,6}\s+/.test(linea);
    salida.push({tipo:titulo?'titulo':'texto',valores:[limpiar(linea.replace(/^#{1,6}\s+/,'').replace(/^[-*+] /,'• '))]});
  }
  return salida;
}

// ZIP sin compresión, suficiente para las pocas partes XML de cada documento.
function paquete(partes,mime){
  const bloques=[],indice=[];
  let inicio=0;
  const registro=(formato,...datos)=>{
    const bytes=new Uint8Array(formato.reduce((a,b)=>a+b,0)),vista=new DataView(bytes.buffer);
    let pos=0;
    formato.forEach((n,i)=>{vista[n===4?'setUint32':'setUint16'](pos,datos[i],true);pos+=n;});
    return bytes;
  };
  for(const [ruta,xml] of Object.entries(partes)){
    const nombre=utf8(ruta),datos=utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+xml);
    let crc=-1;
    for(const b of datos){
      crc^=b;
      for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    const campos=registro([2,2,2,2,2,4,4,4,2,2],20,0,0,0,33,~crc,datos.length,datos.length,nombre.length,0);
    bloques.push(registro([4],0x04034b50),campos,nombre,datos);
    indice.push(registro([4,2],0x02014b50,20),campos,registro([2,2,2,4,4],0,0,0,0,inicio),nombre);
    inicio+=30+nombre.length+datos.length;
  }
  const n=Object.keys(partes).length;
  const fin=registro([4,2,2,2,2,4,4,2],0x06054b50,0,0,n,n,indice.reduce((s,b)=>s+b.length,0),inicio,0);
  return new Blob([...bloques,...indice,fin],{type:'application/vnd.openxmlformats-officedocument.'+mime});
}
const office='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const relaciones=pares=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
  pares.map(([tipo,destino],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+office+'/'+tipo+'" Target="'+destino+'"/>').join('')+'</Relationships>';
function documento(mime,xml,tipos,extras={}){
  const ruta=Object.keys(tipos)[0];
  const tiposXml='<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
    '<Default Extension="xml" ContentType="application/xml"/>'+
    Object.entries(tipos).map(([nombre,tipo])=>'<Override PartName="/'+nombre+'" ContentType="application/vnd.openxmlformats-officedocument.'+tipo+'+xml"/>').join('')+'</Types>';
  return paquete({'[Content_Types].xml':tiposXml,'_rels/.rels':relaciones([['officeDocument',ruta]]),[ruta]:xml,...extras},mime);
}
const escapar=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
function word(datos){
  function parrafo(s,tipo){
    const h=tipo==='titulo',fila=tipo==='cabecera',codigo=tipo==='codigo';
    return '<w:p><w:pPr>'+(h?'<w:keepNext/>':'')+'<w:spacing w:after="'+(codigo?0:120)+'"/></w:pPr><w:r><w:rPr>'+
      (codigo?'<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>':'')+(h||fila?'<w:b/>':'')+
      '<w:color w:val="'+(h?'4741AD':fila?'FFFFFF':'202841')+'"/><w:sz w:val="'+(h?32:codigo?19:22)+'"/></w:rPr>'+
      '<w:t xml:space="preserve">'+escapar(s)+'</w:t></w:r></w:p>';
  }
  let cuerpo='';
  datos.forEach(({valores,tipo,columnas},i)=>{
    if(!columnas){cuerpo+=parrafo(valores[0],tipo);return;}
    const w=Math.floor(9300/columnas);
    const cab=tipo==='cabecera';
    if(cab)cuerpo+='<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/></w:tblPr><w:tblGrid>'+
      ('<w:gridCol w:w="'+w+'"/>').repeat(columnas)+'</w:tblGrid>';
    cuerpo+='<w:tr>'+(cab?'<w:trPr><w:tblHeader/></w:trPr>':'');
    for(let j=0;j<columnas;j++)cuerpo+='<w:tc><w:tcPr><w:tcW w:w="'+w+'" w:type="dxa"/><w:shd w:fill="'+
      (cab?'4945A1':i%2?'F0F2FF':'FAFAFF')+'"/></w:tcPr>'+parrafo(valores[j]||'',tipo)+'</w:tc>';
    cuerpo+='</w:tr>';
    if(datos[i+1]?.tipo!=='celda')cuerpo+='</w:tbl><w:p/>';
  });
  return documento('wordprocessingml.document','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+
    cuerpo+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1250" w:right="1250" w:bottom="1250" w:left="1250" w:header="600" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>',
    {'word/document.xml':'wordprocessingml.document.main'});
}

const hojaNS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
function columna(n) {
  let id='';
  for(n++;n>0;n=Math.floor((n-1)/26))id=String.fromCharCode(65+(n-1)%26)+id;
  return id;
}
function excel(datos) {
  const anchos=[],uniones=[];
  const total=Math.max(1,...datos.map(f=>f.valores.length));
  const lineas=datos.flatMap(f=>f.valores[0].length>32000 && f.valores.length===1?
    f.valores[0].match(/.{1,32000}/gu).map(t=>({...f,valores:[t]})):[f]);
  for(const {valores,columnas} of lineas)valores.forEach((s,i)=>{
    if(columnas||total===1)anchos[i]=Math.max(anchos[i]||14,Math.min(total===1?90:44,s.length+4));
  });
  const cols=anchos.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('');
  const filasXml=lineas.map(({valores,tipo,columnas},k)=>{
    const fila=k+1;
    if(!columnas&&total>1)uniones.push('<mergeCell ref="A'+fila+':'+columna(total-1)+fila+'"/>');
    let alto=1;
    const celdas=valores.map((s,i)=>{
      const ref=columna(i)+fila;
      const ancho=columnas?anchos[i]:anchos.reduce((a,b)=>a+b,0);
      alto=Math.max(alto,Math.ceil(s.length/(ancho*.85)));
      if(tipo==='celda' && /^-?(0|[1-9]\d*)(\.\d+)?$/.test(s) && s.length<=15)
        return '<c r="'+ref+'" s="0"><v>'+s+'</v></c>';
      if(s.length>32767)throw new Error('Celda demasiado larga');
      // Los valores de texto, incluidas las fórmulas propuestas por la IA, son literales.
      const estilo=tipo==='cabecera'?1:tipo==='titulo'?2:0;
      return '<c r="'+ref+'" s="'+estilo+'" t="inlineStr"><is><t xml:space="preserve">'+
        escapar(s.replace(/_x([a-f\d]{4})_/gi,'_x005F_x$1_'))+'</t></is></c>';
    }).join('');
    return '<row r="'+fila+'" ht="'+Math.min(409,alto*17+8)+'" customHeight="1">'+celdas+'</row>';
  }).join('');
  const libro='<workbook xmlns="'+hojaNS+'" xmlns:r="'+office+'"><sheets><sheet name="Lumina" sheetId="1" r:id="rId1"/></sheets></workbook>';
  const hoja='<worksheet xmlns="'+hojaNS+'"><cols>'+cols+'</cols><sheetData>'+filasXml+'</sheetData>'+
    (uniones.length?'<mergeCells count="'+uniones.length+'">'+uniones.join('')+'</mergeCells>':'')+'</worksheet>';
  const estilos='<styleSheet xmlns="'+hojaNS+'"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font>'+
    '<font><b/><color rgb="FFFFFFFF"/><sz val="11"/></font><font><b/><color rgb="FF4945A1"/><sz val="13"/></font></fonts>'+
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+
    '<fill><patternFill patternType="solid"><fgColor rgb="FF4945A1"/></patternFill></fill></fills><borders count="1"><border/></borders>'+
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3">'+
    [0,1,2].map(i=>'<xf numFmtId="0" xfId="0" fontId="'+i+'" fillId="'+(i===1?2:0)+'" borderId="0" applyAlignment="1" applyFont="1" applyFill="1"><alignment vertical="center" wrapText="1"/></xf>').join('')+
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  return documento('spreadsheetml.sheet',libro,{'xl/workbook.xml':'spreadsheetml.sheet.main','xl/worksheets/sheet1.xml':'spreadsheetml.worksheet','xl/styles.xml':'spreadsheetml.styles'},
    {'xl/_rels/workbook.xml.rels':relaciones([['worksheet','worksheets/sheet1.xml'],['styles','styles.xml']]),'xl/worksheets/sheet1.xml':hoja,'xl/styles.xml':estilos});
}

// Texto seleccionable WinAnsi. Las líneas con otros alfabetos se dibujan
// con las fuentes del dispositivo para conservar los caracteres y emojis.
function pdf(datos) {
  const objetos=['','<< /Type /Catalog /Pages 2 0 R >>',''];
  const agregar=s=>objetos.push(s)-1;
  const flujo=(s,opciones='')=>'<< /Length '+s.length+' '+opciones+' >>\nstream\n'+s+'\nendstream';
  for(const fuente of ['Helvetica','Helvetica-Bold','Courier'])
    agregar('<< /Type /Font /Subtype /Type1 /BaseFont /'+fuente+' /Encoding /WinAnsiEncoding >>');
  const paginas=[];
  const azul='0.26 0.24 0.66', oscuro='0.12 0.15 0.25';
  let lineas='',imagenes='',y=0;
  const ansi='€\0‚ƒ„…†‡ˆ‰Š‹Œ\0Ž\0\0‘’“”•–—˜™š›œ\0žŸ';
  function escribir(s,x,y,tam,fuente,color,ancho=500) {
    let cadena='';
    for(const c of s){
      let id=c.codePointAt(0);
      if((id<32||id>126&&id<160||id>255)){
        if(!ansi.includes(c)){
          const canvas=document.createElement('canvas');
          canvas.width=ancho*3;canvas.height=(tam+9)*3;
          const ctx=canvas.getContext('2d');
          ctx.scale(3,3);ctx.fillStyle='white';ctx.fillRect(0,0,ancho,tam+9);
          ctx.fillStyle=color===azul?'#423da8':'#202841';
          ctx.font=(fuente===2?'bold ':'')+tam+'px '+(fuente===3?'monospace':'sans-serif');
          ctx.fillText(s,0,tam+2,ancho-1);
          const jpg=atob(canvas.toDataURL('image/jpeg',.94).split(',')[1]);
          const ref=agregar(flujo(jpg,'/Type /XObject /Subtype /Image /Width '+canvas.width+' /Height '+canvas.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode'));
          imagenes+='/Im'+ref+' '+ref+' 0 R ';
          return 'q '+ancho+' 0 0 '+(tam+9)+' '+x+' '+(y-7)+' cm /Im'+ref+' Do Q\n';
        }
        id=128+ansi.indexOf(c);
      }
      cadena+=id.toString(16).padStart(2,'0');
    }
    return 'BT /F'+fuente+' '+tam+' Tf '+color+' rg '+x+' '+y+' Td <'+cadena+'> Tj ET\n';
  }
  function cerrar(){
    if(!lineas)return;
    const encabezado=escribir('LUMINA  PRO',48,799,10,2,azul)+azul+' rg 48 781 499 1 re f\n';
    const pie=escribir('Lumina Pro   /   '+(paginas.length+1),457,32,9,1,azul);
    const contenido=agregar(flujo(encabezado+lineas+pie));
    paginas.push(agregar('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> /XObject << '+imagenes+'>> >> /Contents '+contenido+' 0 R >>'));
    lineas=imagenes='';
  }
  // Anchos conservadores para las fuentes PDF estándar y palabras sin espacios.
  function dividir(texto,tam,codigo,limite){
    const salida=[];
    let s='',ancho=0;
    function salto(){salida.push(s.trimEnd());ancho=0;s='';}
    function medir(c){
      if(codigo&&c.codePointAt(0)<256)return tam*.61;
      if(/[ilI .,':!|]/.test(c))return tam*.34;
      if(/[A-LN-VX-ZÁÉÍÓÚÑÜ]/.test(c))return tam*.8;
      if(/[a-ln-vx-záéíóúñü0-9]/.test(c))return tam*.63;
      return tam*1.05;
    }
    for(const parte of texto.normalize('NFC').split(/(\s+)/)){
      if(s&&!codigo&&ancho+[...parte].reduce((a,c)=>a+medir(c),0)>limite)salto();
      for(const c of parte){
        if(ancho+medir(c)>limite)salto();
        if(!s&&!codigo&&/\s/.test(c))continue;
        s+=c;ancho+=medir(c);
      }
    }
    if(s||codigo)salto();
    return salida;
  }
  function espacio(alto){
    if(y<60+alto){cerrar();y=748;}
  }
  for(const {tipo,valores,columnas} of datos) {
    const titulo=tipo==='titulo',cab=tipo==='cabecera',codigo=tipo==='codigo';
    if(columnas&&columnas<=8){
      const ancho=Math.floor(499/columnas),tam=columnas>5?9:10;
      const celdas=valores.map(s=>dividir(s,tam,false,ancho-16));
      const n=Math.max(1,...celdas.map(c=>c.length));
      espacio(Math.min(670,n*19+(cab?32:0)));
      for(let i=0;i<n;i++){
        espacio(0);
        if(cab)lineas+='0.91 0.92 1 rg 48 '+(y-6)+' '+(ancho*columnas)+' 19 re f\n';
        celdas.forEach((celda,j)=>{
          if(celda[i])lineas+=escribir(celda[i],55+ancho*j,y,tam,cab?2:1,cab?azul:oscuro,ancho-14);
        });
        y-=19;
      }
      lineas+='0.84 0.86 0.92 rg 48 '+(y+11)+' '+(ancho*columnas)+' 0.65 re f\n';
      y-=7;
      continue;
    }
    const tam=titulo?16:codigo?10:11;
    for(const s of dividir(valores.join('   |   '),tam,codigo,493)){
      espacio(titulo?25:0);
      lineas+=escribir(s,48,y,tam,titulo||cab?2:codigo?3:1,titulo||cab?azul:oscuro);
      y-=tam+10;
    }
    if(tipo==='texto'||titulo)y-=5;
  }
  cerrar();
  objetos[2]='<< /Type /Pages /Count '+paginas.length+' /Kids ['+paginas.map(i=>i+' 0 R').join(' ')+'] >>';
  const partes=[],offsets=[];
  let pos=0;
  function sumar(s){partes.push(Uint8Array.from(s,c=>c.charCodeAt(0)));pos+=s.length;}
  sumar('%PDF-1.4\n%âãÏÓ\n');
  for(let i=1;i<objetos.length;i++){
    offsets.push(String(pos).padStart(10,'0')+' 00000 n \n');
    sumar(i+' 0 obj\n'+objetos[i]+'\nendobj\n');
  }
  sumar('xref\n0 '+objetos.length+'\n0000000000 65535 f \n'+offsets.join('')+
    'trailer\n<< /Size '+objetos.length+' /Root 1 0 R >>\nstartxref\n'+pos+'\n%%EOF\n');
  return new Blob(partes,{type:'application/pdf'});
}

export function crearDocumento(texto,extension){
  const datos=filas(texto);
  if(!datos.length||datos.length>5000)throw new Error('Revisa el tamaño del documento');
  return ({pdf,docx:word,xlsx:excel})[extension](datos);
}

export function descargar(texto,nombre,extension){
  const url=URL.createObjectURL(crearDocumento(texto,extension));
  const a=document.createElement('a');
  a.href=url;
  a.download=(nombre.replace(/[^\p{L}\p{N} _-]/gu,'').trim().slice(0,70)||'Lumina Pro')+'.'+extension;
  document.body.append(a);
  a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
