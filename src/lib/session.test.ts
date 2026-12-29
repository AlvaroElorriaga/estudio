import { expect, it } from 'vitest';
import { keep, type Paused, type Running } from './session';

const run = (x: Partial<Running> = {}): Running => ({ title: 'Tema · Ejercicios', cards: ['a', 'b', 'c'], i: 1, back: '/temas/s/t', results: {}, ...x });
const T = Date.parse('2026-12-29T10:00:00Z'), DAY = 86400_000;

it('guarda por dónde vas y no repite la misma sesión', () => {
  let l: Paused[] = keep([], run(), false, T);
  l = keep(l, run({ i: 2, results: { a: 2 } }), false, T + 1);
  expect(l).toHaveLength(1); expect(l[0]).toMatchObject({ i: 2, results: { a: 2 } });
  l = keep(l, run({ title: 'Otro' }), false, T + 2);
  expect(l.map((x) => x.title)).toEqual(['Otro', 'Tema · Ejercicios']); // la última, primero
});
it('empezar otra vez no borra lo que tenías hasta que avanzas, y al acabar se quita', () => {
  const l = keep([], run({ i: 2 }), false, T);
  expect(keep(l, run({ i: 0 }), false, T)[0].i).toBe(2);
  expect(keep(l, run({ i: 0, results: { a: 0 } }), false, T)[0].i).toBe(0);
  expect(keep(l, run({ i: 3 }), true, T)).toEqual([]);
});
it('no guarda fichas sueltas, simulacros ni las corregidas por Claude, y olvida las viejas', () => {
  for (const x of [{ cards: ['a'] }, { mock: 'm' }, { back: '/claude' }]) expect(keep([], run(x), false, T)).toEqual([]);
  expect(keep(keep([], run(), false, T), run({ title: 'Otro' }), false, T + 31 * DAY).map((x) => x.title)).toEqual(['Otro']);
});
