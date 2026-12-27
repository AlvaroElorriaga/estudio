/**
 * Repaso espaciado y reparto del estudio hasta el examen.
 * Todo son funciones puras: se prueban en plan.test.ts.
 */
import type { Card, Day, Grade, Review, Session, Settings, Subject, Task } from '../types';
import { addDays, diff, weekday } from './dates';

/** Los últimos días antes del examen solo se repasan enunciados y definiciones. */
export const FINAL_DAYS = 3;
export const isQuick = (c: Card) => c.minutes <= 2 && c.kind !== 'exercise' && c.kind !== 'proof';
/** Las que se estudian: ni borradores ni descartadas. */
export const active = (c: Card) => !c.draft && !c.off;
const isStatement = (c: Card) => c.kind === 'def' || c.kind === 'thm';

/** La primera vez cuesta más; después se repasa la idea y los puntos clave. */
export function cost(c: Card, n: number): number {
  if (n === 0) return c.minutes;
  const k = c.kind === 'exercise' ? 0.35 : c.kind === 'proof' ? 0.6 : 0.8;
  return Math.max(0.5, c.minutes * k);
}

/** Días hasta el siguiente repaso. Con examen, se acorta para que quepan los que faltan. */
export function nextInterval(prev: Review | undefined, g: Grade, now: string, exam: string | undefined, minReviews: number): number {
  const n = (prev?.n ?? 0) + 1;
  const old = prev?.interval ?? 0;
  let d = g === 0 ? 1 : g === 1 ? Math.max(2, Math.round(old * 1.4)) : n === 1 ? 3 : Math.max(5, Math.round(old * 2.3));
  if (exam) {
    const left = diff(now, addDays(exam, -1));
    if (left >= 1) {
      const missing = Math.max(0, minReviews - n);
      if (missing > 0) d = Math.min(d, Math.max(1, Math.floor(left / missing)));
    }
  }
  return Math.max(1, d);
}

export function applyGrade(id: string, prev: Review | undefined, g: Grade, now: string, exam: string | undefined, minReviews: number): Review {
  // Repetir una ficha el mismo día actualiza la nota, pero no cuenta como otro repaso.
  const again = prev?.last === now;
  const base: Review | undefined = again
    ? { ...prev!, n: prev!.n - 1, log: prev!.log.slice(0, -1) }
    : prev;
  const interval = nextInterval(base, g, now, exam, minReviews);
  return {
    id, n: (base?.n ?? 0) + 1, interval, due: addDays(now, interval), last: now, lastGrade: g,
    log: [...(base?.log ?? []), { d: now, g }].slice(-30),
  };
}

export function minutesOn(s: Settings, date: string): number {
  return s.special[date] ?? s.week[weekday(date)] ?? 0;
}

interface Sim { card: Card; n: number; due: string; fail: boolean; interval: number; rank: number }

export interface PlanInput {
  cards: Card[]; reviews: Record<string, Review>; subjects: Subject[]; tasks: Task[]; settings: Settings; from: string; days: number;
  /** Fichas ya colocadas hoy (plan fijado): se simulan como hechas ese día. */
  fixed?: Record<string, string[]>;
}
export interface Plan {
  byDay: Record<string, Session[]>;
  /** Fichas que no llegan al mínimo de repasos antes de su examen. */
  short: number;
  /** Las mismas, contando solo las muy importantes. */
  shortKey: number;
  /** Minutos que harían falta de media al día para llegar. */
  needPerDay: number;
  havePerDay: number;
}

const GROUP = (c: Card): 'cards' | 'proof' | 'exercise' => (c.kind === 'proof' ? 'proof' : c.kind === 'exercise' ? 'exercise' : 'cards');

