/* ============================================================
   build.mjs — data/ + work/ + index.html → dist/, la web tal cual se
   publica.        node build/build.mjs

   Cada página tiene su dirección de verdad (/, /about/, /contact/,
   /<slug>/) con su contenido escrito dentro (js/paginas.js, lo mismo que
   pinta la vista previa), su title, description, canonical y og:image. Al
   navegar, app.js cambia de página sin recargar: el dibujo del fondo sigue.

   Si algo está mal (una coma, un campo mal escrito, una foto que no está)
   para y dice qué, y no se publica nada: la web se queda como estaba.
   ============================================================ */

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargar } from '../js/datos.js';
import { esc, pagina, slugs, visibles } from '../js/paginas.js';
import { icono } from '../js/icono.js';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const OUT = join(ROOT, 'dist');
const at = (...p) => join(ROOT, ...p);
const fail = (msg) => { console.error(`\n✗ ${msg}\n\nNo se ha publicado nada: la web sigue como estaba.\n`); process.exit(1); };

/* ---------- leer y revisar ---------- */

// el disco, para js/datos.js. Los nombres se miran en la lista de la carpeta: en un
// Mac existsSync da por buena 2.WEBP al pedir 2.webp, y al publicar no estaría.
const listas = {};
const hay = (rel) => {
  const dir = dirname(rel);
  return (listas[dir] ??= existsSync(at(dir)) ? readdirSync(at(dir)) : []).includes(basename(rel));
};
const { site, about, projects, media, errores } = await cargar({ hay, lee: (rel) => hay(rel) ? readFileSync(at(rel), 'utf8') : null });
if (errores.length) fail(errores.join('\n✗ '));
const order = slugs(site);   // todos, también los ocultos
const used = {};   // la imagen quieta de cada número que se usa: "slug/3" → su .webp o su .poster.webp
for (const [key, h] of Object.entries(media)) {
  const [slug, n] = key.split('/');
  if (h.webp || h.poster) used[key] = at('work', slug, 'img', h.webp ? `${n}.webp` : `${n}.poster.webp`);
  // Cloudflare no publica un fichero de más de 25 MiB, y lo dice en su panel, no en el issue
  for (const ext of ['webp', 'webm']) {
    const rel = `work/${slug}/img/${n}.${ext}`;
    if (h[ext] && statSync(at(rel)).size > 25 * 1024 * 1024) errores.push(`${rel} pesa ${Math.round(statSync(at(rel)).size / 1048576)} MB, y no puede pasar de 25: sácalo más corto o más pequeño de videoToWeb, o súbelo a Vimeo y pon [[vimeo:ID]]`);
  }
}
for (const d of readdirSync(at('work'))) {
  if (existsSync(at('work', d, 'project.json')) && !projects[d]) console.warn(`⚠ work/${d} no está en data/site.json → lists: no se publica`);
}

/* Dónde se publica, según dónde se construye (JAMstack, patrones §5): en la
   Action de GitHub (nuestra copia), meowrhino.github.io/<repo>/ y sin
   indexar; en cualquier otro sitio (Cloudflare, en la copia de Anna), la
   raíz con el dominio de site.json → "url", y se indexa si lo hay. */
const github = process.env.GITHUB_ACTIONS === 'true';
const [owner, repo] = (process.env.GITHUB_REPOSITORY || '/').split('/');
const BASE = github ? `/${repo}` : '';
const SITE = github ? `https://${owner}.github.io${BASE}` : String(site.url || '').replace(/\/+$/, '');
const INDEX = !github && !!site.url;

/* ---------- las fotos, con sharp: medidas y la imagen al compartir ---------- */

