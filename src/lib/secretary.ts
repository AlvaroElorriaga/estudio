/**
 * La secretaria: convierte «vuelvo en 30 min» en cambios concretos del plan.
 * Gemini solo entiende la frase y devuelve órdenes; las cuentas y las comprobaciones se hacen aquí.
 * Todo son funciones puras: nada se guarda hasta que pulsas «Aplicar».
 */
import type { Card, Day, Review, Session, Settings, Subject, Task } from '../types';
import { addDays, dayLabel, diff, fmtMin, longDay } from './dates';
import { layout, toMin, toTime, type Slot } from './agenda';
import { buildPlan, cost, minutesOn, type Plan } from './plan';

/** A partir de esta hora no se pone estudio. */
export const LATEST = 23 * 60 + 30;

export type OrderType = 'pause' | 'skip_day' | 'minutes' | 'extra' | 'start' | 'start_always' | 'appointment' | 'task' | 'move' | 'carry' | 'remove' | 'easy';
export interface Order { type: OrderType; date?: string; time?: string; minutes?: number; title?: string; id?: string }

export interface World {
  now: string; clock: string; // hora actual, HH:MM
  cards: Card[]; reviews: Record<string, Review>; subjects: Subject[]; tasks: Task[]; days: Record<string, Day>; settings: Settings;
}
/** Solo lo que cambia. «undefined» en un campo significa quitarlo. */
export interface Patch { put: Task[]; del: string[]; days: Record<string, Partial<Day>>; special: Record<string, number | undefined>; startTime?: string }
export interface Proposal { lines: string[]; warnings: string[]; patch: Patch; undo: Patch; day: string; preview: { time: string; title: string; busy: boolean }[]; easy: boolean; changes: boolean }

const isDone = (w: World, s: Session) => s.cards.every((c) => w.reviews[c]?.last === w.now);
const frozen = (w: World) => w.days[w.now]?.plan;

export function planOf(w: World): Plan {
  const day = w.days[w.now], skip = new Set(day?.skipped ?? []);
  return buildPlan({
    cards: w.cards, reviews: w.reviews, subjects: w.subjects, tasks: w.tasks, settings: w.settings, from: w.now, days: 28,
    // Lo que quitas de hoy vuelve a la lista: no cuenta como hecho.
    fixed: day?.plan ? { [w.now]: day.plan.filter((s) => !skip.has(s.id)).flatMap((s) => s.cards) } : undefined,
  });
}
export function sessionsOf(w: World, date: string, plan: Plan): Session[] {
  if (date !== w.now) return plan.byDay[date] ?? [];
  const skip = new Set(w.days[w.now]?.skipped ?? []), have = new Set(w.cards.map((c) => c.id));
  return (frozen(w) ?? plan.byDay[date] ?? []).map((s) => ({ ...s, cards: s.cards.filter((id) => have.has(id)) })).filter((s) => s.cards.length && !skip.has(s.id));
}
export function slotsOf(w: World, date: string, plan: Plan): Slot[] {
  return layout(sessionsOf(w, date, plan).map((s) => ({ s, done: date === w.now && isDone(w, s) })), w.tasks.filter((t) => t.date === date), w.settings.startTime, w.days[date]?.resume);
}

/** Vuelve a repartir hoy: lo hecho se queda y lo demás se elige de nuevo para los minutos que quedan. */
export function replan(w: World, minutes: number, stamp: string): Session[] {
  const all = sessionsOf(w, w.now, planOf(w));
  const p = buildPlan({
    cards: w.cards, reviews: w.reviews, subjects: w.subjects, from: w.now, days: 1,
    tasks: w.tasks.filter((t) => !(t.date === w.now && t.done)),
    settings: { ...w.settings, special: { ...w.settings.special, [w.now]: Math.max(0, minutes) } },
  });
  return [...all.filter((s) => isDone(w, s)), ...(p.byDay[w.now] ?? []).map((s) => ({ ...s, id: `${s.id}:${stamp}` }))];
}

