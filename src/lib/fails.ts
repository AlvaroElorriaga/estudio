import type { Attempt, Card, Subject } from '../types';

export interface Fail { a: Attempt; text: string; fixed: boolean }
export interface FailTopic { id: string; name: string; left: number; cards: { card: Card; fails: Fail[] }[] }

/** Lo que te han marcado en las correcciones, por tema y ficha. Lo más reciente, primero. */
export function byTopic(attempts: Attempt[], card: Record<string, Card>, subjects: Subject[]): FailTopic[] {
  const map = new Map<string, Fail[]>();
  for (const a of attempts.slice().sort((x, y) => y.at.localeCompare(x.at))) {
    if (!card[a.card] || card[a.card].off) continue;
    const l = map.get(a.card) ?? [];
    // Si el mismo fallo sale en dos correcciones, solo cuenta la última.
    for (const text of a.missing) if (!l.some((f) => f.text === text)) l.push({ a, text, fixed: !!a.fixed?.includes(text) });
    if (l.length) map.set(a.card, l);
  }
  return subjects.flatMap((s) => s.topics.map((t) => {
    const cards = [...map].filter(([id]) => card[id].subject === s.id && card[id].topic === t.id).map(([id, fails]) => ({ card: card[id], fails }));
    return { id: s.id + '/' + t.id, name: t.name, left: cards.reduce((n, c) => n + c.fails.filter((f) => !f.fixed).length, 0), cards };
  })).filter((t) => t.cards.length);
}
export const setFixed = (f: Fail, on: boolean): Attempt => ({ ...f.a, fixed: on ? [...(f.a.fixed ?? []), f.text] : f.a.fixed?.filter((x) => x !== f.text) });
