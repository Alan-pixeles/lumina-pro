// Resaltador de sintaxis profesional estilo VS Code + logos oficiales de lenguajes.
// Construye nodos DOM puros (sin innerHTML sobre código del usuario/IA -> 100% libre de XSS).

const NS = 'http://www.w3.org/2000/svg';

const CATALOGO = {
  html:       { nombre: 'HTML5',      ext: 'html', color: '#E34F26', modo: 'html',  badge: '5',   tipo: 'shield' },
  htm:        { alias: 'html' },
  css:        { nombre: 'CSS3',       ext: 'css',  color: '#1572B6', modo: 'css',   badge: '3',   tipo: 'shield' },
  scss:       { nombre: 'SCSS',       ext: 'scss', color: '#CD6799', modo: 'css',   badge: 'S',   tipo: 'pill' },
  sass:       { nombre: 'Sass',       ext: 'sass', color: '#CD6799', modo: 'css',   badge: 'S',   tipo: 'pill' },
  less:       { nombre: 'Less',       ext: 'less', color: '#1D365D', modo: 'css',   badge: '{}',  tipo: 'pill' },
  javascript: { nombre: 'JavaScript', ext: 'js',   color: '#F7DF1E', texto: '#111', modo: 'code', badge: 'JS', tipo: 'square' },
  js:         { alias: 'javascript' },
  mjs:        { alias: 'javascript' },
  cjs:        { alias: 'javascript' },
  typescript: { nombre: 'TypeScript', ext: 'ts',   color: '#3178C6', modo: 'code',  badge: 'TS',  tipo: 'square' },
  ts:         { alias: 'typescript' },
  jsx:        { nombre: 'React JSX',  ext: 'jsx',  color: '#61DAFB', modo: 'code',  tipo: 'react' },
  tsx:        { nombre: 'React TSX',  ext: 'tsx',  color: '#61DAFB', modo: 'code',  tipo: 'react' },
  react:      { alias: 'jsx' },
  python:     { nombre: 'Python',     ext: 'py',   color: '#3776AB', modo: 'code',  tipo: 'python' },
  py:         { alias: 'python' },
  java:       { nombre: 'Java',       ext: 'java', color: '#ED8B00', modo: 'code',  tipo: 'java' },
  c:          { nombre: 'C',          ext: 'c',    color: '#A8B9CC', texto: '#111', modo: 'code', badge: 'C', tipo: 'hex' },
  cpp:        { nombre: 'C++',        ext: 'cpp',  color: '#00599C', modo: 'code',  badge: 'C++', tipo: 'hex' },
  'c++':      { alias: 'cpp' },
  cc:         { alias: 'cpp' },
  csharp:     { nombre: 'C#',         ext: 'cs',   color: '#9B4F96', modo: 'code',  badge: 'C#',  tipo: 'hex' },
  cs:         { alias: 'csharp' },
  'c#':       { alias: 'csharp' },
  go:         { nombre: 'Go',         ext: 'go',   color: '#00ADD8', modo: 'code',  badge: 'GO',  tipo: 'pill' },
  golang:     { alias: 'go' },
  rust:       { nombre: 'Rust',       ext: 'rs',   color: '#DEA584', texto: '#111', modo: 'code', badge: 'RS', tipo: 'gear' },
  rs:         { alias: 'rust' },
  php:        { nombre: 'PHP',        ext: 'php',  color: '#777BB4', modo: 'code',  badge: 'php', tipo: 'oval' },
  ruby:       { nombre: 'Ruby',       ext: 'rb',   color: '#CC342D', modo: 'code',  tipo: 'ruby' },
  rb:         { alias: 'ruby' },
  swift:      { nombre: 'Swift',      ext: 'swift',color: '#F05138', modo: 'code',  badge: 'SW',  tipo: 'pill' },
  kotlin:     { nombre: 'Kotlin',     ext: 'kt',   color: '#7F52FF', modo: 'code',  tipo: 'kotlin' },
  kt:         { alias: 'kotlin' },
  dart:       { nombre: 'Dart',       ext: 'dart', color: '#0175C2', modo: 'code',  badge: 'DT',  tipo: 'diamond' },
  flutter:    { alias: 'dart' },
  sql:        { nombre: 'SQL',        ext: 'sql',  color: '#336791', modo: 'sql',   tipo: 'db' },
  mysql:      { nombre: 'MySQL',      ext: 'sql',  color: '#4479A1', modo: 'sql',   tipo: 'db' },
  postgresql: { nombre: 'PostgreSQL', ext: 'sql',  color: '#336791', modo: 'sql',   tipo: 'db' },
  postgres:   { alias: 'postgresql' },
  sqlite:     { nombre: 'SQLite',     ext: 'sql',  color: '#0F80CC', modo: 'sql',   tipo: 'db' },
  bash:       { nombre: 'Bash',       ext: 'sh',   color: '#4EAA25', modo: 'shell', tipo: 'term' },
  sh:         { alias: 'bash' },
  shell:      { alias: 'bash' },
  zsh:        { alias: 'bash' },
  powershell: { nombre: 'PowerShell', ext: 'ps1',  color: '#5391FE', modo: 'shell', tipo: 'term' },
  ps1:        { alias: 'powershell' },
  json:       { nombre: 'JSON',       ext: 'json', color: '#F59E0B', texto: '#111', modo: 'json', badge: '{}', tipo: 'square' },
  jsonc:      { alias: 'json' },
  yaml:       { nombre: 'YAML',       ext: 'yml',  color: '#CB171E', modo: 'yaml',  badge: 'YML', tipo: 'pill' },
  yml:        { alias: 'yaml' },
  toml:       { nombre: 'TOML',       ext: 'toml', color: '#9C4221', modo: 'yaml',  badge: 'TML', tipo: 'pill' },
  xml:        { nombre: 'XML',        ext: 'xml',  color: '#F16529', modo: 'html',  badge: '</>', tipo: 'pill' },
  svg:        { nombre: 'SVG',        ext: 'svg',  color: '#FFB13B', texto: '#111', modo: 'html', badge: 'SVG', tipo: 'diamond' },
  markdown:   { nombre: 'Markdown',   ext: 'md',   color: '#38BDF8', texto: '#0b1020', modo: 'yaml', badge: 'MD', tipo: 'square' },
  md:         { alias: 'markdown' },
  vue:        { nombre: 'Vue',        ext: 'vue',  color: '#42B883', modo: 'html',  tipo: 'vue' },
  svelte:     { nombre: 'Svelte',     ext: 'svelte', color: '#FF3E00', modo: 'html', badge: 'SV', tipo: 'pill' },
  dockerfile: { nombre: 'Docker',     ext: 'dockerfile', color: '#2496ED', modo: 'shell', badge: 'DK', tipo: 'square' },
  docker:     { alias: 'dockerfile' },
  graphql:    { nombre: 'GraphQL',    ext: 'graphql', color: '#E10098', modo: 'code', badge: 'GQL', tipo: 'hex' },
  gql:        { alias: 'graphql' },
  lua:        { nombre: 'Lua',        ext: 'lua',  color: '#2C2D72', modo: 'code',  badge: 'LUA', tipo: 'oval' },
  r:          { nombre: 'R',          ext: 'r',    color: '#276DC3', modo: 'code',  badge: 'R',   tipo: 'oval' },
  solidity:   { nombre: 'Solidity',   ext: 'sol',  color: '#6366F1', modo: 'code',  badge: 'SOL', tipo: 'diamond' },
  sol:        { alias: 'solidity' },
  scala:      { nombre: 'Scala',      ext: 'scala',color: '#DC322F', modo: 'code',  badge: 'SC',  tipo: 'pill' },
  elixir:     { nombre: 'Elixir',     ext: 'ex',   color: '#6E4A7E', modo: 'code',  badge: 'EX',  tipo: 'diamond' },
  perl:       { nombre: 'Perl',       ext: 'pl',   color: '#39457E', modo: 'code',  badge: 'PL',  tipo: 'oval' },
  haskell:    { nombre: 'Haskell',    ext: 'hs',   color: '#5D4F85', modo: 'code',  badge: 'HS',  tipo: 'pill' },
  latex:      { nombre: 'LaTeX',      ext: 'tex',  color: '#008080', modo: 'yaml',  badge: 'TeX', tipo: 'square' },
  tex:        { alias: 'latex' },
};

