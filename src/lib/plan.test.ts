import { describe, expect, it } from 'vitest';
import type { Card, Kind, Review, Subject } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { applyGrade, buildPlan, FINAL_DAYS, quickPick, streak } from './plan';
import { addDays, addTime, diff, monday, weekday } from './dates';

const card = (i: number, kind: Kind = 'def', minutes = 2, topic = 't1'): Card => ({
  id: `c${i}`, subject: 's', topic, kind, title: `C${i}`, front: '', back: '', keys: [], hints: [], minutes, weight: 2, order: i, source: 'notes',
});
const subject: Subject = { id: 's', name: 'S', topics: [{ id: 't1', name: 'Uno' }, { id: 't2', name: 'Dos' }], exam: '2027-01-14', order: 0 };
const base = { reviews: {}, subjects: [subject], tasks: [], settings: DEFAULT_SETTINGS, from: '2026-12-22', days: 23 };

describe('fechas', () => {
  it('cuenta días y semanas', () => {
    expect(diff('2026-12-22', '2027-01-14')).toBe(23);
    expect(weekday('2026-12-22')).toBe(1);
    expect(monday('2026-12-27')).toBe('2026-12-21');
    expect(addTime('16:30', 90)).toBe('18:00');
  });
});

describe('repaso', () => {
  it('fallar trae la ficha mañana', () => {
    expect(applyGrade('a', undefined, 0, '2026-12-22', '2027-01-14', 3).due).toBe('2026-12-23');
  });
  it('repetir el mismo día no suma otro repaso', () => {
    const a = applyGrade('a', undefined, 0, '2026-12-22', undefined, 3);
    const b = applyGrade('a', a, 2, '2026-12-22', undefined, 3);
    expect(b.n).toBe(1);
    expect(b.lastGrade).toBe(2);
    expect(b.log).toHaveLength(1);
  });
  it('cerca del examen se acorta para que quepan 3 repasos', () => {
    let r: Review | undefined;
    let d = '2027-01-09';
    for (let i = 0; i < 3; i++) { r = applyGrade('a', r, 2, d, '2027-01-14', 3); if (i < 2) d = r.due; }
    expect(d < '2027-01-14').toBe(true);
  });
});

describe('plan', () => {
  it('con pocas fichas, todas llegan a 3 repasos antes del examen', () => {
    const p = buildPlan({ ...base, cards: Array.from({ length: 60 }, (_, i) => card(i)) });
    expect(p.short).toBe(0);
    expect(Object.keys(p.byDay).every((d) => d < '2027-01-14')).toBe(true);
  });
  it('no se pasa del tiempo del día', () => {
    const cards = Array.from({ length: 200 }, (_, i) => card(i, (['def', 'proof', 'exercise'] as Kind[])[i % 3], [2, 10, 20][i % 3]));
    const p = buildPlan({ ...base, cards, settings: { ...DEFAULT_SETTINGS, special: { '2026-12-24': 5 } } });
    for (const [d, ss] of Object.entries(p.byDay)) {
      const m = ss.reduce((a, s) => a + s.minutes, 0);
      const cap = d === '2026-12-24' ? 5 : weekday(d) > 4 ? 180 : 90;
      expect(m).toBeLessThanOrEqual(cap + ss.length); // redondeo por sesión
    }
    expect(p.byDay['2026-12-24'].every((s) => s.icon === 'bolt')).toBe(true);
    expect(p.short).toBeGreaterThan(0);
    expect(p.needPerDay).toBeGreaterThan(p.havePerDay);
  });
  it('los últimos días, solo definiciones y enunciados', () => {
    const cards = Array.from({ length: 90 }, (_, i) => card(i, (['def', 'proof', 'exercise'] as Kind[])[i % 3], [2, 10, 20][i % 3]));
    const p = buildPlan({ ...base, cards });
    for (let i = 1; i <= FINAL_DAYS; i++) {
      const ids = (p.byDay[addDays('2027-01-14', -i)] ?? []).flatMap((s) => s.cards);
      expect(ids.every((id) => cards.find((c) => c.id === id)!.kind === 'def')).toBe(true);
    }
  });
  it('respeta el orden de temas y lo que pones tú', () => {
    const cards = [card(1), card(2, 'def', 2, 't2')];
    const p = buildPlan({ ...base, cards, settings: { ...DEFAULT_SETTINGS, week: Array(7).fill(2), topicOrder: ['t2'] } });
    expect(p.byDay['2026-12-22'][0].cards).toEqual(['c2']);
    const q = buildPlan({ ...base, cards, tasks: [{ id: 'x', date: '2026-12-22', title: 'Yo', kind: 'study', minutes: 90 }] });
    expect(q.byDay['2026-12-22']).toEqual([]);
  });
  it('los borradores no entran', () => {
    expect(Object.values(buildPlan({ ...base, cards: [{ ...card(1), draft: true }] }).byDay).flat()).toEqual([]);
  });
});

describe('ratos libres y racha', () => {
  it('solo fichas cortas, y antes las falladas', () => {
    const r = { c2: applyGrade('c2', undefined, 0, '2026-12-21', undefined, 3) };
    const q = quickPick([card(1), card(2), card(3, 'proof', 10)], r, '2026-12-22');
    expect(q[0]).toBe('c2');
    expect(q).not.toContain('c3');
  });
  it('racha', () => {
    const days = { '2026-12-20': { id: '', seconds: 300 }, '2026-12-21': { id: '', seconds: 300 } };
    expect(streak(days, '2026-12-22')).toBe(2);
    expect(streak(days, '2026-12-24')).toBe(0);
  });
});
