import { mkdir, cp, copyFile, rm } from 'node:fs/promises';
import { soloPiloto } from './lib/edicion.js';

// Solo se publican recursos del navegador. Vercel compila las funciones de api/ por separado.
await mkdir('dist', { recursive:true });
await cp('assets', 'dist/assets', { recursive:true });
if(soloPiloto) {
  // En esta edición el chat se entrega únicamente tras comprobar la cookie.
  await copyFile('piloto.html','dist/index.html');
  await rm('dist/admin.html',{force:true});
  await rm('dist/admin-manifest.webmanifest',{force:true});
  await rm('dist/assets/admin.js',{force:true});
  await rm('dist/assets/gestion.js',{force:true});
  await rm('dist/assets/metricas.js',{force:true});
} else {
  await copyFile('index.html', 'dist/index.html');
  await copyFile('admin.html', 'dist/admin.html');
  await copyFile('admin-manifest.webmanifest', 'dist/admin-manifest.webmanifest');
}
await copyFile('manifest.webmanifest','dist/manifest.webmanifest');
await copyFile('sw.js','dist/sw.js');

// Iconos para el inicio de Android/iOS (Lumina Pro y Lumina Admin), con espacio para las máscaras del sistema.
const { createRequire } = await import('node:module');
const sharp = createRequire(import.meta.url)('sharp');
for (const lado of [192,512]) {
  const icono = await sharp('assets/lumina.svg',{density:600}).resize(Math.floor(lado*0.79)).png().toBuffer();
  await sharp({create:{width:lado,height:lado,channels:3,background:'#090c14'}})
    .composite([{input:icono,gravity:'center'}]).png().toFile('dist/assets/icon-'+lado+'.png');
  if (!soloPiloto) {
    const adminIcono = await sharp('assets/admin-icon.svg',{density:600}).resize(Math.floor(lado*0.84)).png().toBuffer();
    await sharp({create:{width:lado,height:lado,channels:3,background:'#090c14'}})
      .composite([{input:adminIcono,gravity:'center'}]).png().toFile('dist/assets/admin-icon-'+lado+'.png');
  }
}

// Solo publicar el contacto expresamente elegido para este entorno.
const soporte = process.env.LUMINA_SOPORTE || '';
if (!soloPiloto && /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(soporte)) {
  const { readFile, writeFile } = await import('node:fs/promises');
  const html = await readFile('index.html','utf8');
  await writeFile('dist/index.html',html.replace('</head>', '  <meta name="lumina-soporte" content="'+soporte+'">\n</head>'));
}
