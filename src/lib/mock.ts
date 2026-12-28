import type { Attempt, Card, Grade, MockItem, MockResult } from '../types';

/** El simulacro en marcha: cuándo empezó, con qué pregunta estás y lo que llevas en cada una. */
export interface Clock { from: number; cur: string; since: number; spent: Record<string, number> }

/** Lee lo guardado. Antes solo se guardaba la hora de inicio. */
export function readClock(raw: string | null, first: string): Clock | null {
  try {
    const x = JSON.parse(raw ?? 'null');
    if (typeof x === 'number' && x > 0) return { from: x, cur: first, since: x, spent: {} };
    return x?.from ? x : null;
  } catch { return null; }
}
/** Segundos de cada pregunta, con la de ahora incluida. */
export const spentAt = (c: Clock, now: number): Record<string, number> => ({ ...c.spent, [c.cur]: (c.spent[c.cur] ?? 0) + Math.max(0, (now - c.since) / 1000) });
export const pick = (c: Clock, id: string, now: number): Clock => (id === c.cur ? c : { ...c, spent: spentAt(c, now), cur: id, since: now });

/** Los puntos van en la referencia: «January 2026 · 3 (2p)». Si no pone nada, vale 1. */
export const points = (c?: Card): number => Number(c?.ref?.match(/\((\d+(?:[.,]\d+)?)\s*p\)/)?.[1].replace(',', '.') ?? 1) || 1;

const GUESS: Record<Grade, number> = { 0: 2.5, 1: 6, 2: 9 };
/** Nota de una pregunta: la tuya o la corregida; si no, la primera corrección que llegó después; si no, una aproximada. */
export function itemScore(x: MockItem, at: string, attempts: Attempt[]): { score: number; about: boolean } | null {
  if (x.score !== undefined) return { score: x.score, about: false };
  const a = attempts.filter((a) => a.card === x.card && a.at >= at).sort((a, b) => a.at.localeCompare(b.at))[0];
  if (a) return { score: a.score, about: false };
  return x.grade === undefined ? null : { score: GUESS[x.grade], about: true };
}

export interface Row { item: MockItem; card?: Card; max: number; score: number | null; about: boolean; got: number; lost: number }
/** La nota sobre 10, contando solo lo que ya está corregido. */
export function summary(r: MockResult, card: Record<string, Card>, attempts: Attempt[]) {
  const rows: Row[] = r.items.map((item) => {
    const c = card[item.card], max = points(c), s = itemScore(item, r.at, attempts), got = s ? (s.score / 10) * max : 0;
    return { item, card: c, max, score: s?.score ?? null, about: !!s?.about, got, lost: s ? max - got : 0 };
  });
  const done = rows.filter((x) => x.score !== null), max = done.reduce((a, x) => a + x.max, 0);
  return {
    rows, left: rows.length - done.length, about: rows.some((x) => x.about),
    score: max ? Math.round((done.reduce((a, x) => a + x.got, 0) / max) * 100) / 10 : null,
    worst: done.filter((x) => x.lost >= 0.25).sort((a, b) => b.lost - a.lost).slice(0, 3),
  };
}
export const record = (r: MockResult, id: string, x: Partial<MockItem>): MockResult => ({ ...r, items: r.items.map((i) => (i.card === id ? { ...i, ...x } : i)) });
