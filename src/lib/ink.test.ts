import { describe, expect, it } from 'vitest';
import { bounds, decode, enclosed, encode, erase, H, MAX_POINTS, points, shift, W, type Stroke } from './ink';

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
  it('el lazo coge lo que rodea y se mueve sin cambiar lo demás', () => {
    const a: Stroke = { marker: false, color: 1, width: 8, pts: [100, 100, 30, 200, 120, 40] }, b: Stroke = { ...a, pts: [100, 900, 30] }, c: Stroke = { ...a, pts: [150, 150, 30, 900, 150, 30, 950, 150, 30] };
    const box = [50, 50, 300, 50, 300, 300, 50, 300];
    expect(enclosed([a, b, c], box)).toEqual([a]); // «c» está casi entero fuera
    expect(enclosed([a, b, c], [60, 60])).toEqual([]);
    // Con forma de «U»: lo del hueco no cuenta.
    expect(enclosed([{ ...a, pts: [150, 50, 9] }, { ...a, pts: [50, 50, 9] }], [0, 0, 100, 0, 100, 200, 200, 200, 200, 0, 300, 0, 300, 300, 0, 300])).toEqual([{ ...a, pts: [50, 50, 9] }]);
    expect(bounds([a, b])).toEqual([100, 100, 200, 900]);
    const m = shift(a, -20, 50);
    expect(m).toEqual({ ...a, pts: [80, 150, 30, 180, 170, 40] });
    expect(decode(encode([m]))).toEqual([m]);
  });
});
