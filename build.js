import { mkdir, cp, copyFile } from 'node:fs/promises';

// Solo se publican recursos del navegador. Vercel compila las funciones de api/ por separado.
await mkdir('dist', { recursive:true });
await cp('assets', 'dist/assets', { recursive:true });
await copyFile('index.html', 'dist/index.html');
await copyFile('admin.html', 'dist/admin.html');
