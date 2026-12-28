// La vista previa (Live Server, sin build): lee y revisa los JSON como el build
// (datos.js), pinta cada página con js/paginas.js, lo mismo que escribe el
// build, y navega por #/ruta. Lo que no se publicaría sale en pantalla, en vez
// de la página. No va en la web construida.
import { cargar } from './datos.js';
import { pagina } from './paginas.js';

const pide = (rel, method = 'GET') => fetch(rel, { method, cache: 'no-store' });
const servidor = {
  lee: async (rel) => { const r = await pide(rel); return r.ok ? r.text() : null; },
  hay: async (rel) => (await pide(rel, 'HEAD')).ok,
};

function avisa(msgs) {
  let box = document.getElementById('errores');
  if (!box) {
    box = document.createElement('pre');
    box.id = 'errores';
    box.style.cssText = 'position:fixed;inset:0;z-index:99999;margin:0;padding:2rem;overflow:auto;white-space:pre-wrap;background:#fff;color:#000;font:15px/1.5 monospace';
    box.textContent = 'esto no se publicaría:\n\n\narréglalo, guarda, y la página se recarga sola.\n';
    document.body.append(box);
  }
  box.firstChild.insertData(box.textContent.lastIndexOf('\narréglalo'), msgs.map((m) => `✗ ${m}\n`).join(''));
}

// app, el <main>; rutaHash, la ruta del #; marca y anima, lo que app.js hace en cada página.
export async function arranca({ app, rutaHash, marca, anima }) {
  const datos = await cargar(servidor);
  if (datos.errores.length) return avisa(datos.errores);
  document.querySelector('.site-tagline').textContent = datos.site.description;

  const pinta = () => {
    const ruta = rutaHash();
    const p = pagina(ruta, datos);
    if (!p) return avisa([`no hay ninguna página "${ruta}": ni about, ni contact, ni un proyecto de data/site.json → lists`]);
    app.innerHTML = p.html;
    document.title = p.title;
    marca(ruta, p.page);
    anima();
    // una foto que está pero no se puede abrir solo se sabe al pedirla
    app.querySelectorAll('img, video').forEach((m) => {
      m.addEventListener('error', () => avisa([`${m.getAttribute('src')} no se puede abrir: vuelve a sacarla de imgToWeb (o videoToWeb)`]), { once: true });
      m.loading = 'eager';
    });
    scrollTo(0, 0);
  };
  addEventListener('hashchange', pinta);
  pinta();
}
