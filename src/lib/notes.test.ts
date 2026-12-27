import { describe, expect, it } from 'vitest';
import type { Note } from '../types';
import { PIN } from '../types';
import { carry, lastPending } from './notes';

const n = (id: string, ...items: [string, boolean][]): Note => ({ id, items: items.map(([t, done]) => ({ id: t, t, done })) });

describe('post-its', () => {
  it('busca el último día con algo pendiente, sin contar hoy ni el fijo', () => {
    const l = [n('2026-12-24', ['a', false]), n('2026-12-25', ['b', false], ['c', true]), n('2026-12-26', ['d', true]), n('2026-12-27', ['e', false]), { id: PIN, text: 'x' }];
    const all = Object.fromEntries(l.map((x) => [x.id, x]));
    expect(lastPending(all, '2026-12-27')?.id).toBe('2026-12-25');
    expect(lastPending({ [PIN]: l[4] }, '2026-12-27')).toBeUndefined();
  });
  it('pasa solo lo pendiente', () => {
    const [a, b] = carry(n('2026-12-25', ['b', false], ['c', true]), n('2026-12-27', ['e', false]));
    expect(a.items!.map((x) => x.t)).toEqual(['c']);
    expect(b.items!.map((x) => x.t)).toEqual(['e', 'b']);
  });
});
