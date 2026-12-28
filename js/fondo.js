// El fondo: unas raíces que crecen en directo. Nacen gruesas en los bordes de la
// pantalla, siguen su rumbo mecidas por un campo de flujo (un ruido suave que
// va derivando), se afinan, se ramifican y se paran al encontrarse con otra. Lo
// dibujado se borra a los pocos segundos: nunca está quieto, se ve que se genera.
//
// Cada página tiene su semilla (la portada, la vacía; cada proyecto, su slug),
// y de ella sale su carácter: cuánto se ondulan, cuánto se ramifican, lo
// deprisa que crecen. Trossets, en ángulos rectos. El pie enseña la semilla y la
// iteración; «draw again» vuelve a tirar los dados con el mismo carácter y
// «pause» para el dibujo. Las raíces cercanas se tuercen hacia el ratón o el dedo.
//
// El canvas no recibe clics (pointer-events: none): el botón derecho no
// ofrece «guardar imagen».

import { campo } from './campo.js';
import { icono, LADO, PAPEL, TINTA, RADIO } from './icono.js';

const canvas = document.querySelector('.fondo');
const g = canvas.getContext('2d');
const pie = document.querySelector('.seed');

const VIDA = 12000;       // ms que tarda un trazo en borrarse
let PUNTAS = 26, RAICES = 3;   // puntas vivas y raíces principales como mucho: según el tamaño de la pantalla
const MAX = 60000;        // trazos guardados como mucho (anillo)
const ALFA = .5;          // tinta como mucho: el texto se lee por encima
const TONOS = 10;         // escalones de opacidad: un path por escalón

let rnd = Math.random, c, ruido, rumbo;   // c: el carácter de la página; ruido y rumbo: su campo
let mini;                          // el icono de la pestaña (abajo)
let texto = '', iteracion = 0;
let puntas = [];
const trazos = new Float32Array(MAX * 6);   // x1 y1 x2 y2 t grueso
let n = 0, cabeza = 0;
let w = 0, h = 0, tinta = '#111';

// El tiempo del dibujo, en ms: solo corre mientras se dibuja. En pausa (o con la
// pestaña de fondo) se para, y al seguir lo dibujado está donde estaba.
let reloj = 0;

// El rumbo del campo de esta página en (x, y), ahora: lo usa aparece.js.
export const corriente = (x, y) => rumbo(x, y, reloj);

// El carácter sale de la semilla; la iteración solo cambia la tirada.
export function semilla(nuevo = '', otra = false) {
  nuevo ||= 'anna carreras';
  iteracion = otra && nuevo === texto ? iteracion + 1 : 1;
  texto = nuevo;
  ({ rnd, c, ruido, rumbo } = campo(texto, iteracion));
  puntas = [];
  while (puntas.length < RAICES) raiz();
  mini = icono(texto, iteracion, performance.now());
  if (pie) pie.textContent = `seed ${texto} · iteration ${iteracion}`;
}

// Por dónde ha pasado cada punta y cuándo, en casillas de LADO_CASILLA px: así
// una raíz sabe que tiene otra delante.
const LADO_CASILLA = 5;
let columnas = 0, quien, cuando, ultima = 0;
const casilla = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? -1 : (y / LADO_CASILLA | 0) * columnas + (x / LADO_CASILLA | 0);

// rumbo: hacia dónde va; base: el rumbo que recuerda, alrededor del que se mece.
function nace(x, y, a, grueso, rama) {
  puntas.push({ x, y, rumbo: a, base: a, grueso, edad: 0, rama, id: ++ultima, vida: c.vida * (.4 + rnd() * .5) * (grueso / 3.4 + .3) });
}

// Una raíz principal: de un borde, más o menos hacia el centro.
function raiz() {
  const lado = rnd() * 4 | 0, k = rnd();
  const x = lado < 2 ? k * w : lado === 2 ? 0 : w, y = lado > 1 ? k * h : lado === 0 ? 0 : h;
  const dentro = c.recto ? [Math.PI / 2, -Math.PI / 2, 0, Math.PI][lado] : Math.atan2(h / 2 - y, w / 2 - x) + rnd() - .5;
  nace(x, y, dentro, 2.6 + rnd() * 1.4, false);
}

