/**
 * A qué hora va cada cosa de un día. Función pura: se prueba en secretary.test.ts.
 */
import type { Session, Task } from '../types';

export const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const toTime = (n: number) => { const x = Math.min(23 * 60 + 59, Math.max(0, Math.round(n))); return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };

export interface Slot { key: string; from: number | null; minutes: number; done: boolean; s?: Session; t?: Task }

/** Lo que tiene hora fija se queda en su sitio; el resto va seguido y salta lo que ya está ocupado. */
export function layout(auto: { s: Session; done: boolean }[], tasks: Task[], start: string, resume?: string): Slot[] {
  const timed = (t: Task) => t.kind !== 'exam' && t.kind !== 'deadline';
  const fixed = tasks.filter((t) => t.time && timed(t) && t.minutes > 0).map((t) => [toMin(t.time!), toMin(t.time!) + t.minutes]).sort((a, b) => a[0] - b[0]);
  let clock = toMin(start);
  const place = (m: number) => {
    for (const [a, b] of fixed) if (clock < b && clock + m > a) clock = b;
    const at = clock;
    clock += m;
    return at;
  };
  const out: Slot[] = [];
  for (const x of auto.filter((x) => x.done)) out.push({ key: x.s.id, from: place(x.s.minutes), minutes: x.s.minutes, done: true, s: x.s });
  // Lo pendiente se cuenta desde la hora a la que sigues.
  if (resume) clock = toMin(resume);
  for (const x of auto.filter((x) => !x.done)) out.push({ key: x.s.id, from: place(x.s.minutes), minutes: x.s.minutes, done: false, s: x.s });
  for (const t of tasks) {
    const m = timed(t) ? t.minutes : 0;
    out.push({ key: t.id, from: t.time ? toMin(t.time) : timed(t) ? place(m) : null, minutes: m, done: !!t.done, t });
  }
  return out.sort((a, b) => (a.from ?? -1) - (b.from ?? -1));
}