export function buildPlan(inp: PlanInput): Plan {
  const { settings: st, from, reviews } = inp;
  const examOf = new Map(inp.subjects.map((s) => [s.id, s.exam && s.exam > from ? s.exam : undefined]));
  const past = new Set(inp.subjects.filter((s) => s.exam && s.exam <= from).map((s) => s.id));
  const topicPos = new Map<string, number>();
  let k = 0;
  for (const t of st.topicOrder) topicPos.set(t, k++);
  for (const s of [...inp.subjects].sort((a, b) => a.order - b.order)) for (const t of s.topics) if (!topicPos.has(t.id)) topicPos.set(t.id, k++);

  const sims: Sim[] = inp.cards.filter((c) => !c.draft && !past.has(c.subject)).map((card) => {
    const r = reviews[card.id];
    return {
      card, n: r?.n ?? 0, due: r?.due ?? from, fail: r?.lastGrade === 0, interval: r?.interval ?? 0,
      // Los temas elegidos van enteros y primero. En el resto, lo más importante de todos los temas antes que lo menos importante.
      rank: st.topicOrder.includes(card.topic)
        ? topicPos.get(card.topic)! * 10000 + (3 - card.weight) * 1000 + card.order
        : 1e6 + (3 - card.weight) * 1e6 + (topicPos.get(card.topic) ?? 99) * 1000 + card.order,
    };
  });

  const byDay: Record<string, Session[]> = {};
  const horizon = Math.max(inp.days, ...[...examOf.values()].filter(Boolean).map((e) => diff(from, e!)));
  let have = 0, haveDays = 0;
  const lastExam = [...examOf.values()].filter((e): e is string => !!e).sort().at(-1);

  for (let i = 0; i < Math.min(horizon, 400); i++) {
    const d = addDays(from, i);
    const total = minutesOn(st, d);
    if (lastExam && d < lastExam) { have += total; haveDays++; }
    const done = (s: Sim) => {
      const g: Grade = 2;
      const r = applyGrade(s.card.id, { id: s.card.id, n: s.n, interval: s.interval, due: s.due, last: '', lastGrade: g, log: [] }, g, d, examOf.get(s.card.subject), st.minReviews);
      s.n = r.n; s.interval = r.interval; s.due = r.due; s.fail = false;
    };
    const manual = inp.tasks.filter((t) => t.date === d);
    const taken = new Set(manual.flatMap((t) => t.cards ?? []));
    const fixed = inp.fixed?.[d];
    if (fixed) { const f = new Set([...fixed, ...taken]); sims.filter((s) => f.has(s.card.id)).forEach(done); continue; }

    sims.filter((s) => taken.has(s.card.id)).forEach(done);
    // Las preguntas de un simulacro pendiente, o lo que has movido a otro día, no se ponen antes.
    const reserved = new Set(inp.tasks.filter((t) => (t.kind === 'mock' || t.kind === 'study') && !t.done && t.date > d).flatMap((t) => t.cards ?? []));
    let room = total - manual.filter((t) => t.kind !== 'exam' && t.kind !== 'deadline' && t.kind !== 'busy').reduce((a, t) => a + t.minutes, 0);
    if (room <= 0) { byDay[d] = []; continue; }

    const shortDay = total <= 15;
    const pool = sims.filter((s) => {
      if (s.due > d || taken.has(s.card.id) || reserved.has(s.card.id)) return false;
      const ex = examOf.get(s.card.subject);
      if (ex && diff(d, ex) <= 0) return false;
      if (ex && diff(d, ex) <= FINAL_DAYS && !isStatement(s.card)) return false;
      return !shortDay || isQuick(s.card);
    });
    // Primero lo fallado, luego los repasos que ya tocan y después lo nuevo por orden de temas.
    const score = (s: Sim) => (s.fail ? -9e8 : s.n > 0 ? -8e8 + s.n * 1e7 : 0) + s.rank;
    pool.sort((a, b) => score(a) - score(b));

    const limits = shortDay ? { cards: room, proof: 0, exercise: 0 } : { cards: room * 0.4, proof: room * 0.35, exercise: room * 0.35 };
    const picked: Sim[] = [];
    const used = { cards: 0, proof: 0, exercise: 0 };
    // Mientras quede algo nuevo, los repasos no ocupan más de la mitad del día: así da tiempo a verlo todo.
    let reviewRoom = !shortDay && pool.some((s) => s.n === 0) ? room / 2 : Infinity;
    const take = (s: Sim) => { const c = cost(s.card, s.n); picked.push(s); used[GROUP(s.card)] += c; room -= c; };
    // Un poco de cada cosa…
    for (const s of pool) {
      const g = GROUP(s.card), c = cost(s.card, s.n);
      if (s.n > 0 && !s.fail && c > reviewRoom) continue;
      if (c <= room + 0.01 && (used[g] + c <= limits[g] + 0.01 || (used[g] === 0 && limits[g] > 0 && c <= room))) { take(s); if (s.n > 0) reviewRoom -= c; }
    }
    // …y el tiempo que sobre, con lo siguiente de la lista.
    const has = new Set(picked);
    const rest = pool.filter((s) => !has.has(s));
    for (const s of [...rest.filter((s) => s.n === 0), ...rest.filter((s) => s.n > 0)]) if (cost(s.card, s.n) <= room + 0.01) take(s);

    byDay[d] = toSessions(d, picked.map((s) => ({ card: s.card, n: s.n })), inp.subjects, shortDay);
    picked.forEach(done);
  }

  // ¿Se llega al mínimo de repasos?
  let need = 0;
  for (const c of inp.cards) {
    if (c.draft || !examOf.get(c.subject)) continue;
    for (let n = reviews[c.id]?.n ?? 0; n < st.minReviews; n++) need += cost(c, n);
  }
  const late = sims.filter((s) => examOf.get(s.card.subject) && s.n < st.minReviews);
  return { byDay, short: late.length, shortKey: late.filter((s) => s.card.weight === 3).length, needPerDay: haveDays ? need / haveDays : 0, havePerDay: haveDays ? have / haveDays : 0 };
}