function traza(x1, y1, x2, y2, t, grueso) {
  trazos.set([x1, y1, x2, y2, t, grueso], cabeza * 6);
  cabeza = (cabeza + 1) % MAX;
  n = Math.min(n + 1, MAX);
}

// Cuánto falta girar para ir de un rumbo a otro, por el lado corto.
const giro = (de, a) => Math.atan2(Math.sin(a - de), Math.cos(a - de));
let raton = null;

function tuerce(p, t) {
  const dx = raton ? raton.x - p.x : 0, dy = raton ? raton.y - p.y : 0, lejos = Math.hypot(dx, dy);
  const cerca = lejos > 6 && lejos < 180;
  if (c.recto) {
    // un cuarto de vuelta de vez en cuando; con el ratón cerca, solo si la acerca a él
    const g = cerca ? giro(p.rumbo, Math.atan2(dy, dx)) : 0;
    if (cerca ? Math.abs(g) > Math.PI / 4 && rnd() < .15 : rnd() < .012) p.rumbo += Math.PI / 2 * (cerca ? Math.sign(g) : rnd() < .5 ? -1 : 1);
    return;
  }
  const e = c.escala * 1.3, z = t * c.deriva;
  const vaiven = (ruido(p.x * e, p.y * e, z) - .5) * .75 + (ruido(p.x * e * 3.1 + 40, p.y * e * 3.1, z) - .5) * .35;
  p.base += (rnd() - .5) * .05;
  p.rumbo += (p.base + vaiven * (1.6 + c.rizo * .7) - p.rumbo) * .07 + (rnd() - .5) * .05;
  if (cerca) {
    const g = giro(p.rumbo, Math.atan2(dy, dx));
    p.rumbo += g * .08; p.base += g * .03;
  }
}

function avanza(t) {
  for (let i = puntas.length - 1; i >= 0; i--) {
    const p = puntas[i];
    tuerce(p, t);
    // al hacerse vieja se afina y va más despacio
    const queda = Math.max(0, 1 - p.edad / p.vida), grueso = p.grueso * queda ** .7;
    const paso = c.paso * (.55 + .45 * queda), dx = Math.cos(p.rumbo), dy = Math.sin(p.rumbo);
    const x = p.x + dx * paso, y = p.y + dy * paso;
    // otra raíz justo delante: le quedan cinco pasos (recién nacida no cuenta, que delante tiene a su madre)
    const k = casilla(p.x + dx * 9, p.y + dy * 9);
    if (k >= 0 && p.edad > 14 && quien[k] && quien[k] !== p.id && t - cuando[k] < VIDA * .6) p.vida = Math.min(p.vida, p.edad + 5);
    traza(p.x, p.y, x, y, t, grueso);
    const aqui = casilla(x, y);
    if (aqui >= 0) { quien[aqui] = p.id; cuando[aqui] = t; }
    p.x = x; p.y = y; p.edad++;
    if (p.edad > 16 && grueso > .6 && puntas.length < PUNTAS && rnd() < c.rama * 1.6 + .014) {
      const lado = rnd() < .5 ? -1 : 1;
      nace(x, y, p.rumbo + lado * (c.recto ? Math.PI / 2 : .45 + rnd() * .6), grueso * .68, true);
      p.base -= lado * .1;
    }
    if (p.edad >= p.vida || x < -30 || y < -30 || x > w + 30 || y > h + 30) puntas.splice(i, 1);
  }
  if (puntas.filter((p) => !p.rama).length < RAICES && rnd() < .03) raiz();
}