/** Lo que falta para hoy contando todo lo que ya has hecho, esté o no en el plan. Así, si el plan se pierde, no te vuelve a poner el día entero. */
export function restOfToday(w: World, stamp: string): Session[] {
  const kept = sessionsOf(w, w.now, planOf(w)).filter((s) => isDone(w, s));
  const tasks = w.tasks.filter((t) => t.date === w.now && t.done && ['study', 'task', 'mock'].includes(t.kind));
  const seen = new Set([...kept, ...tasks].flatMap((x) => x.cards ?? []));
  const extra = w.cards.filter((c) => w.reviews[c.id]?.last === w.now && !seen.has(c.id));
  const extraMin = Math.round(extra.reduce((a, c) => a + cost(c, Math.max(0, w.reviews[c.id].n - 1)), 0));
  const used = [...kept, ...tasks].reduce((a, x) => a + x.minutes, 0) + extraMin, left = minutesOn(w.settings, w.now) - used;
  // Por menos de 10 minutos no merece la pena poner nada más.
  const rest = replan(w, used > 0 && left < 10 ? 0 : left, stamp);
  return extra.length ? [{ id: `${w.now}:hecho:${stamp}`, title: 'Ya hecho hoy', sub: extra.length === 1 ? '1 ficha' : `${extra.length} fichas`, icon: 'check', minutes: Math.max(1, extraMin), cards: extra.map((c) => c.id) }, ...rest] : rest;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const round5 = (n: number) => Math.ceil(n / 5) * 5;
const q = (s: string) => `«${s}»`;
const list = (l: string[]) => (l.length > 3 ? `${l.slice(0, 3).join(', ')} y ${l.length - 3} más` : l.join(', '));
const onDay = (w: World, d: string) => (d === w.now ? 'hoy' : d === addDays(w.now, 1) ? 'mañana' : `el ${dayLabel(d).toLowerCase()}`);
const Cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** «Pásame lo que no he terminado hoy a mañana»: se entiende aquí, sin gastar Gemini ni depender de él. Ante cualquier matiz, no. */
export function wantsCarry(text: string): boolean {
  const t = text.toLowerCase().normalize('NFC');
  return t.length <= 120 && /(^|[^a-zñáéíóú])(p[aá]s|mu[eé]v|mov|d[eé]j|traslad|cambi)/.test(t) && /(a|para) mañana(?![a-zñ])/.test(t)
    && /no (he|haya|hay|me ha|me haya)\b.*(termin|acab|hech|complet|dado tiempo)|sin (hacer|terminar|acabar)|pendiente|lo que (me )?(falt|qued)|(lo|todo) de hoy|todo/.test(t)
    && !/\d|menos|excepto|salvo|solo|sólo|ayer|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|pasado mañana|no (me )?(lo )?(pas|muev|cambi)/.test(t);
}

/** Errores que se le enseñan tal cual al usuario. */
export class Doubt extends Error {}

export function propose(w0: World, orders: Order[], stamp: string): Proposal {
  let w = w0;
  const lines: string[] = [], warnings: string[] = [];
  const nowMin = toMin(w0.clock);
  let day = w0.now, easy = false, n = 0;

  const patchDay = (d: string, p: Partial<Day>) => { w = { ...w, days: { ...w.days, [d]: { ...(w.days[d] ?? { id: d, seconds: 0 }), ...p } } }; };
  const special = (d: string, m: number) => { w = { ...w, settings: { ...w.settings, special: { ...w.settings.special, [d]: Math.max(0, Math.min(720, Math.round(m))) } } }; };
  const putTask = (t: Task) => { w = { ...w, tasks: [...w.tasks.filter((x) => x.id !== t.id), t] }; };
  const newId = () => `${stamp}-${n++}`;
  // Hoy trabajamos siempre sobre un plan fijado.
  const fix = () => { if (!frozen(w)) patchDay(w.now, { plan: planOf(w).byDay[w.now] ?? [] }); };
  const pending = () => { fix(); return sessionsOf(w, w.now, planOf(w)).filter((s) => !isDone(w, s)); };
  /** Lo que falta de una lista de fichas: las ya hechas hoy no se vuelven a poner. */
  const left = (x: { cards?: string[]; minutes: number }) => {
    const all = x.cards ?? [], cards = all.filter((c) => w.reviews[c]?.last !== w.now);
    return { cards, minutes: all.length ? Math.max(1, Math.round((x.minutes * cards.length) / all.length)) : x.minutes };
  };
  const examOf = (cards: string[] | undefined, subject?: string) => w.subjects.find((x) => x.id === (subject ?? w.cards.find((c) => c.id === cards?.[0])?.subject))?.exam;
  const skip = (ids: string[]) => patchDay(w.now, { skipped: [...new Set([...(w.days[w.now]?.skipped ?? []), ...ids])] });

  const dateOf = (o: Order, def?: string) => {
    const d = o.date ?? def;
    if (!d || !DATE.test(d) || addDays(d, 0) !== d) throw new Doubt('No me queda claro qué día es. ¿Me lo dices con la fecha?');
    if (d < w.now) throw new Doubt('Ese día ya ha pasado. ¿Qué día quieres decir?');
    if (diff(w.now, d) > 400) throw new Doubt('Ese día queda demasiado lejos para el plan.');
    return d;
  };
  const timeOf = (o: Order) => { if (!o.time || !TIME.test(o.time)) throw new Doubt('¿A qué hora?'); return o.time; };
  const minsOf = (o: Order, max = 720) => { if (typeof o.minutes !== 'number' || !(o.minutes >= 0) || o.minutes > max) throw new Doubt('¿Cuántos minutos?'); return Math.round(o.minutes); };
  /** La hora a la que seguir hoy, sin poner nada en el pasado. */
  const touch = () => { const r = w.days[w.now]?.resume ?? w.settings.startTime; if (nowMin > toMin(r)) patchDay(w.now, { resume: toTime(round5(nowMin)) }); };
  /** Saca de hoy lo que no cabe antes de la noche. */
  const trim = () => {
    const out = slotsOf(w, w.now, planOf(w)).filter((x) => x.s && !x.done && x.from! + x.minutes > LATEST);
    if (!out.length) return;
    skip(out.map((x) => x.key));
    lines.push(`No cabe antes de las ${toTime(LATEST)}: ${list(out.map((x) => q(x.s!.title)))}. Vuelve a la lista de los próximos días.`);
  };
  const end = () => {
    const x = slotsOf(w, w.now, planOf(w)).filter((s) => !s.done && s.t?.kind !== 'busy' && s.minutes && s.from !== null);
    if (x.length) lines.push(`Terminarías hoy sobre las ${toTime(Math.max(...x.map((s) => s.from! + s.minutes)))}.`);
  };
  const setToday = (minutes: number) => {
    fix();
    const plan = replan(w, minutes, stamp + n++);
    patchDay(w.now, { plan, skipped: [] });
    special(w.now, (w.days[w.now]?.seconds ?? 0) / 60 + minutes);
    touch();
  };
  const examName = (d: string) => w.subjects.find((s) => s.exam === d)?.name;

  for (const o of orders.slice(0, 12)) {
    if (o.type === 'easy') { easy = true; continue; }

    if (o.type === 'pause') {
      const at = o.time ? toMin(timeOf(o)) : nowMin + minsOf(o);
      if (at < nowMin) throw new Doubt(`Las ${o.time} ya han pasado. ¿A qué hora vuelves?`);
      if (!pending().length) { lines.push('Hoy no te queda nada pendiente de la app, así que no hay nada que retrasar.'); continue; }
      const back = round5(at);
      if (back >= LATEST) { skip(pending().map((s) => s.id)); lines.push('Vuelves muy tarde: paso lo pendiente de hoy a los próximos días.'); continue; }
      patchDay(w.now, { resume: toTime(back) });
      lines.push(`Sigues a las ${toTime(back)}.`);
      trim(); end();
    } else if (o.type === 'skip_day') {
      const d = dateOf(o, w.now);
      day = d;
      if (d === w.now) {
        const p = pending();
        if (p.length) {
          skip(p.map((s) => s.id));
          lines.push(`Quito de hoy ${p.length === 1 ? 'una tarea' : `${p.length} tareas`} (${fmtMin(p.reduce((a, s) => a + s.minutes, 0))}). Las fichas vuelven a la lista y se reparten en los próximos días.`);
        } else lines.push('Hoy ya no te queda nada pendiente de la app.');
      } else { special(d, 0); lines.push(`${Cap(onDay(w, d))} no estudias. Lo reparto en los demás días.`); }
      const mine = w.tasks.filter((t) => t.date === d && !t.done && (t.kind === 'mock' || t.kind === 'study' || t.kind === 'task'));
      if (mine.length) warnings.push(`${Cap(onDay(w, d))} sigue en pie lo que tenías apuntado: ${list(mine.map((t) => q(t.title)))}. Si quieres, dime a qué día lo paso.`);
    } else if (o.type === 'minutes') {
      const d = dateOf(o, w.now), m = minsOf(o);
      day = d;
      if (d === w.now) { setToday(m); lines.push(`Rehago lo que queda de hoy para ${fmtMin(m)}.`); trim(); end(); }
      else { special(d, m); lines.push(`${Cap(onDay(w, d))} tendrás ${fmtMin(m)} de estudio en vez de ${fmtMin(minutesOn(w0.settings, d))}.`); }
    } else if (o.type === 'extra') {
      const d = dateOf(o, w.now), m = minsOf(o);
      day = d;
      if (d === w.now) { const left = pending().reduce((a, s) => a + s.minutes, 0); setToday(left + m); lines.push(`Añado ${fmtMin(m)} a lo que queda de hoy.`); trim(); end(); }
      else { const old = minutesOn(w.settings, d); special(d, old + m); lines.push(`${Cap(onDay(w, d))} pasa de ${fmtMin(old)} a ${fmtMin(old + m)}.`); }
    } else if (o.type === 'start') {
      const d = dateOf(o, w.now), t = timeOf(o);
      day = d;
      if (d === w.now && toMin(t) < nowMin) throw new Doubt(`Las ${t} ya han pasado. ¿A qué hora empiezas?`);
      if (d === w.now) fix();
      patchDay(d, { resume: t });
      lines.push(`${Cap(onDay(w, d))} ${d === w.now ? 'sigues' : 'empiezas'} a las ${t}.`);
      if (d === w.now) { trim(); end(); }
    } else if (o.type === 'start_always') {
      const t = timeOf(o);
      lines.push(`A partir de ahora empiezas a las ${t} en vez de a las ${w.settings.startTime}.`);
      w = { ...w, settings: { ...w.settings, startTime: t } };
    } else if (o.type === 'appointment') {
      const d = dateOf(o, w.now), t = timeOf(o), m = o.minutes ? minsOf(o) : 60;
      day = d;
      const from = toMin(t), clash = w.tasks.filter((x) => x.date === d && x.time && x.minutes && !x.done && toMin(x.time) < from + m && toMin(x.time) + x.minutes > from);
      if (d === w.now) fix();
      putTask({ id: newId(), date: d, time: t, minutes: m, title: o.title?.trim().slice(0, 80) || 'Compromiso', kind: 'busy' });
      lines.push(`Apunto ${q(o.title?.trim().slice(0, 80) || 'Compromiso')} ${onDay(w, d)} a las ${t} (${fmtMin(m)}${o.minutes ? '' : ', si dura otra cosa dímelo'}).`);
      if (clash.length) warnings.push(`A esa hora ya tenías ${list(clash.map((x) => q(x.title)))}.`);
      if (examName(d)) warnings.push(`Ese día tienes el examen de ${examName(d)}.`);
      if (d === w.now) { touch(); trim(); }
    } else if (o.type === 'task') {
      const d = dateOf(o, w.now), title = o.title?.trim().slice(0, 80);
      if (!title) throw new Doubt('¿Qué te apunto?');
      day = d;
      const m = o.minutes ? minsOf(o) : 30;
      if (d === w.now) fix();
      putTask({ id: newId(), date: d, title, kind: 'task', minutes: m, ...(o.time ? { time: timeOf(o) } : {}) });
      lines.push(`Apunto ${q(title)} ${onDay(w, d)}${o.time ? ` a las ${o.time}` : ''} (${fmtMin(m)}).`);
    } else if (o.type === 'carry') {
      const d = dateOf(o, addDays(w.now, 1));
      if (d === w.now) throw new Doubt('¿A qué día paso lo que te queda de hoy?');
      day = d;
      const moved: string[] = [], stay: string[] = [];
      const late = (ex?: string) => !!ex && d >= ex;
      const mine = w.tasks.filter((t) => t.date === w.now && !t.done && (t.kind === 'study' || t.kind === 'task' || t.kind === 'mock'));
      for (const s of pending()) {
        if (late(examOf(s.cards))) { stay.push(s.title); continue; }
        skip([s.id]);
        putTask({ id: newId(), date: d, title: s.title, kind: 'study', note: s.sub, ...left(s) });
        moved.push(s.title);
      }
      for (const t of mine) {
        const part = t.kind === 'study' && t.cards?.length ? left(t) : undefined;
        if (part && !part.cards.length) continue; // ya está hecha, aunque no esté marcada
        if (late(examOf(t.cards, t.subject))) { stay.push(t.title); continue; }
        putTask({ ...t, date: d, ...part });
        moved.push(t.title);
      }
      if (stay.length) warnings.push(`No muevo ${list(stay.map(q))}: para entonces ya habrá pasado el examen.`);
      if (!moved.length) { if (!stay.length) lines.push('Hoy ya no te queda nada pendiente.'); else lines.push('No he podido mover nada.'); continue; }
      lines.push(`Paso ${d === addDays(w.now, 1) ? 'a mañana' : `al ${longDay(d).toLowerCase()}`} lo que te queda de hoy: ${list(moved.map(q))}.`);
      const total = slotsOf(w, d, planOf(w)).filter((x) => !x.done && x.t?.kind !== 'busy').reduce((a, x) => a + x.minutes, 0), usual = minutesOn(w.settings, d);
      if (total > usual + 5) warnings.push(`${Cap(onDay(w, d))} se te juntan ${fmtMin(total)}, y tenías previstos ${fmtMin(usual)}.`);
    } else if (o.type === 'move' || o.type === 'remove') {
      const plan = planOf(w), t = w.tasks.find((x) => x.id === o.id);
      if (t?.kind === 'exam') throw new Doubt('El examen no lo toco. Si ha cambiado de fecha, cámbialo tú desde el calendario.');
      let s: Session | undefined, src = w.now;
      if (!t) for (let i = 0; i < 28 && !s; i++) { src = addDays(w.now, i); s = sessionsOf(w, src, plan).find((x) => x.id === o.id); }
      if (!t && !s) throw new Doubt('No encuentro esa tarea en tu calendario. ¿Me dices cuál es?');
      const title = t?.title ?? s!.title;
      if (o.type === 'remove') {
        day = t?.date ?? src;
        if (t) w = { ...w, tasks: w.tasks.filter((x) => x.id !== t.id) };
        else if (src === w.now) { fix(); skip([s!.id]); } else throw new Doubt('Esa sesión la pone la app sola. Puedo pasarla a otro día o quitarte minutos de ese día.');
        lines.push(`Quito ${q(title)} de ${onDay(w, day)}.${s ? ' Sus fichas vuelven a la lista.' : ''}`);
        if (t?.kind === 'mock') warnings.push('Es un simulacro: te conviene hacerlo antes del examen. Mejor pásalo a otro día.');
      } else {
        const d = dateOf(o, t?.date ?? src);
        day = d;
        const time = o.time ? timeOf(o) : undefined;
        const ex = examOf(t?.cards ?? s?.cards, t?.subject);
        if (ex && d >= ex) throw new Doubt('Ese día ya no sirve: el examen es ese día o antes.');
        if (t) putTask({ ...t, date: d, time: time ?? t.time });
        else {
          if (w.now === src || w.now === d) fix();
          if (src === w.now) skip([s!.id]);
          putTask({ id: newId(), date: d, title, kind: 'study', note: s!.sub, ...(src === w.now && !isDone(w, s!) ? left(s!) : { minutes: s!.minutes, cards: s!.cards }), ...(time ? { time } : {}) });
        }
        lines.push(`Paso ${q(title)} ${d === w.now ? 'a hoy' : d === addDays(w.now, 1) ? 'a mañana' : `al ${longDay(d).toLowerCase()}`}${time ? ` a las ${time}` : ''}.`);
      }
    }
  }

  const { patch, undo } = compare(w0, w);
  const changes = !!(patch.put.length || patch.del.length || Object.keys(patch.days).length || Object.keys(patch.special).length || patch.startTime);
  const after = planOf(w);
  if (changes) {
    const before = planOf(w0), k = after.shortKey - before.shortKey, all = after.short - before.short;
    if (k > 0) warnings.push(`Con este cambio, ${k} ${k === 1 ? 'ficha muy importante más no llegaría' : 'fichas muy importantes más no llegarían'} a ${w.settings.minReviews} repasos antes del examen. Para recuperarlo, dime por ejemplo «añade 30 min mañana».`);
    else if (all >= 5) warnings.push(`Con este cambio, ${all} fichas más no llegarían a ${w.settings.minReviews} repasos, pero ninguna es de las muy importantes.`);
  }
  const preview = slotsOf(w, day, after).filter((x) => !x.done).map((x) => ({ time: x.from === null ? '' : toTime(x.from), title: x.s?.title ?? x.t!.title, busy: x.t?.kind === 'busy' }));
  return { lines, warnings, patch, undo, day, preview, easy, changes };
}

/** Qué hay que guardar para pasar de «a» a «b», y qué para volver. */
function compare(a: World, b: World): { patch: Patch; undo: Patch } {
  const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
  const one = (x: World, y: World): Patch => {
    const old = new Map(x.tasks.map((t) => [t.id, t])), ids = new Set(y.tasks.map((t) => t.id));
    const days: Patch['days'] = {}, special: Patch['special'] = {};
    for (const d of new Set([...Object.keys(x.days), ...Object.keys(y.days)])) {
      const p: Partial<Day> = {};
      for (const f of ['plan', 'skipped', 'resume'] as const) if (!same(x.days[d]?.[f], y.days[d]?.[f])) Object.assign(p, { [f]: y.days[d]?.[f] });
      if (Object.keys(p).length) days[d] = p;
    }
    for (const d of new Set([...Object.keys(x.settings.special), ...Object.keys(y.settings.special)])) if (x.settings.special[d] !== y.settings.special[d]) special[d] = y.settings.special[d];
    return {
      put: y.tasks.filter((t) => !same(old.get(t.id), t)), del: x.tasks.filter((t) => !ids.has(t.id)).map((t) => t.id), days, special,
      ...(x.settings.startTime !== y.settings.startTime ? { startTime: y.settings.startTime } : {}),
    };
  };
  return { patch: one(a, b), undo: one(b, a) };
}

/** Lo que ve Gemini: calendario y cifras, con nombres cortos para cada tarea. Sin notas, respuestas ni fichas. */
export function brief(w: World): { text: string; ids: Record<string, string> } {
  const plan = planOf(w), ids: Record<string, string> = {}, out: string[] = [];
  let k = 0;
  out.push(`AHORA: ${longDay(w.now)} de ${w.now.slice(0, 4)} (${w.now}), ${w.clock}. Hora habitual de empezar: ${w.settings.startTime}.`);
  const ex = w.subjects.filter((s) => s.exam && s.exam >= w.now).sort((a, b) => a.exam!.localeCompare(b.exam!));
  for (const s of ex) out.push(`EXAMEN: ${s.name}, ${longDay(s.exam!)} (${s.exam}) ${s.examTime ?? ''}, faltan ${diff(w.now, s.exam!)} días.`);
  const live = w.cards.filter((c) => !c.draft), seen = live.filter((c) => w.reviews[c.id]).length;
  out.push(`CIFRAS: ${live.length} fichas, ${seen} vistas alguna vez. Con el plan actual, ${plan.short} no llegarán a ${w.settings.minReviews} repasos antes del examen (${plan.shortKey} muy importantes). Tiene ${Math.round(plan.havePerDay)} min al día de media; para llegar a todo harían falta ${Math.round(plan.needPerDay)}. Hoy ha estudiado ${Math.floor((w.days[w.now]?.seconds ?? 0) / 60)} min.`);
  const last = Math.max(14, Math.min(28, ex[0] ? diff(w.now, ex[0].exam!) + 1 : 14));
  out.push('CALENDARIO (id | hora | tarea | minutos):');
  for (let i = 0; i < last; i++) {
    const d = addDays(w.now, i);
    out.push(`${d} ${longDay(d)}${i === 0 ? ' (HOY)' : i === 1 ? ' (MAÑANA)' : ''}: ${minutesOn(w.settings, d)} min de estudio previstos`);
    for (const x of slotsOf(w, d, plan)) {
      const id = 'T' + ++k;
      ids[id] = x.key;
      const kind = x.t ? { study: 'estudio', task: 'tarea', exam: 'EXAMEN', deadline: 'entrega', mock: 'simulacro', busy: 'compromiso' }[x.t.kind] : 'app';
      out.push(`  ${id} | ${x.from === null ? '-' : toTime(x.from)} | ${x.s?.title ?? x.t!.title} (${kind}${x.done ? ', hecha' : ''}) | ${x.minutes}`);
    }
  }
  return { text: out.join('\n'), ids };
}