if (errores.length) fail(errores.join('\n✗ '));
let sharp = null;
try { sharp = (await import('sharp')).default; } catch (e) {
  console.warn(`⚠ sin sharp (${e.code || e.message}): sin medidas de las fotos ni imagen al compartir. Se arregla con: npm ci`);
}
const huella = (f) => createHash('sha1').update(readFileSync(f)).digest('hex');
const sizes = {};
const ogs = new Map();
if (sharp) {
  for (const [key, file] of Object.entries(used)) {
    try {
      const m = await sharp(file).metadata();
      sizes[key] = [m.width, m.pageHeight || m.height];
    } catch { errores.push(`${file.slice(ROOT.length + 1)} no se puede abrir: está estropeada, vuelve a sacarla de imgToWeb`); }
  }
  if (errores.length) fail(errores.join('\n✗ '));
  for (const slug of order.filter((s) => projects[s].cover)) {
    const src = used[`${slug}/${projects[slug].cover}`];
    // vale mientras la foto sea la misma: su huella va al lado (por fecha no, que
    // el checkout de la Action las pone todas a hoy)
    const cached = at('.cache', 'og', `${slug}.jpg`), h = huella(src);
    try {
      if (!(existsSync(cached) && existsSync(`${cached}.sha1`) && readFileSync(`${cached}.sha1`, 'utf8') === h)) {
        mkdirSync(dirname(cached), { recursive: true });
        await sharp(src).resize(1200, 630, { fit: 'cover' }).flatten({ background: '#efede8' }).jpeg({ quality: 85, mozjpeg: true }).toFile(cached);
        writeFileSync(`${cached}.sha1`, h);
      }
      ogs.set(slug, cached);
    } catch (e) { console.warn(`⚠ work/${slug}: no sale la imagen al compartir (${e.message})`); }
  }
}

/* Cómo se publica cada foto o vídeo de img/: 3.webp sale como
   trossets-anna-carreras-3.webp (el nombre, para Google Imágenes) y con ?v=<huella>,
   para que al cambiarla por otra con el mismo número nadie vea la de antes. En el
   repo se queda el número. */
const marca = site.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
const nombre = (rel) => rel.replace(/^work\/([^/]+)\/img\/(?=\d+\.)/, (m, slug) => `${m}${slug}-${marca}-`);
const publicadas = {};   // la ruta en el repo → la publicada, con su ?v=
const publica = (rel) => (publicadas[rel] ??= `${nombre(rel)}?v=${huella(at(rel)).slice(0, 8)}`);

const ogUrl = (slug) => {
  if (!slug) return '';
  if (ogs.has(slug)) return `${SITE}/og/${slug}.jpg?v=${huella(ogs.get(slug)).slice(0, 8)}`;
  const f = used[`${slug}/${projects[slug].cover}`];
  return f ? `${SITE}/${publica(f.slice(ROOT.length + 1))}` : '';
};

/* ---------- las páginas ---------- */

const datos = { site, about, projects, sizes, media, publica };

/* ?v=<hash> a css/ y js/: tras publicar, nadie se queda con el CSS o el JS
   viejos junto al HTML nuevo (Pages los guarda 10 min, Cloudflare 1 h, por
   _headers). Uno para todos, porque los módulos se importan entre ellos. */
const hash = createHash('sha1');
for (const d of ['css', 'js']) for (const f of readdirSync(at(d)).sort()) hash.update(f).update(readFileSync(at(d, f)));
const V = `?v=${hash.digest('hex').slice(0, 8)}`;
// lo que la web construida no usa: revisar y pintar ya lo ha hecho el build
const SOLO_PREVIA = ['previa.js', 'datos.js', 'paginas.js', 'validar.js'];
const WEB = readdirSync(at('js')).filter((f) => f.endsWith('.js') && !SOLO_PREVIA.includes(f));
const TEMPLATE = readFileSync(at('index.html'), 'utf8');
function swap(html, find, replace) {
  if (!find.test(html)) fail(`no encuentro ${find} en index.html: el build lo necesita para escribir las páginas.`);
  return html.replace(find, replace);
}
const cut = (s) => (s.length <= 160 ? s : s.slice(0, 157).trimEnd() + '…');

