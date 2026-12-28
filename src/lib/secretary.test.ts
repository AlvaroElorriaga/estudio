import { describe, expect, it } from 'vitest';
import type { Card, Kind, Subject, Task } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { layout, toMin } from './agenda';
import { applyGrade } from './plan';
import { brief, LATEST, planOf, propose, restOfToday, sessionsOf, slotsOf, wantsCarry, type Order, type Patch, type World } from './secretary';

const kinds: Kind[] = ['def', 'proof', 'exercise'];
const cards: Card[] = Array.from({ length: 200 }, (_, i) => ({
  id: `c${i}`, subject: 's', topic: i % 2 ? 't1' : 't2', kind: kinds[i % 3], title: `C${i}`, front: '', back: '', keys: [], hints: [], minutes: [2, 10, 20][i % 3], weight: ((i % 3) + 1) as 1 | 2 | 3, order: i, source: 'notes',
}));
const subject: Subject = { id: 's', name: 'Medida', topics: [{ id: 't1', name: 'Uno' }, { id: 't2', name: 'Dos' }], exam: '2027-01-14', examTime: '15:00', order: 0 };
const mock: Task = { id: 'sim', date: '2026-12-29', time: '16:30', title: 'Simulacro 1', kind: 'mock', minutes: 120, subject: 's', cards: ['c2', 'c5'] };
const exam: Task = { id: 'ex', date: '2027-01-14', time: '15:00', title: 'Examen', kind: 'exam', minutes: 0 };
const base = (p: Partial<World> = {}): World => {
  const w: World = { now: '2026-12-22', clock: '17:00', cards, reviews: {}, subjects: [subject], tasks: [mock, exam], days: {}, settings: { ...DEFAULT_SETTINGS, special: { '2026-12-24': 5 } }, ...p };
  return { ...w, days: { ...w.days, [w.now]: { id: w.now, seconds: 0, plan: planOf(w).byDay[w.now], ...w.days[w.now] } } };
};
const apply = (w: World, p: Patch): World => JSON.parse(JSON.stringify({
  ...w, tasks: [...w.tasks.filter((t) => !p.del.includes(t.id) && !p.put.some((x) => x.id === t.id)), ...p.put],
  days: { ...w.days, ...Object.fromEntries(Object.entries(p.days).map(([d, x]) => [d, { ...(w.days[d] ?? { id: d, seconds: 0 }), ...x }])) },
  settings: { ...w.settings, special: { ...w.settings.special, ...p.special }, startTime: p.startTime ?? w.settings.startTime },
}));
const run = (w: World, ...o: Order[]) => { const p = propose(w, o, 'z'); return { p, w: apply(w, p.patch) }; };
const open = (w: World, d = w.now) => slotsOf(w, d, planOf(w)).filter((x) => x.s && !x.done);
const ids = (w: World, d: string) => sessionsOf(w, d, planOf(w)).flatMap((s) => s.cards);

describe('horas del día', () => {
  it('el estudio salta los compromisos', () => {
    const s = (id: string, minutes: number) => ({ s: { id, title: id, sub: '', icon: '', minutes, cards: [] }, done: false });
    const r = layout([s('a', 30), s('b', 30), s('c', 30)], [{ id: 'x', date: '', time: '17:10', title: '', kind: 'busy', minutes: 60 }], '16:30');
    expect(r.map((x) => [x.key, x.from])).toEqual([['a', toMin('16:30')], ['x', toMin('17:10')], ['b', toMin('18:10')], ['c', toMin('18:40')]]);
  });
});

