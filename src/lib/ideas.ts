import type { Card, Task } from '../types';
import { active } from './plan';

/** La última vez que repasaste la idea de cada ficha, y si la tenías. Se queda en este dispositivo. */
export type IdeaLog = Record<string, { d: string; ok: boolean }>;
const KEY = 'estudio:ideas';
export const loadLog = (): IdeaLog => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
export const saveLog = (l: IdeaLog) => { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* sin espacio */ } };

/** Las que tienen tu idea y, además, los problemas y demostraciones con puntos clave. Nunca las de un simulacro sin hacer. */
export function pool(cards: Card[], tasks: Task[]): Card[] {
  const secret = new Set(tasks.filter((t) => t.kind === 'mock' && !t.done).flatMap((t) => t.cards ?? []));
  return cards.filter((c) => active(c) && !secret.has(c.id) && (!!c.idea || ((c.kind === 'exercise' || c.kind === 'proof') && c.keys.length > 0)));
}
/** Primero las que no tenías, luego las no vistas y al final las que sí, de la más antigua a la más nueva. */
export function order(cards: Card[], log: IdeaLog): string[] {
  const rank = (c: Card) => (!log[c.id] ? 1 : log[c.id].ok ? 2 : 0);
  return cards.slice().sort((a, b) => rank(a) - rank(b) || (log[a.id]?.d ?? '').localeCompare(log[b.id]?.d ?? '') || b.weight - a.weight).map((c) => c.id);
}
