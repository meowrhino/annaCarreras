// Los errores típicos al editar los JSON, y que cada uno se para y se explica.
//   npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cargar } from '../js/datos.js';

const esquema = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const SITE = { name: 'Anna', description: 'd', lists: { work: { name: 'Work', projects: ['uno'] } } };
const ABOUT = { bio: ['hola'], cv: [] };
const UNO = { title: 'Uno', year: 2021, cover: '1', text: ['Un [enlace](https://a.cat/b_(c)) y [otro](/uno).', '[[1]]'] };

// Una web de mentira, en memoria: lo que cambia cada caso, encima de una que está bien.
async function errores({ site = SITE, about = ABOUT, uno = UNO, img = ['1.webp'] } = {}) {
  const txt = (x) => typeof x === 'string' ? x : JSON.stringify(x, null, 2);
  const f = { 'data/site.json': txt(site), 'data/about.json': txt(about), 'work/uno/project.json': txt(uno) };
  for (const i of img) f[`work/uno/img/${i}`] = '';
  return (await cargar({ hay: async (r) => r in f, lee: async (r) => r.startsWith('schema/') ? esquema(r) : f[r] ?? null })).errores.join('\n');
}
const texto = (...text) => errores({ uno: { ...UNO, text } });

test('lo que está bien pasa', async () => {
  assert.equal(await errores(), '');
  assert.equal(await texto('## Títol', '> cita\nqui', '[[1 | peu]]', '[[youtube:Ufz5xwPEqCQ | t]]', '[[vimeo:233722283]]', ['a', 'b'], '[correu](mailto:a@b.cat)'), '');
});

test('una marca o un enlace mal escritos no se publican', async () => {
  for (const t of ['Hola [[1]] adeu', '[[1]', '[1]', '[[foto:1]]', '[[youtube:https://youtu.be/Ufz5xwPEqCQ]]', '[[vimeo:https://vimeo.com/233722283]]'])
    assert.match(await texto(t), /no es una marca/, t);
  for (const t of ['[a](www.foo.com)', '[a](/no-existe)']) assert.match(await texto(t), /no lleva a ningún sitio/, t);
  assert.match(await texto('[a] (https://foo.com)'), /sin espacio/);
  assert.match(await texto('##Títol'), /falta el espacio/);
  assert.match(await texto('>cita'), /falta el espacio/);
  assert.match(await errores({ about: { ...ABOUT, bio: ['[[1]]'] } }), /solo en «text»/);
});

test('una foto que no está dice qué hay en su sitio', async () => {
  assert.match(await errores({ img: [] }), /ningún work\/uno\/img\/1\.webp/);
  assert.match(await errores({ img: ['1.JPG'] }), /1\.JPG, pásala por imgToWeb/);
  assert.match(await errores({ img: ['1.mp4'] }), /videoToWeb/);
  assert.match(await errores({ img: ['1.webm'] }), /fotograma/);
});

test('el JSON y la lista', async () => {
  assert.match(await errores({ uno: '{\n  “title”: "Uno"\n}' }), /línea 2[\s\S]*comillas curvas/);
  assert.match(await errores({ uno: '{\n  "title": "Un “dos” tres",\n  "year": 2021,\n}' }), /Casi siempre es una coma/);
  assert.match(await errores({ uno: { ...UNO, title: '' } }), /vacío/);
  const lista = (projects) => errores({ site: { ...SITE, lists: { work: { name: 'Work', projects } } } });
  assert.match(await lista([]), /vacío/);
  assert.match(await lista(['uno', 'uno']), /dos veces/);
  assert.match(await lista(['uno', 'about']), /no se puede llamar "about"/);
  assert.match(await lista(['uno', 'dos']), /ningún work\/dos\/project\.json/);
});
