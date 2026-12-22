import { describe, expect, it } from 'vitest';
import { decode, encode, erase, H, MAX_POINTS, points, W, type Stroke } from './ink';

const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const stroke = (n: number): Stroke => {
  let x = Math.round(rnd() * W), y = Math.round(rnd() * H), p = 30;
  const pts: number[] = [];
  for (let i = 0; i < n; i++) { pts.push(x, y, p); x = Math.min(W, Math.max(0, x + Math.round(rnd() * 24 - 12))); y = Math.min(H, Math.max(0, y + Math.round(rnd() * 24 - 12))); p = Math.min(63, Math.max(0, p + Math.round(rnd() * 6 - 3))); }
  return { marker: rnd() > 0.8, color: Math.floor(rnd() * 4), width: 8, pts };
};
describe('tinta', () => {
  it('se guarda y se recupera igual', () => {
    const l = [...Array.from({ length: 300 }, () => stroke(1 + Math.floor(rnd() * 40))), { marker: false, color: 0, width: 5, pts: [0, 0, 0, W, H, 63, 0, H, 0] }];
    expect(decode(encode(l))).toEqual(l);
    expect(decode('')).toEqual([]);
    expect(encode([])).toBe('');
  });
  it('una página escrita ocupa poco y la más llena cabe en Firestore', () => {
    expect(encode(Array.from({ length: 600 }, () => stroke(20))).length).toBeLessThan(70000);
    expect(encode(Array.from({ length: MAX_POINTS / 100 }, () => stroke(100))).length).toBeLessThan(900000);
  });
  it('avisa si está dañada', () => { expect(() => decode('A*B')).toThrow('dañada'); });
  it('la goma quita solo los trazos que toca', () => {
    const a: Stroke = { marker: false, color: 0, width: 8, pts: [100, 100, 30, 500, 100, 30] }, b: Stroke = { ...a, pts: [100, 900, 30] };
    expect(erase([a, b], 300, 110, 16)).toEqual([b]); // en medio de un segmento largo
    expect(erase([a, b], 100, 900, 16)).toEqual([a]);
    const l = [a, b];
    expect(erase(l, 300, 500, 16)).toBe(l);
    expect(points(l)).toBe(3);
  });
});