const PALETA_AUTO = ['#60a5fa', '#a78bfa', '#34d399', '#f59e0b', '#f472b6', '#38bdf8', '#fb7185'];

export function infoLenguaje(lenguaje = '', codigo = '') {
  let clave = String(lenguaje || '').trim().toLowerCase().replace(/^language-/, '');
  if (!clave && /^\s*<(!doctype html|html|svg)/i.test(codigo)) clave = 'html';
  const entry = CATALOGO[clave];
  if (entry?.alias) return CATALOGO[entry.alias];
  if (entry) return entry;
  const limpio = clave.replace(/[^a-z0-9+#.-]/g, '');
  if (!limpio) {
    return { nombre: 'Código', ext: 'txt', color: '#818cf8', modo: 'code', badge: '</>', tipo: 'square' };
  }
  let h = 0;
  for (const ch of limpio) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return {
    nombre: limpio.toUpperCase(),
    ext: limpio.replace(/[^a-z0-9]/g, '').slice(0, 8) || 'txt',
    color: PALETA_AUTO[h % PALETA_AUTO.length],
    modo: 'code',
    badge: limpio.slice(0, 3).toUpperCase(),
    tipo: 'square',
  };
}

function svgEl(tag, attrs = {}) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}

function textoLogo(texto, fill = '#ffffff', size = 10, y = 15.5) {
  const t = svgEl('text', {
    x: 12,
    y,
    'text-anchor': 'middle',
    fill,
    'font-size': size,
    'font-weight': '800',
    'font-family': 'Inter,system-ui,sans-serif',
    'letter-spacing': '-0.3',
  });
  t.textContent = texto;
  return t;
}

// Dibuja un logo oficial estilizado en SVG vectorial limpio para el lenguaje.
export function crearLogoLenguaje(info) {
  const svg = svgEl('svg', { viewBox: '0 0 24 24', class: 'lang-logo', 'aria-hidden': 'true' });
  const c = info.color || '#818cf8';
  const txt = info.texto || '#ffffff';

  switch (info.tipo) {
    case 'shield':
      svg.append(
        svgEl('path', { d: 'M3 2l1.6 17.6L12 22l7.4-2.4L21 2H3z', fill: c }),
        svgEl('path', { d: 'M12 4v15.8l5.8-1.9L19.1 4H12z', fill: '#ffffff', opacity: '0.16' }),
        textoLogo(info.badge || '', '#ffffff', 12, 16)
      );
      break;
    case 'python':
      svg.append(
        svgEl('path', { d: 'M11.9 2C7.4 2 7.8 4 7.8 4v2.1h4.3v.7H6.1S3 6.5 3 11.1s2.7 4.4 2.7 4.4h1.6v-2.1s-.1-2.7 2.6-2.7h4.5s2.5 0 2.5-2.4V4.5S17.3 2 11.9 2zm-2.4 1.5a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8z', fill: '#3776AB' }),
        svgEl('path', { d: 'M12.1 22c4.5 0 4.1-2 4.1-2v-2.1h-4.3v-.7h6s3.1.3 3.1-4.3-2.7-4.4-2.7-4.4h-1.6v2.1s.1 2.7-2.6 2.7H9.6s-2.5 0-2.5 2.4v3.8S6.7 22 12.1 22zm2.4-1.5a.9.9 0 1 1 0-1.8.9.9 0 0 1 0 1.8z', fill: '#FFD43B' })
      );
      break;
    case 'react':
      svg.append(
        svgEl('circle', { cx: 12, cy: 12, r: 2.2, fill: '#61DAFB' }),
        svgEl('ellipse', { cx: 12, cy: 12, rx: 9.5, ry: 3.8, fill: 'none', stroke: '#61DAFB', 'stroke-width': 1.5 }),
        svgEl('ellipse', { cx: 12, cy: 12, rx: 9.5, ry: 3.8, fill: 'none', stroke: '#61DAFB', 'stroke-width': 1.5, transform: 'rotate(60 12 12)' }),
        svgEl('ellipse', { cx: 12, cy: 12, rx: 9.5, ry: 3.8, fill: 'none', stroke: '#61DAFB', 'stroke-width': 1.5, transform: 'rotate(120 12 12)' })
      );
      break;
    case 'java':
      svg.append(
        svgEl('rect', { x: 2, y: 2, width: 20, height: 20, rx: 5, fill: '#221810', stroke: '#ED8B00', 'stroke-width': 1.2 }),
        svgEl('path', { d: 'M7 11h8v4a3 3 0 0 1-3 3h-2a3 3 0 0 1-3-3v-4z', fill: '#ED8B00' }),
        svgEl('path', { d: 'M15 12h1.5a1.5 1.5 0 0 1 0 3H15', fill: 'none', stroke: '#ED8B00', 'stroke-width': 1.5 }),
        svgEl('path', { d: 'M9.5 6.5c0 1.2 1.2 1.2 1.2 2.4M12.8 6c0 1.2 1.2 1.2 1.2 2.4', fill: 'none', stroke: '#5382A1', 'stroke-width': 1.4, 'stroke-linecap': 'round' })
      );
      break;
    case 'ruby':
      svg.append(
        svgEl('polygon', { points: '12,2 21,8 17,21 7,21 3,8', fill: '#CC342D' }),
        svgEl('polygon', { points: '12,2 17,8 12,19 7,8', fill: '#ffffff', opacity: '0.2' })
      );
      break;
    case 'kotlin':
      svg.append(
        svgEl('polygon', { points: '3,3 21,3 12,12 21,21 3,21', fill: '#7F52FF' }),
        svgEl('polygon', { points: '3,3 12,3 3,12', fill: '#E44857' }),
        svgEl('polygon', { points: '12,12 21,3 21,11', fill: '#F88909', opacity: '0.75' })
      );
      break;
    case 'vue':
      svg.append(
        svgEl('polygon', { points: '2,4 22,4 12,21', fill: '#42B883' }),
        svgEl('polygon', { points: '6,4 18,4 12,14.5', fill: '#35495E' })
      );
      break;
    case 'db':
      svg.append(
        svgEl('ellipse', { cx: 12, cy: 6.2, rx: 7.5, ry: 3, fill: c }),
        svgEl('path', { d: 'M4.5 6.2v11.6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V6.2', fill: c, opacity: '0.82' }),
        svgEl('ellipse', { cx: 12, cy: 12, rx: 7.5, ry: 2.5, fill: 'none', stroke: '#ffffff', 'stroke-width': 1.1, opacity: '0.5' }),
        svgEl('ellipse', { cx: 12, cy: 6.2, rx: 7.5, ry: 3, fill: '#ffffff', opacity: '0.22' })
      );
      break;
    case 'term':
      svg.append(
        svgEl('rect', { x: 2, y: 3, width: 20, height: 18, rx: 4, fill: '#111827', stroke: c, 'stroke-width': 1.5 }),
        svgEl('path', { d: 'M6.5 9.5L10 12l-3.5 2.5M12 15h5', fill: 'none', stroke: c, 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })
      );
      break;
    case 'hex':
      svg.append(
        svgEl('polygon', { points: '12,2 21,7 21,17 12,22 3,17 3,7', fill: c }),
        textoLogo(info.badge || '', txt, (info.badge || '').length > 2 ? 8 : 10, 15.2)
      );
      break;
    case 'oval':
      svg.append(
        svgEl('ellipse', { cx: 12, cy: 12, rx: 10.5, ry: 7.2, fill: c }),
        textoLogo(info.badge || '', txt, 8.2, 14.8)
      );
      break;
    case 'diamond':
      svg.append(
        svgEl('polygon', { points: '12,2 22,12 12,22 2,12', fill: c }),
        textoLogo(info.badge || '', txt, 7.6, 14.8)
      );
      break;
    case 'gear':
      svg.append(
        svgEl('circle', { cx: 12, cy: 12, r: 9.2, fill: c }),
        svgEl('circle', { cx: 12, cy: 12, r: 7.2, fill: 'none', stroke: '#111', 'stroke-width': 1.2, 'stroke-dasharray': '2.2 1.6', opacity: '0.45' }),
        textoLogo(info.badge || '', txt, 8.8, 15)
      );
      break;
    default:
      svg.append(
        svgEl('rect', { x: 2, y: 2, width: 20, height: 20, rx: 5, fill: c }),
        textoLogo(info.badge || '', txt, (info.badge || '').length > 2 ? 7.6 : 9.8, 15.5)
      );
      break;
  }
  return svg;
}

// --- Tokenizadores seguros por familia de lenguajes (VS Code Dark+ / One Dark Pro) ---

const PALABRAS_CLAVE = new Set([
  'abstract','and','as','async','await','begin','break','case','catch','class','const','continue',
  'debugger','def','default','defer','del','delete','do','elif','else','elsif','end','enum','except',
  'export','extends','extern','final','finally','fn','for','from','fun','func','function','global',
  'go','goto','if','impl','implements','import','in','include','inline','instanceof','interface','is',
  'lambda','let','loop','match','mod','module','move','mut','namespace','new','nonlocal','not','of',
  'or','override','package','pass','private','protected','pub','public','raise','readonly','ref',
  'require','return','sealed','static','struct','super','switch','template','then','throw','throws',
  'trait','try','type','typedef','typeof','union','unless','unsafe','until','use','using','val','var',
  'virtual','void','volatile','when','where','while','with','yield',
  'int','float','double','char','bool','boolean','byte','short','long','string','str','number',
  'object','any','unknown','never','usize','isize','i32','i64','u32','u64','f32','f64'
]);

const CONSTANTES = new Set([
  'true','false','null','nil','none','undefined','nan','infinity','this','self','true','false','None','True','False'
]);

const SQL_KEYWORDS = new Set([
  'select','from','where','insert','into','values','update','set','delete','create','table','drop',
  'alter','add','column','index','view','join','inner','left','right','full','outer','on','as',
  'group','by','order','asc','desc','having','limit','offset','distinct','union','all','and','or',
  'not','in','is','null','like','ilike','between','exists','case','when','then','else','end',
  'primary','key','foreign','references','unique','default','check','constraint','not','varchar',
  'integer','int','bigint','text','boolean','date','timestamp','decimal','numeric','float','serial'
]);

function tokenizar(texto, modo) {
  const tokens = [];
  const push = (tipo, valor) => { if (valor) tokens.push([tipo, valor]); };

  if (modo === 'css') {
    const rx = /(\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(@[a-zA-Z-]+)|(#[0-9a-fA-F]{3,8}\b)|(\b\d+(?:\.\d+)?(?:px|rem|em|vh|vw|dvh|%|s|ms|deg|fr)?\b)|([a-zA-Z-]+(?=\s*:))|([.#][a-zA-Z_-][\w-]*)|(\b[a-zA-Z-]+(?=\())|([{}();:,])/g;
    let pos = 0;
    for (const m of texto.matchAll(rx)) {
      if (m.index > pos) push('', texto.slice(pos, m.index));
      if (m[1]) push('com', m[1]);
      else if (m[2]) push('str', m[2]);
      else if (m[3]) push('kw', m[3]);
      else if (m[4] || m[5]) push('num', m[0]);
      else if (m[6]) push('prop', m[6]);
      else if (m[7]) push('cls', m[7]);
      else if (m[8]) push('fn', m[8]);
      else push('punc', m[9]);
      pos = m.index + m[0].length;
    }
    if (pos < texto.length) push('', texto.slice(pos));
    return tokens;
  }

  if (modo === 'html') {
    // Resalta bloques internos <style> como CSS y <script> como JavaScript
    const rxBloque = /(<style\b[^>]*>)([\s\S]*?)(<\/style>)|(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi;
    let pos = 0;
    const tokenizarHtmlPuro = (frag) => {
      const rx = /(<!--[\s\S]*?-->)|(<!DOCTYPE[^>]*>)|(<\/?[a-zA-Z][\w:-]*)|(\/?>)|([a-zA-Z_:][\w:.-]*(?=\s*=))|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/gi;
      let p = 0;
      for (const m of frag.matchAll(rx)) {
        if (m.index > p) push('', frag.slice(p, m.index));
        if (m[1]) push('com', m[1]);
        else if (m[2]) push('kw', m[2]);
        else if (m[3]) push('tag', m[3]);
        else if (m[4]) push('punc', m[4]);
        else if (m[5]) push('attr', m[5]);
        else if (m[6]) push('str', m[6]);
        p = m.index + m[0].length;
      }
      if (p < frag.length) push('', frag.slice(p));
    };
    for (const m of texto.matchAll(rxBloque)) {
      if (m.index > pos) tokenizarHtmlPuro(texto.slice(pos, m.index));
      if (m[1]) {
        tokenizarHtmlPuro(m[1]);
        tokens.push(...tokenizar(m[2], 'css'));
        tokenizarHtmlPuro(m[3]);
      } else {
        tokenizarHtmlPuro(m[4]);
        tokens.push(...tokenizar(m[5], 'code'));
        tokenizarHtmlPuro(m[6]);
      }
      pos = m.index + m[0].length;
    }
    if (pos < texto.length) tokenizarHtmlPuro(texto.slice(pos));
    return tokens;
  }

  if (modo === 'json') {
    const rx = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([{}[\],:])/g;
    let pos = 0;
    for (const m of texto.matchAll(rx)) {
      if (m.index > pos) push('', texto.slice(pos, m.index));
      if (m[1] && m[2]) { push('prop', m[1]); push('punc', m[2]); }
      else if (m[1]) push('str', m[1]);
      else if (m[3]) push('kw', m[3]);
      else if (m[4]) push('num', m[4]);
      else push('punc', m[5]);
      pos = m.index + m[0].length;
    }
    if (pos < texto.length) push('', texto.slice(pos));
    return tokens;
  }

  if (modo === 'sql') {
    const rx = /(--[^\n]*|\/\*[\s\S]*?\*\/)|('(?:''|\\.|[^'])*'|"(?:\\.|[^"])*")|(\b\d+(?:\.\d+)?\b)|(\b[a-zA-Z_][\w]*\b)(?=\s*\()|(\b[a-zA-Z_][\w]*\b)/g;
    let pos = 0;
    for (const m of texto.matchAll(rx)) {
      if (m.index > pos) push('', texto.slice(pos, m.index));
      if (m[1]) push('com', m[1]);
      else if (m[2]) push('str', m[2]);
      else if (m[3]) push('num', m[3]);
      else if (m[4]) push(SQL_KEYWORDS.has(m[4].toLowerCase()) ? 'kw' : 'fn', m[4]);
      else if (m[5]) push(SQL_KEYWORDS.has(m[5].toLowerCase()) ? 'kw' : '', m[5]);
      pos = m.index + m[0].length;
    }
    if (pos < texto.length) push('', texto.slice(pos));
    return tokens;
  }

  if (modo === 'shell') {
    const rx = /(#[^\n]*)|("(?:\\.|[^"\\])*"|'[^']*')|(\$\{?[a-zA-Z_]\w*\}?)|(--?[a-zA-Z][\w-]*)|(\b(?:sudo|npm|npx|node|python3?|pip|git|docker|curl|echo|cd|ls|mkdir|rm|cp|mv|cat|grep|rg|chmod|export|if|then|else|fi|for|do|done|while|case|esac|FROM|RUN|COPY|WORKDIR|EXPOSE|CMD|ENV|ARG)\b)|(\b\d+\b)/g;
    let pos = 0;
    for (const m of texto.matchAll(rx)) {
      if (m.index > pos) push('', texto.slice(pos, m.index));
      if (m[1]) push('com', m[1]);
      else if (m[2]) push('str', m[2]);
      else if (m[3]) push('prop', m[3]);
      else if (m[4]) push('attr', m[4]);
      else if (m[5]) push('kw', m[5]);
      else if (m[6]) push('num', m[6]);
      pos = m.index + m[0].length;
    }
    if (pos < texto.length) push('', texto.slice(pos));
    return tokens;
  }

  if (modo === 'yaml') {
    const rx = /(#[^\n]*)|("(?:\\.|[^"\\])*"|'[^']*')|(^[\t ]*[a-zA-Z0-9_.-]+(?=\s*:))|(\b(?:true|false|null|yes|no)\b)|(\b\d+(?:\.\d+)?\b)/gm;
    let pos = 0;
    for (const m of texto.matchAll(rx)) {
      if (m.index > pos) push('', texto.slice(pos, m.index));
      if (m[1]) push('com', m[1]);
      else if (m[2]) push('str', m[2]);
      else if (m[3]) push('prop', m[3]);
      else if (m[4]) push('kw', m[4]);
      else if (m[5]) push('num', m[5]);
      pos = m.index + m[0].length;
    }
    if (pos < texto.length) push('', texto.slice(pos));
    return tokens;
  }

  // Modo universal para cualquier lenguaje de programación (JS, TS, Python, Java, C/C++/C#, Go, Rust, PHP, Swift, Kotlin, etc.)
  const rx = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(@[a-zA-Z_]\w*|\$[a-zA-Z_]\w*)|(\b0x[0-9a-fA-F]+\b|\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b)|(\b[a-zA-Z_]\w*\b)(?=\s*\()|(\b[a-zA-Z_]\w*\b)/g;
  let pos = 0;
  for (const m of texto.matchAll(rx)) {
    if (m.index > pos) push('', texto.slice(pos, m.index));
    if (m[1]) push('com', m[1]);
    else if (m[2]) push('str', m[2]);
    else if (m[3]) push('attr', m[3]);
    else if (m[4]) push('num', m[4]);
    else if (m[5]) {
      push(PALABRAS_CLAVE.has(m[5]) ? 'kw' : 'fn', m[5]);
    } else if (m[6]) {
      const w = m[6];
      if (PALABRAS_CLAVE.has(w)) push('kw', w);
      else if (CONSTANTES.has(w) || CONSTANTES.has(w.toLowerCase())) push('num', w);
      else if (/^[A-Z][a-zA-Z0-9_]*$/.test(w) && w.length > 1) push('cls', w);
      else push('', w);
    }
    pos = m.index + m[0].length;
  }
  if (pos < texto.length) push('', texto.slice(pos));
  return tokens;
}

// Renderiza código coloreado línea por línea con numeración estilo VS Code (sin usar innerHTML).
export function renderizarCodigoColoreado(destino, codigo, info) {
  const tokens = tokenizar(codigo, info.modo || 'code');
  const filas = [[]];
  for (const [tipo, valor] of tokens) {
    const partes = valor.split('\n');
    partes.forEach((trozo, idx) => {
      if (idx > 0) filas.push([]);
      if (trozo) filas[filas.length - 1].push([tipo, trozo]);
    });
  }

  const frag = document.createDocumentFragment();
  filas.forEach((linea, idx) => {
    const row = document.createElement('span');
    row.className = 'code-line';
    const num = document.createElement('span');
    num.className = 'code-ln';
    num.textContent = String(idx + 1);
    const body = document.createElement('span');
    body.className = 'code-tx';
    if (!linea.length) {
      body.textContent = ' ';
    } else {
      for (const [tipo, valor] of linea) {
        if (!tipo) {
          body.append(document.createTextNode(valor));
        } else {
          const sp = document.createElement('span');
          sp.className = 'tok-' + tipo;
          sp.textContent = valor;
          body.append(sp);
        }
      }
    }
    row.append(num, body);
    frag.append(row);
  });
  destino.replaceChildren(frag);
  return filas.length;
}

export function descargarArchivoCodigo(codigo, info) {
  const blob = new Blob([codigo], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `lumina-codigo.${info.ext || 'txt'}`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
