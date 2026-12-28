// El carácter del fondo: «draw again» cambia el dibujo, no la página.
import test from 'node:test';
import assert from 'node:assert/strict';
import { campo } from '../js/campo.js';

test('misma semilla, mismo carácter y mismo campo; otra tirada', () => {
  const a = campo('arrels', 1), b = campo('arrels', 2);
  assert.deepEqual(a.c, b.c);
  assert.equal(a.rumbo(100, 200, 0), b.rumbo(100, 200, 0));
  assert.notEqual(a.rnd(), b.rnd());
  assert.notDeepEqual(a.c, campo('tesi', 1).c);
});

test('los ángulos rectos, solo en Trossets', () => {
  assert.equal(campo('trossets').c.recto, true);
  assert.equal(campo('arrels').c.recto, false);
});