function dibuja(t) {
  g.clearRect(0, 0, w, h);
  g.strokeStyle = tinta;
  // Trazos agrupados por edad y grueso (en cuartos de px): un path por grupo.
  const grupos = new Map();
  for (let k = 0; k < n; k++) {
    const o = k * 6, edad = (t - trazos[o + 4]) / VIDA;
    if (edad >= 1) continue;
    const clave = (edad * TONOS | 0) * 100 + Math.max(1, Math.round(trazos[o + 5] * 4));
    let p = grupos.get(clave);
    if (!p) grupos.set(clave, p = new Path2D());
    p.moveTo(trazos[o], trazos[o + 1]);
    p.lineTo(trazos[o + 2], trazos[o + 3]);
  }
  for (const [clave, p] of grupos) {
    g.globalAlpha = ALFA * (1 - Math.floor(clave / 100) / TONOS);
    g.lineWidth = clave % 100 / 4;
    g.stroke(p);
  }
  g.globalAlpha = 1;
}

function mide() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  w = innerWidth; h = innerHeight;
  PUNTAS = Math.max(24, Math.min(60, Math.round(w * h / 20000)));
  RAICES = Math.max(3, Math.min(7, Math.round(w * h / 180000)));
  columnas = Math.ceil(w / LADO_CASILLA);
  const casillas = columnas * Math.ceil(h / LADO_CASILLA);
  quien = new Int32Array(casillas);
  cuando = new Float64Array(casillas);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  tinta = getComputedStyle(document.documentElement).getPropertyValue('--trazo').trim() || tinta;
  if (c) dibuja(reloj);   // cambiar el tamaño borra el canvas, y en pausa nadie lo repinta
}

mide();
addEventListener('resize', mide);
semilla();
let parado = false;
const boton = document.querySelector('[data-dice="pause"]');
function para(si) {
  parado = si;
  if (boton) boton.textContent = si ? 'resume' : 'pause';
}
boton?.addEventListener('click', () => para(!parado));
document.querySelector('[data-dice="again"]')?.addEventListener('click', () => { semilla(texto, true); para(false); });

// 30 pasos por segundo bastan para que se vea crecer, y gasta la mitad.
// Si los cuadros llegan tarde (móvil cansado), recupera hasta 4 pasos.
let antes = 0;
requestAnimationFrame(function bucle(t) {
  const pasos = Math.min(4, Math.floor((t - antes) / 33));
  if (pasos > 0 && !parado) {
    antes = t;
    for (let i = 0; i < pasos; i++) avanza(reloj += 33);
    dibuja(reloj);
  }
  requestAnimationFrame(bucle);
});
addEventListener('pointermove', (e) => { raton = { x: e.clientX, y: e.clientY }; }, { passive: true });
// el ratón se va de la ventana, o se levanta el dedo: ya no tira de nadie
document.documentElement.addEventListener('pointerleave', () => { raton = null; });
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, (e) => { if (e.pointerType !== 'mouse') raton = null; });

// El icono de la pestaña, que se sigue dibujando con la pestaña de fondo, que
// es cuando se ve: setInterval, porque ahí requestAnimationFrame no corre (el
// navegador lo deja en una vez por segundo, e icono.js recupera los pasos).
// Safari no cambia el icono: enseña el quieto del build.
const ico = document.createElement('canvas');
ico.width = ico.height = LADO;
const ig = ico.getContext('2d');
let link = document.querySelector('link[rel="icon"]');
if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.append(link); }
setInterval(() => {
  const t = performance.now();
  mini.hasta(t);
  ig.clearRect(0, 0, LADO, LADO);
  ig.save();
  ig.beginPath(); ig.roundRect(0, 0, LADO, LADO, RADIO); ig.fillStyle = PAPEL; ig.fill(); ig.clip();
  ig.strokeStyle = TINTA; ig.lineWidth = mini.grueso; ig.lineCap = 'round';
  for (const tr of mini.trazos) {
    ig.globalAlpha = mini.alfa(tr, t);
    ig.beginPath(); ig.moveTo(tr[0], tr[1]); ig.lineTo(tr[2], tr[3]); ig.stroke();
  }
  ig.restore();
  link.type = 'image/png';
  link.href = ico.toDataURL('image/png');
}, 200);