function toSessions(d: string, picked: { card: Card; n: number }[], subjects: Subject[], shortDay: boolean): Session[] {
  const groups = new Map<string, { card: Card; n: number }[]>();
  for (const p of picked) {
    const g = GROUP(p.card);
    const key = g === 'cards' ? (shortDay ? 'quick' : `cards:${p.card.kind === 'error' ? 'error' : p.card.topic}`) : p.n > 0 ? `${g}:repaso` : p.card.minutes <= 5 ? `${g}:corto:${p.card.topic}` : `${g}:${p.card.id}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const out: Session[] = [];
  for (const [key, ps] of groups) {
    const c = ps[0].card;
    const topic = subjects.find((s) => s.id === c.subject)?.topics.find((t) => t.id === c.topic)?.name ?? '';
    const one = ps.length === 1;
    const minutes = Math.max(1, Math.round(ps.reduce((a, p) => a + cost(p.card, p.n), 0)));
    const base = { id: `${d}:${key}`, minutes, cards: ps.map((p) => p.card.id) };
    if (key === 'quick') out.push({ ...base, title: '5 minutos', sub: `${ps.length} fichas cortas, sin papel`, icon: 'bolt' });
    else if (key === 'cards:error') out.push({ ...base, title: 'Caza el error', sub: `${ps.length} ${one ? 'enunciado' : 'enunciados'} con un fallo`, icon: 'x' });
    else if (key.startsWith('cards')) out.push({ ...base, title: one ? c.title : `${ps.length} fichas`, sub: topic, icon: 'cards' });
    else if (!one && key === 'proof:repaso') out.push({ ...base, title: `Repaso de ${ps.length} demostraciones`, sub: 'La idea y los puntos clave', icon: 'book' });
    else if (!one && key === 'exercise:repaso') out.push({ ...base, title: `Repaso de ${ps.length} ejercicios`, sub: 'El método y los puntos clave', icon: 'pen' });
    else if (!one && key.startsWith('proof:corto')) out.push({ ...base, title: `${ps.length} demostraciones cortas`, sub: topic, icon: 'book' });
    else if (!one && key.startsWith('exercise:corto')) out.push({ ...base, title: `${ps.length} ejercicios cortos`, sub: topic, icon: 'pen' });
    else if (key.startsWith('proof')) out.push({ ...base, title: c.title, sub: `Demostración · ${c.ref ?? topic}`, icon: 'book' });
    else out.push({ ...base, title: c.title, sub: `Ejercicio · ${c.ref ?? topic}`, icon: 'pen' });
  }
  const rank = (s: Session) => (s.icon === 'cards' || s.icon === 'bolt' ? 0 : s.icon === 'x' ? 1 : s.icon === 'book' ? 2 : 3);
  return out.sort((a, b) => rank(a) - rank(b));
}

/** Para practicar un grupo: primero lo fallado, luego lo nunca visto y al final lo que mejor llevas. */
export function byNeed(cards: Card[], reviews: Record<string, Review>): string[] {
  const w = (c: Card) => { const r = reviews[c.id]; return !r ? 1 : r.lastGrade === 0 ? 0 : 1 + r.n + r.lastGrade; };
  return cards.slice().sort((a, b) => w(a) - w(b) || a.order - b.order).map((c) => c.id);
}

/** Fichas para un rato libre: falladas, las que tocan y las menos vistas. */
export function quickPick(cards: Card[], reviews: Record<string, Review>, now: string, max = 8): string[] {
  return cards.filter((c) => active(c) && isQuick(c) && reviews[c.id]?.last !== now)
    .map((c) => { const r = reviews[c.id]; return { id: c.id, s: (r?.lastGrade === 0 ? 0 : r && r.due <= now ? 10 : !r ? 20 : 40 + r.n) + (3 - c.weight) + ((hash(c.id + now) % 100) / 100) }; })
    .sort((a, b) => a.s - b.s).slice(0, max).map((x) => x.id);
}
function hash(s: string) { let h = 7; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; }

/** Días seguidos estudiando (hoy no rompe la racha si aún no has empezado). */
export function streak(days: Record<string, Day>, now: string): number {
  let n = 0, d = (days[now]?.seconds ?? 0) >= 60 ? now : addDays(now, -1);
  while ((days[d]?.seconds ?? 0) >= 60) { n++; d = addDays(d, -1); }
  return n;
}
