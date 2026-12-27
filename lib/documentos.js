import { Readable } from 'node:stream';
import { createRequire } from 'node:module';
import { Problema } from './db.js';
const require = createRequire(import.meta.url);
const JSZip = require('jszip');
const sax = require('sax');
const MAX_ARCHIVO = 3_000_000;
const MAX_TEXTO = 120_000;
const tipos = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  webp: 'image/webp', gif: 'image/gif'
};
const textos = ['txt','md','csv','json','js','html','css','py','ts','xml','sql'];
const grande = () => new Problema(413, 'El archivo es muy extenso. Prueba con menos páginas o filas.');

// Solo se leen las partes de texto necesarias. No se ejecutan macros, fórmulas ni vínculos.
async function lectorOffice(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  let restantes = 12_000_000;
  if (Object.keys(zip.files).length > 2000) throw grande();
  return async (ruta, eventos, opcional = false) => {
    const archivo = zip.file(ruta);
    if (!archivo) {
      if (opcional) return;
      throw new Error('Falta contenido');
    }
    const parser = sax.parser(true, { strictEntities: true });
    parser.ondoctype = () => { throw new Error('DTD no permitido'); };
    parser.onopentag = n => eventos.abrir?.(n.name.split(':').pop(), n.attributes);
    parser.onclosetag = n => eventos.cerrar?.(n.split(':').pop());
    parser.ontext = parser.oncdata = text => eventos.texto?.(text);
    const stream = new Readable().wrap(archivo.nodeStream('nodebuffer'));
    const decoder = new TextDecoder();
    for await (const chunk of stream) {
      restantes -= chunk.length;
      if (restantes < 0) throw grande();
      parser.write(decoder.decode(chunk, {stream:true}));
    }
    parser.write(decoder.decode()).close();
  };
}

export async function extraerOffice(bytes, extension) {
  try {
    const leer = await lectorOffice(bytes);
    let salida = '';
    function añadir(s) {
      if (salida.length + s.length > MAX_TEXTO) throw grande();
      salida += s;
    }
    if (extension === 'docx') {
      let activo = false;
      await leer('word/document.xml', {
        abrir(n) {
          if (n === 't') activo = true;
          if (n === 'br') añadir('\n');
          if (n === 'tab') añadir('\t');
        },
        texto(v) { if (activo) añadir(v); },
        cerrar(n) {
          if (n === 't') activo = false;
          if (n === 'p' || n === 'tr') añadir('\n');
          if (n === 'tc') añadir('\t');
        }
      });
    } else {
      const hojas = [], rutas = new Map(), compartidas = [];
      await leer('xl/workbook.xml', {
        abrir(n,a) { if (n === 'sheet') hojas.push([a.name,a['r:id']]); }
      });
      if (hojas.length > 40) throw grande();
      await leer('xl/_rels/workbook.xml.rels', {
        abrir(n,a) {
          if (n === 'Relationship' && a.TargetMode !== 'External') {
            const ruta = a.Target?.replace(/^\/?xl\//, '');
            if (/^worksheets\/[\w.-]+\.xml$/.test(ruta)) rutas.set(a.Id,'xl/'+ruta);
          }
        }
      });
      let dato = '', activo = false;
      await leer('xl/sharedStrings.xml', {
        abrir(n) { if (n === 'si') dato = ''; if (n === 't') activo = true; },
        texto(v) { if (activo) dato += v; },
        cerrar(n) { if (n === 't') activo = false; if (n === 'si') compartidas.push(dato); }
      }, true);
      for (const [nombre,id] of hojas) {
        if (!rutas.has(id)) continue;
        añadir('\nHoja ' + nombre + '\n');
        let celda, campo, formula;
        await leer(rutas.get(id), {
          abrir(n,a) {
            if (n === 'c') { celda = a; dato = ''; formula = ''; }
            if (['v','t','f'].includes(n)) campo = n;
          },
          texto(v) {
            if (campo === 'f') formula += v;
            else if (campo) dato += v;
          },
          cerrar(n) {
            if (campo === n) campo = null;
            if (n === 'c' && celda) {
              const v = celda.t === 's' ? compartidas[Number(dato)] : dato;
              if (v || formula) añadir((celda.r || '') + ': ' + (v || '') + (formula ? ' (=' + formula + ')' : '') + '\t');
              celda = null;
            }
            if (n === 'row') añadir('\n');
          }
        });
      }
    }
    if (!salida.trim()) throw new Problema(422,'El documento no contiene texto o celdas legibles. Prueba en PDF.');
    return salida.trim();
  } catch (err) {
    if (err instanceof Problema) throw err;
    throw new Problema(422,'No se pudo leer el documento. Comprueba el formato y que no tenga contraseña.');
  }
}

export async function partesArchivo(archivo) {
  if (!archivo) return [];
  const nombre = String(archivo.nombre || '').replace(/[\r\n]/g, ' ').slice(0,220);
  const ext = nombre.split('.').pop().toLowerCase();
  const data = archivo.data;
  if (typeof data !== 'string' || !data || data.length > 4_000_000) throw grande();
  const bytes = Buffer.from(data,'base64');
  if (bytes.length > MAX_ARCHIVO || !bytes.length || bytes.toString('base64') !== data) {
    throw new Problema(400,'Archivo inválido.');
  }
  if (Object.hasOwn(tipos,ext)) {
    if (ext === 'pdf' && !bytes.subarray(0,1024).includes('%PDF-')) throw new Problema(422,'PDF inválido.');
    return [{ text: 'Archivo adjunto: ' + nombre }, { inlineData: { mimeType: tipos[ext], data } }];
  }
  let contenido;
  if (['docx','xlsx'].includes(ext)) contenido = await extraerOffice(bytes,ext);
  else if (textos.includes(ext)) contenido = bytes.toString('utf8');
  else throw new Problema(415,'Usa PDF, DOCX, XLSX, texto o una imagen compatible.');
  if (contenido.length > MAX_TEXTO) throw grande();
  if (!contenido.trim()) throw new Problema(422,'El documento está vacío.');
  return [{ text: `[Archivo: ${nombre}]\n${contenido}\n[Fin del archivo]` }];
}