describe('secretaria', () => {
  it('«vuelvo en 30 min» retrasa lo pendiente y no pierde nada', () => {
    const w = base(), before = open(w), r = run(w, { type: 'pause', minutes: 30 });
    expect(open(r.w)[0].from).toBe(toMin('17:30'));
    expect(open(r.w).map((x) => x.key)).toEqual(before.map((x) => x.key));
    expect(r.p.warnings).toEqual([]);
  });
  it('si vuelves tarde, lo que no cabe pasa a otros días', () => {
    const w = base(), r = run(w, { type: 'pause', time: '22:45' });
    expect(open(r.w).every((x) => x.from! + x.minutes <= LATEST)).toBe(true);
    const lost = ids(w, w.now).filter((c) => !ids(r.w, w.now).includes(c));
    expect(lost.length).toBeGreaterThan(0);
    const later = Object.keys(planOf(r.w).byDay).flatMap((d) => ids(r.w, d));
    expect(lost.filter((c) => cards.find((x) => x.id === c)!.weight === 3 && !later.includes(c))).toEqual([]);
  });
  it('si vuelves de madrugada, hoy se queda vacío', () => {
    const r = run(base({ clock: '23:00' }), { type: 'pause', minutes: 60 });
    expect(open(r.w)).toEqual([]);
  });
  it('«hoy no puedo» conserva lo hecho', () => {
    const w = base(), first = open(w)[0].s!;
    const reviews = Object.fromEntries(first.cards.map((id) => [id, { id, n: 1, interval: 3, due: '2026-12-25', last: w.now, lastGrade: 2 as const, log: [] }]));
    const r = run({ ...w, reviews }, { type: 'skip_day' });
    expect(open(r.w)).toEqual([]);
    expect(sessionsOf(r.w, w.now, planOf(r.w)).map((s) => s.id)).toEqual([first.id]);
  });
  it('un día sin estudio se queda sin sesiones y avisa del simulacro', () => {
    const r = run(base(), { type: 'skip_day', date: '2026-12-29' });
    expect(open(r.w, '2026-12-29')).toEqual([]);
    expect(r.w.tasks.some((t) => t.id === 'sim')).toBe(true);
    expect(r.p.warnings.join()).toContain('Simulacro 1');
  });
  it('«mañana solo una hora» y «hoy solo 30 min»', () => {
    const w = base(), a = run(w, { type: 'minutes', date: '2026-12-23', minutes: 60 }), b = run(w, { type: 'minutes', minutes: 30 });
    const sum = (x: World, d: string) => open(x, d).reduce((s, y) => s + y.minutes, 0);
    expect(sum(a.w, '2026-12-23')).toBeLessThanOrEqual(63);
    expect(sum(b.w, w.now)).toBeLessThanOrEqual(33);
    expect(sum(b.w, w.now)).toBeGreaterThan(15);
    expect(open(b.w)[0].from).toBeGreaterThanOrEqual(toMin('17:00'));
  });
  it('un compromiso no resta minutos y no se pisa con el estudio', () => {
    const w = base(), r = run(w, { type: 'appointment', title: 'Médico', date: '2026-12-23', time: '17:00', minutes: 60 });
    expect(ids(r.w, '2026-12-23').sort()).toEqual(ids(w, '2026-12-23').sort());
    for (const x of open(r.w, '2026-12-23')) expect(x.from! >= toMin('18:00') || x.from! + x.minutes <= toMin('17:00')).toBe(true);
  });
  it('mover una sesión no la repite antes del día elegido', () => {
    const w = base(), s = open(w)[0].s!, r = run(w, { type: 'move', id: s.id, date: '2026-12-26' });
    for (const d of ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25']) expect(ids(r.w, d).filter((c) => s.cards.includes(c))).toEqual([]);
    expect(r.w.tasks.find((t) => t.date === '2026-12-26')?.cards).toEqual(s.cards);
  });
  it('pasa a mañana todo lo pendiente de hoy, sin lo ya hecho', () => {
    const own: Task[] = [
      { id: 'mia', date: '2026-12-22', title: 'Imprimir', kind: 'task', minutes: 10 }, { id: 'ya', date: '2026-12-22', title: 'Hecha', kind: 'task', minutes: 10, done: true },
      { id: 'cena', date: '2026-12-22', time: '21:00', title: 'Cena', kind: 'busy', minutes: 60 },
    ];
    const w0 = base({ tasks: [mock, exam, ...own] }), many = open(w0).find((x) => x.s!.cards.length > 1)!.s!, did = many.cards[0];
    const w = { ...w0, reviews: { [did]: { id: did, n: 1, interval: 3, due: '2026-12-25', last: w0.now, lastGrade: 2 as const, log: [] } } };
    const left = open(w).flatMap((x) => x.s!.cards).filter((c) => c !== did), r = run(w, { type: 'carry' });
    expect(open(r.w)).toEqual([]);
    const next = r.w.tasks.filter((t) => t.date === '2026-12-23');
    expect(next.flatMap((t) => t.cards ?? []).sort()).toEqual(left.sort());
    expect(next.find((t) => t.id === 'mia')).toBeTruthy();
    expect(r.w.tasks.filter((t) => t.date === w.now).map((t) => t.id).sort()).toEqual(['cena', 'ya']);
    expect(ids(r.w, '2026-12-23').filter((c) => left.includes(c))).toEqual([]);
    expect(r.p.day).toBe('2026-12-23');
    const back = apply(r.w, r.p.undo);
    expect(open(back).map((x) => x.key)).toEqual(open(w).map((x) => x.key));
    expect(run(r.w, { type: 'carry' }).p.changes).toBe(false);
  });
  it('no pasa nada al día del examen ni deja lo pendiente en hoy', () => {
    const r = run(base({ now: '2027-01-13' }), { type: 'carry' });
    expect(r.w.tasks.filter((t) => t.date === '2027-01-14').map((t) => t.id)).toEqual(['ex']);
    expect(() => run(base(), { type: 'carry', date: '2026-12-22' })).toThrow('qué día');
  });
  it('entiende «pásalo a mañana» sin Gemini, y con matices no se lanza', () => {
    for (const t of ['pásame lo que no he terminado el día de hoy a mañana', 'Pasa lo que no he terminado hoy a mañana', 'mueve lo pendiente a mañana', 'deja lo de hoy para mañana', 'Pasa todo a mañana', 'me pasas lo que me queda a mañana?']) expect(wantsCarry(t), t).toBe(true);
    for (const t of ['pasa lo de mañana a hoy', 'pasa todo a mañana menos el simulacro', 'pasa todo a pasado mañana', 'no me pases todo a mañana', 'mañana no puedo', 'pasa el simulacro a mañana', 'pasa todo a mañana a las 18:00', 'pasa lo pendiente del lunes a mañana']) expect(wantsCarry(t), t).toBe(false);
  });
  it('mueve el simulacro si se lo pides, pero nunca el examen', () => {
    expect(run(base(), { type: 'move', id: 'sim', date: '2026-12-30' }).w.tasks.find((t) => t.id === 'sim')).toMatchObject({ date: '2026-12-30', time: '16:30' });
    expect(() => run(base(), { type: 'move', id: 'ex', date: '2027-01-15' })).toThrow('examen');
    expect(() => run(base(), { type: 'remove', id: 'ex' })).toThrow('examen');
    expect(() => run(base(), { type: 'move', id: 'sim', date: '2027-01-14' })).toThrow('examen');
  });
  it('deshacer lo deja todo como estaba', () => {
    const w = base(), s = open(w)[1].s!;
    const all: Order[][] = [
      [{ type: 'pause', minutes: 45 }], [{ type: 'skip_day' }], [{ type: 'minutes', minutes: 30 }], [{ type: 'skip_day', date: '2026-12-26' }, { type: 'extra', date: '2026-12-27', minutes: 60 }],
      [{ type: 'appointment', time: '21:00', title: 'Cena' }], [{ type: 'move', id: s.id, date: '2026-12-23', time: '18:00' }], [{ type: 'remove', id: 'sim' }], [{ type: 'start_always', time: '18:00' }], [{ type: 'start', date: '2026-12-23', time: '10:00' }],
    ];
    const norm = (x: World) => ({ tasks: [...x.tasks].sort((a, b) => a.id.localeCompare(b.id)), days: Object.fromEntries(Object.entries(x.days).filter(([, d]) => d.plan)), settings: x.settings });
    for (const o of all) {
      const p = propose(w, o, 'z');
      expect(p.changes).toBe(true);
      expect(norm(apply(apply(w, p.patch), p.undo))).toEqual(norm(JSON.parse(JSON.stringify(w))));
    }
  });
  it('avisa si se quedan fichas importantes sin repasar', () => {
    const w = base({ settings: { ...DEFAULT_SETTINGS, week: [70, 70, 70, 70, 70, 70, 70] }, cards: cards.slice(0, 80) });
    const r = run(w, ...Array.from({ length: 12 }, (_, i): Order => ({ type: 'skip_day', date: `2026-12-${23 + i > 31 ? 31 : 23 + i}` })));
    expect(r.p.warnings.join()).toMatch(/fichas/);
  });
  it('rechaza datos raros de la IA sin cambiar nada', () => {
    const bad: Order[] = [{ type: 'skip_day', date: '2026-12-01' }, { type: 'skip_day', date: '2026-02-31' }, { type: 'pause' }, { type: 'pause', minutes: -5 }, { type: 'minutes', minutes: 5000 }, { type: 'appointment', time: '25:00' }, { type: 'appointment', title: 'x' }, { type: 'move', id: 'nada', date: '2026-12-23' }, { type: 'pause', time: '10:00' }, { type: 'task' }];
    for (const o of bad) expect(() => propose(base(), [o], 'z'), JSON.stringify(o)).toThrow();
    expect(propose(base(), [{ type: 'easy' }], 'z')).toMatchObject({ changes: false, easy: true });
  });
  it('lo que ve Gemini no lleva fichas ni notas', () => {
    const b = brief(base({ cards: cards.map((c) => ({ ...c, front: 'PREGUNTA', back: 'RESPUESTA', flagged: 'MINOTA' })), settings: { ...DEFAULT_SETTINGS, geminiKey: 'SECRETO' } }));
    expect(b.text).not.toMatch(/PREGUNTA|RESPUESTA|MINOTA|SECRETO/);
    expect(b.text).toContain('Simulacro 1');
    expect(b.text).toContain('(HOY)');
    expect(Object.values(b.ids)).toContain('sim');
  });
});

describe('lo que falta para hoy', () => {
  const graded = (l: string[]) => Object.fromEntries(l.map((id) => [id, applyGrade(id, undefined, 2, '2026-12-22', '2027-01-14', 3)]));
  const total = (l: { minutes: number }[]) => l.reduce((a, s) => a + s.minutes, 0);
  it('si el plan se pierde después de hacerlo entero, no pone otro día entero', () => {
    const w = base(), done = ids(w, w.now), lost = { ...w, reviews: graded(done), days: {} };
    expect(total(sessionsOf(lost, w.now, planOf(lost)))).toBeGreaterThan(60); // lo que hacía antes
    const r = restOfToday(lost, 'z');
    expect(r).toHaveLength(1); expect(r[0].title).toBe('Ya hecho hoy'); expect(r[0].cards.slice().sort()).toEqual(done.slice().sort());
  });
  it('también si el plan perdido ya se cambió por otro sin hacer', () => {
    const w = base(), done = ids(w, w.now), r = graded(done), bad = { ...w, reviews: r, days: {} };
    const now = { ...bad, days: { [w.now]: { id: w.now, seconds: 0, plan: planOf(bad).byDay[w.now] } } };
    expect(open(now).length).toBeGreaterThan(0);
    expect(restOfToday(now, 'z').flatMap((s) => s.cards).every((c) => done.includes(c))).toBe(true);
  });
  it('con la mitad hecha, pone solo el resto', () => {
    const w = base(), first = sessionsOf(w, w.now, planOf(w)), half = first.slice(0, Math.ceil(first.length / 2)), lost = { ...w, reviews: graded(half.flatMap((s) => s.cards)), days: {} };
    const r = restOfToday(lost, 'z');
    expect(r[0].title).toBe('Ya hecho hoy'); expect(r.length).toBeGreaterThan(1);
    expect(total(r)).toBeLessThanOrEqual(total(first) + 3);
    expect(new Set(r.flatMap((s) => s.cards)).size).toBe(r.flatMap((s) => s.cards).length);
  });
  it('con el plan bien y sin nada hecho, reparte lo mismo', () => {
    const w = base();
    expect(restOfToday(w, 'z').flatMap((s) => s.cards)).toEqual(ids(w, w.now));
  });
});
