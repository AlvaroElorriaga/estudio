import { describe, expect, it } from 'vitest';
import type { Attempt, Card, MockResult, Subject, Task } from '../types';
import { byTopic, setFixed } from './fails';
import { order, pool } from './ideas';
import { pick, points, readClock, record, spentAt, summary } from './mock';
import { blocks } from './notes';

const card = (id: string, x: Partial<Card> = {}): Card => ({ id, subject: 's', topic: 't', kind: 'exercise', title: id, front: '', back: '', keys: ['k'], hints: [], minutes: 9, weight: 2, order: 1, source: 'notes', ...x });
const att = (id: string, c: string, at: string, x: Partial<Attempt> = {}): Attempt => ({ id, card: c, at, mode: 'write', score: 5, proposed: 5, good: [], missing: [], english: [], comment: '', ...x });
const r: MockResult = { at: '2026-12-29T18:00:00Z', seconds: 7200, items: [{ card: 'a', seconds: 60 }, { card: 'b', seconds: 90 }] };
const cards = { a: card('a', { ref: 'June · P1 (2p)' }), b: card('b', { ref: 'June · Q1 (1p)' }) };

describe('simulacros', () => {
  it('reparte el tiempo entre las preguntas y entiende el reloj antiguo', () => {
    let c = readClock('1000', 'a')!;
    c = pick(c, 'b', 61000); c = pick(c, 'a', 91000);
    expect(spentAt(c, 101000)).toEqual({ a: 70, b: 30 });
    expect(pick(c, 'a', 200000)).toBe(c);
    expect(readClock(JSON.stringify(c), 'x')).toEqual(c);
    expect(readClock(null, 'a')).toBeNull(); expect(readClock('{mal', 'a')).toBeNull();
  });
  it('lee los puntos de la referencia', () => {
    expect([points(cards.a), points(card('x', { ref: 'Q (1,5p)' })), points(card('x')), points(undefined)]).toEqual([2, 1.5, 1, 1]);
  });
  it('la nota cuenta los puntos de cada pregunta', () => {
    const s = summary(record(record(r, 'a', { score: 5 }), 'b', { score: 8 }), cards, []);
    expect(s.score).toBe(6); expect(s.left).toBe(0); expect(s.worst.map((x) => x.item.card)).toEqual(['a']);
  });
  it('lo que falta por corregir no baja la nota', () => {
    const s = summary(record(r, 'b', { grade: 2 }), cards, []);
    expect(s).toMatchObject({ score: 9, left: 1, about: true });
    expect(summary(r, cards, []).score).toBeNull();
  });
  it('usa la corrección que llega después, no las de antes ni las de otro día de repaso', () => {
    const l = [att('3', 'a', '2027-01-05T10:00:00Z', { score: 10 }), att('2', 'a', '2026-12-29T19:00:00Z', { score: 4 }), att('1', 'a', '2026-12-01T10:00:00Z', { score: 1 })];
    expect(summary(r, cards, l).rows[0].score).toBe(4);
  });
});
describe('repaso de ideas', () => {
  it('no enseña preguntas de un simulacro sin hacer ni descartadas', () => {
    const t = { id: 'm', kind: 'mock', cards: ['sim'] } as Task;
    const l = [card('sim'), card('off', { off: true }), card('def', { kind: 'def' }), card('def2', { kind: 'def', idea: 'x' }), card('ok'), card('nokeys', { keys: [] })];
    expect(pool(l, [t]).map((c) => c.id)).toEqual(['def2', 'ok']);
    expect(pool(l, [{ ...t, done: true }]).map((c) => c.id)).toContain('sim');
  });
  it('empieza por las que no salieron', () => {
    expect(order([card('si'), card('nueva'), card('no')], { si: { d: '2026-12-27', ok: true }, no: { d: '2026-12-27', ok: false } })).toEqual(['no', 'nueva', 'si']);
  });
});
describe('mis fallos', () => {
  const s: Subject = { id: 's', name: 'S', topics: [{ id: 't', name: 'T' }, { id: 'u', name: 'U' }], order: 0 };
  const l = [att('1', 'a', '2026-12-01', { missing: ['x', 'y'] }), att('2', 'a', '2026-12-02', { missing: ['x'] }), att('3', 'borrada', '2026-12-02', { missing: ['z'] })];
  it('agrupa por tema sin repetir', () => {
    const [t, ...rest] = byTopic(l, cards, [s]);
    expect(rest).toEqual([]); expect(t.left).toBe(2); expect(t.cards[0].fails.map((f) => f.a.id + f.text)).toEqual(['2x', '1y']);
  });
  it('marcar y desmarcar como superado', () => {
    const f = byTopic(l, cards, [s])[0].cards[0].fails[0], a = setFixed(f, true);
    expect(byTopic([a, l[0]], cards, [s])[0].left).toBe(1);
    expect(setFixed({ ...f, a, fixed: true }, false).fixed).toEqual([]);
  });
});
it('el post-it azul se parte por sus títulos', () => {
  expect(blocks('suelto\n**Uno** ($M$ cerrado)\n- a\n- b\n\n**Dos**\n- c')).toEqual([{ title: undefined, body: 'suelto' }, { title: '**Uno** ($M$ cerrado)', body: '- a\n- b' }, { title: '**Dos**', body: '- c' }]);
  expect(blocks('**ojo** con esto\ny esto')).toHaveLength(1);
});
