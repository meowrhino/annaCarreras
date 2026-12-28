// La navegación, encima del fondo. La web no recarga al hacer clic: el
// dibujo sigue y solo cambia la semilla (cada proyecto dibuja con su
// carácter), que es lo único que app.js le dice al fondo.
//
// En la web construida (<html data-built>) cada dirección es una página de
// verdad (/trossets/) con su contenido dentro: al hacer clic se pide esa
// página, se cambia el <main> y la dirección (pushState). Las de antes
// (#/trossets) llevan a la nueva.
//
// Sin data-built es la vista previa (Live Server, sin build): previa.js revisa
// los JSON, pinta con js/paginas.js y navega por #/ruta.
import { aparece } from './aparece.js';
import { semilla } from './fondo.js';

const BUILT = document.documentElement.hasAttribute('data-built');
const BASE = new URL('./', document.baseURI).href;
const app = document.getElementById('app');

// La ruta de una dirección: '' (work), 'about', 'trossets'… null si no es una página.
const rutaDe = (href) => {
  const u = new URL(href, BASE);
  if (u.origin !== location.origin || !u.href.startsWith(BASE)) return null;
  const r = u.pathname.slice(new URL(BASE).pathname.length).replace(/\/$/, '');
  return r.includes('/') || r.includes('.') ? null : decodeURIComponent(r);
};
const rutaHash = () => location.hash.replace(/^#\/?/, '').replace(/\/$/, '');

/* ---------- lo que se hace en cada página ---------- */

// El título se baraja: las letras pasan por caracteres al azar y se van
// recomponiendo de izquierda a derecha (~0,5 s). Atzar que acaba en el nombre.
const AZAR = 'abcdefghijklmnopqrstuvwxyz#/+*=<>';

function baraja(node, texto) {
  cancelAnimationFrame(node.baraja);
  const t0 = performance.now();
  const paso = (t) => {
    const hechas = Math.floor((t - t0) / 500 * texto.length);
    node.textContent = [...texto].map((c, i) =>
      i < hechas || c === ' ' ? c : AZAR[Math.random() * AZAR.length | 0]).join('');
    if (hechas < texto.length) node.baraja = requestAnimationFrame(paso);
  };
  node.baraja = requestAnimationFrame(paso);
}

// Los vídeos en bucle (los de videoToWeb donde iría una foto) van al verse y
// se paran al salir: así no bajan todos a la vez.
const bucles = new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting ? e.target.play().catch(() => {}) : e.target.pause())));

function anima() {
  aparece(app);
  bucles.disconnect();
  app.querySelectorAll('video[loop]').forEach((v) => bucles.observe(v));
  app.querySelectorAll('.work a').forEach((a) => {
    const name = a.querySelector('.name');
    const texto = name.textContent;
    a.addEventListener('pointerenter', () => baraja(name, texto));
    a.addEventListener('focus', () => baraja(name, texto));
  });
}

function marca(ruta, page) {
  semilla(ruta);
  document.body.dataset.page = page;
  const nav = page === 'about' || page === 'contact' ? page : 'work';
  document.querySelectorAll('[data-nav]').forEach((a) =>
    a.dataset.nav === nav ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
}

// Un vídeo en bucle que el móvil no deja arrancar solo (el ahorro de batería de
// iOS): al tocarlo, va.
app.addEventListener('click', (e) => {
  const v = e.target.closest('video[loop]');
  if (v?.paused) v.play().catch(() => {});
});

// El vídeo de arriba: la portada hasta que se clica, y entonces el reproductor.
app.addEventListener('click', (e) => {
  const box = e.target.closest('.hero.play');
  if (!box) return;
  const div = document.createElement('div');
  div.className = 'hero';
  const f = document.createElement('iframe');
  Object.assign(f, { src: box.dataset.video, title: box.getAttribute('aria-label').replace(/^Play /, ''), allow: 'autoplay; fullscreen', allowFullscreen: true });
  div.append(f);
  box.replaceWith(div);
});

/* ---------- la web construida: cada página, la suya ---------- */

// Al volver atrás, la página donde estabas: cada entrada del historial guarda su
// scroll (el navegador no puede: el contenido llega después).
history.scrollRestoration = 'manual';
let quieto;   // al parar de hacer scroll: replaceState en cada evento, el navegador lo frena
addEventListener('scroll', () => { clearTimeout(quieto); quieto = setTimeout(() => history.replaceState({ y: scrollY }, ''), 150); }, { passive: true });

let turno = 0;
async function ve(ruta, push, y = 0) {
  const yo = ++turno;
  clearTimeout(quieto);
  const url = BASE + (ruta ? encodeURIComponent(ruta) + '/' : '');
  try {
    const res = await fetch(url);
    if (!res.ok && res.status !== 404) throw new Error(res.status);
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    if (yo !== turno) return;
    if (push) { history.replaceState({ y: scrollY }, ''); history.pushState(null, '', url); }
    app.innerHTML = doc.getElementById('app').innerHTML;
    document.title = doc.title;
    marca(ruta, doc.body.dataset.page);
    anima();
    scrollTo(0, y);
    app.focus({ preventScroll: true });   // el teclado y el lector de pantalla siguen en la página nueva
  } catch {
    location.href = url;   // sin red o algo raro: que cargue entera
  }
}

/* ---------- los clics ---------- */

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a || a.target || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const ruta = rutaDe(a.href);
  if (ruta == null) return;
  e.preventDefault();
  if (BUILT && ruta === rutaDe(location.href)) scrollTo(0, 0);   // ya estás aquí
  else if (BUILT) ve(ruta, true);
  else location.hash = '#/' + ruta;
});

if (BUILT) {
  const vieja = location.hash.startsWith('#/') && rutaHash();
  if (vieja !== false) location.replace(BASE + (vieja ? encodeURIComponent(vieja) + '/' : ''));
  addEventListener('popstate', (e) => ve(rutaDe(location.href) ?? '', false, e.state?.y));
  semilla(rutaDe(location.href) ?? '');
  anima();
  if (history.state?.y) scrollTo(0, history.state.y);   // al recargar, donde estabas
} else {
  import('./previa.js').then((m) => m.arranca({ app, rutaHash, marca, anima }));
}
