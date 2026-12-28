// Lee data/ y work/<slug>/project.json, y lo revisa todo: el esquema de cada
// JSON, las marcas y los enlaces de los textos, y que cada foto esté. Lo usan
// el build (lee del disco) y la vista previa (lo pide al servidor), así que
// los dos dicen lo mismo. Devuelve los datos y los errores, en castellano.
//
// lee(ruta) → el texto del fichero, o null si no está
// hay(ruta) → si existe ese fichero
import { marca, numeros, RESERVADAS, slugs } from './paginas.js';
import { leerJSON, validar } from './validar.js';

const COMO = 'Fotos o vídeos en bucle: [[3]] o [[3 4 5]]; un vídeo con sonido: [[video:5]]; [[youtube:ID | título]] o [[vimeo:ID | título]], con el ID solo, no la dirección entera (youtube.com/watch?v=ID, vimeo.com/ID). Va en un párrafo aparte';

// Una marca [[…]] entera y bien escrita.
const marcaBien = (m) => m && ({
  photos: () => m.nums.every((n) => /^\d+$/.test(n)),
  video: () => /^\d+$/.test(m.ref),
  youtube: () => /^[\w-]{11}$/.test(m.ref),
  vimeo: () => /^\d+$/.test(m.ref),
})[m.kind]();

// Qué tiene mal un texto con mini-markdown, o null. rutas: las páginas a las
// que puede llevar un enlace [texto](/slug). enCuerpo: un párrafo de «text»,
// el único sitio donde valen las marcas, los títulos y las citas.
function malEscrito(t, rutas, enCuerpo) {
  if (enCuerpo && marcaBien(marca(t))) return null;
  if (/\[\[|\]\]/.test(t) || /^\s*\[[\d ]+\]\s*$/.test(t)) return enCuerpo ? `no es una marca que entienda. ${COMO}` : 'aquí no van fotos ni vídeos: solo en «text»';
  if (enCuerpo && /^#{2,6}[^#\s]/.test(t)) return 'a un título le falta el espacio: "## Título"';
  if (enCuerpo && /^>\S/.test(t)) return 'a una cita le falta el espacio: "> cita"';
  if (/\]\s+\((https?:|www\.)/.test(t)) return 'un enlace va sin espacio en medio: [texto](https://…)';
  for (const [, url] of t.matchAll(/\]\(([^)\s]*)/g)) {
    if (url.startsWith('/') ? !rutas.has(url.replace(/^\/|\/$/g, '')) : !/^(https?:\/\/|mailto:)./.test(url))
      return `el enlace "${url}" no lleva a ningún sitio: la dirección entera, [texto](https://…), o /nombre para un proyecto de la web`;
  }
  return null;
}

export async function cargar({ lee, hay }) {
  const errores = [];
  const json = async (rel, tipo) => {
    const texto = await lee(rel);
    if (texto == null) { errores.push(`no encuentro ${rel}`); return null; }
    try {
      const d = leerJSON(texto, rel);
      const mal = validar(d, JSON.parse(await lee(`schema/${tipo}.json`)), rel);
      errores.push(...mal);
      return mal.length ? null : d;
    } catch (e) { errores.push(e.message); return null; }
  };
  const [site, about] = await Promise.all([json('data/site.json', 'site'), json('data/about.json', 'about')]);
  const projects = {}, media = {};
  const order = site ? slugs(site) : [];
  const rutas = new Set(['about', 'contact', ...order]);
  const revisa = (rel, donde, t, enCuerpo = false) => {
    const mal = malEscrito(t, rutas, enCuerpo);
    if (mal) errores.push(`${rel}: ${donde}: "${t.length > 90 ? t.slice(0, 90) + '…' : t}": ${mal}`);
  };

  await Promise.all([...new Set(order)].map(async (slug) => {
    const rel = `work/${slug}/project.json`;
    if (order.indexOf(slug) !== order.lastIndexOf(slug)) errores.push(`data/site.json: "${slug}" está dos veces en "lists"`);
    if (RESERVADAS.includes(slug)) return errores.push(`data/site.json: un proyecto no se puede llamar "${slug}" (es otra página de la web): cambia el nombre de su carpeta`);
    if (!(await hay(rel))) return errores.push(`data/site.json: "lists" dice "${slug}", y no hay ningún ${rel}`);
    const p = await json(rel, 'project');
    if (!p) return;
    projects[slug] = p;
    p.text.forEach((t, i) => [t].flat().filter((x) => typeof x === 'string')
      .forEach((x) => revisa(rel, `"text" (el párrafo ${i + 1})`, x, typeof t === 'string')));
    (p.credits || []).forEach((c) => revisa(rel, '"credits"', c.name));
    for (const campo of ['links', 'press', 'geek']) (p[campo] || []).forEach((t) => revisa(rel, `"${campo}"`, t));

    // cada foto o vídeo que nombra, en su img/: N.webp, o N.webm de videoToWeb (con
    // su fotograma N.poster.webp, que solo hace falta si es la portada)
    await Promise.all(numeros(p).map(async ({ n, donde, video, portada }) => {
      const f = `work/${slug}/img/${n}`;
      const webp = !video && await hay(`${f}.webp`);
      const webm = !webp && await hay(`${f}.webm`);
      const poster = webm && await hay(`${f}.poster.webp`);
      media[`${slug}/${n}`] = { webp, webm, poster };
      const falta = (x) => `${rel}: ${donde} dice "${n}", y no hay ningún ${x}`;
      if (video ? webm : webp || webm) {
        if (portada && !webp && !poster) errores.push(`${rel}: "cover" es el vídeo ${n}.webm y le falta su fotograma ${f}.poster.webp: la portada y la imagen al compartir son una foto. Sale de videoToWeb, con «fotograma» marcado`);
        return;
      }
      // lo que sí hay con ese número, en un formato que no toca
      for (const ext of ['mp4', 'mov', 'gif']) if (await hay(`${f}.${ext}`)) return errores.push(`${falta(`${f}.webm`)}: hay un ${n}.${ext}, pásalo por videoToWeb (https://meowrhino.github.io/videoToWeb/), que da ${n}.webm y ${n}.poster.webp`);
      for (const ext of ['jpg', 'jpeg', 'png', 'JPG', 'JPEG', 'PNG']) if (await hay(`${f}.${ext}`)) return errores.push(`${falta(`${f}.webp`)}: hay un ${n}.${ext}, pásala por imgToWeb (https://meowrhino.github.io/imgToWeb/), que da ${n}.webp`);
      if (await hay(`${f}.WEBP`)) return errores.push(`${falta(`${f}.webp`)}: hay un ${n}.WEBP, ponle el nombre en minúsculas`);
      errores.push(video ? falta(`${f}.webm`) : `${falta(`${f}.webp`)} (ni ${n}.webm, si es un vídeo)`);
    }));
  }));
  if (about) {
    [...about.bio, ...(about.upcoming || [])].forEach((t) => revisa('data/about.json', '"bio" o "upcoming"', t));
    about.cv.forEach((s) => s.entries.forEach((t) => revisa('data/about.json', `"cv" → "${s.title}"`, t)));
  }
  return { site, about, projects, media, errores: [...new Set(errores)] };
}