function page(ruta, { robots } = {}) {
  const p = pagina(ruta, datos);
  const url = `${SITE}/${ruta ? encodeURIComponent(ruta) + '/' : ''}`;
  const nav = p.page === 'about' || p.page === 'contact' ? p.page : 'work';
  let html = TEMPLATE;
  html = swap(html, /<html lang="en">/, '<html lang="en" data-built>');
  html = swap(html, /(<meta charset="utf-8">)/, `$1\n<base href="${BASE}/">`);
  html = swap(html, /(href="css\/style\.css)(")/, `$1${V}$2`);
  html = swap(html, /(src="js\/app\.js)(")/, `$1${V}$2`);
  // los módulos que importa app.js, pedidos ya: si no, el navegador los descubre de uno en uno
  html = swap(html, /(?=<\/head>)/, WEB.map((f) => `<link rel="modulepreload" href="js/${f}${V}">\n`).join(''));
  html = swap(html, /<title>[^<]*<\/title>/, `<title>${esc(p.title)}</title>`);
  for (const [re, v] of [
    [/(<meta name="description" content=")[^"]*(")/, cut(p.description)],
    [/(<meta name="robots" content=")[^"]*(")/, robots || (INDEX && !p.oculto ? 'index,follow' : 'noindex')],
    [/(<link rel="canonical" href=")[^"]*(")/, url],
    [/(<meta property="og:url" content=")[^"]*(")/, url],
    [/(<meta property="og:title" content=")[^"]*(")/, p.title],
    [/(<meta property="og:description" content=")[^"]*(")/, cut(p.description)],
    [/(<meta property="og:image" content=")[^"]*(")/, ogUrl(p.page === 'project' ? ruta : visibles(site).find((s) => projects[s].cover))],
    [/(<p class="site-tagline">)[^<]*(<)/, site.description],
  ]) html = swap(html, re, (_, a, b) => `${a}${esc(v)}${b}`);
  html = swap(html, new RegExp(`(data-nav="${nav}")`), '$1 aria-current="page"');
  html = swap(html, /<body>/, `<body data-page="${p.page}">`);
  return swap(html, /<main id="app" tabindex="-1"><\/main>/, () => `<main id="app" tabindex="-1">${p.html}</main>`);
}

/* ---------- escribir dist/ ---------- */

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const f of ['css', 'js', 'fonts', '_headers']) cpSync(at(f), join(OUT, f), { recursive: true, filter: (x) => !['.DS_Store', ...SOLO_PREVIA].includes(basename(x)) });
for (const f of WEB) {
  const js = join(OUT, 'js', f);
  writeFileSync(js, readFileSync(js, 'utf8').replace(/(from\s+'\.\/[\w-]+\.js)'/g, `$1${V}'`));
}
mkdirSync(join(OUT, 'og'), { recursive: true });
for (const [slug, cached] of ogs) cpSync(cached, join(OUT, 'og', `${slug}.jpg`));

const rutas = ['', 'about', 'contact', ...order];
for (const ruta of rutas) {
  mkdirSync(join(OUT, ruta), { recursive: true });
  writeFileSync(join(OUT, ruta, 'index.html'), page(ruta));
}
// las fotos y los vídeos que salen en alguna página, y ninguno más
for (const rel of Object.keys(publicadas)) cpSync(at(rel), join(OUT, nombre(rel)), { recursive: true });
// una dirección que no existe: 404, con todos los proyectos para seguir
writeFileSync(join(OUT, '404.html'), page('', { robots: 'noindex' }));
// las direcciones, y de cada proyecto sus fotos, para Google Imágenes
const fotos = (slug) => Object.keys(used).filter((k) => k.startsWith(`${slug}/`))
  .map((k) => `<image:image><image:loc>${SITE}/${publica(used[k].slice(ROOT.length + 1))}</image:loc></image:image>`).join('');
writeFileSync(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${rutas.filter((r) => !order.includes(r) || visibles(site).includes(r)).map((r) => `  <url><loc>${SITE}/${r ? encodeURIComponent(r) + '/' : ''}</loc>${fotos(r)}</url>`).join('\n')}
</urlset>
`);
writeFileSync(join(OUT, 'robots.txt'), INDEX ? `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n');
writeFileSync(join(OUT, '.nojekyll'), '');
// El icono quieto, el de la portada (en la pestaña lo cambia fondo.js por el vivo)
const ico = icono('anna carreras', 1, 0).svg(0);
writeFileSync(join(OUT, 'favicon.svg'), ico);
if (sharp) await sharp(Buffer.from(ico), { density: 216 }).resize(180, 180).png().toFile(join(OUT, 'apple-touch-icon.png'))
  .catch((e) => console.warn(`⚠ sin apple-touch-icon.png (${e.message})`));

const ocultos = order.length - visibles(site).length;
console.log(`✓ dist/: work, about, contact y ${order.length} proyectos${ocultos ? ` (${ocultos} oculto${ocultos > 1 ? 's' : ''})` : ''}${INDEX ? ` · se indexa (${SITE})` : ' · sin indexar'}`);
