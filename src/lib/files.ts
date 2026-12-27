import type { Card, Pack, Subject, Task } from '../types';
import { addTime } from './dates';

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const KINDS = ['def', 'thm', 'proof', 'example', 'error', 'exercise'];

export function parsePack(text: string): Pack {
  let p: Pack;
  try { p = JSON.parse(text); } catch { throw new Error('El archivo no se puede leer. ¿Seguro que es el de las fichas (.json)?'); }
  if (p?.app !== 'estudio' || p.version !== 1) throw new Error('Este archivo no es de Estudio.');
  if (!Array.isArray(p.subjects) || !Array.isArray(p.cards)) throw new Error('Al archivo le faltan las asignaturas o las fichas.');
  const topics = new Set(p.subjects.flatMap((s) => s.topics.map((t) => s.id + '/' + t.id)));
  const ids = new Set<string>();
  for (const c of p.cards) {
    if (!c.id || !c.title || !KINDS.includes(c.kind) || !Array.isArray(c.keys) || !Array.isArray(c.hints) || !(c.minutes > 0)) throw new Error(`La ficha «${c.title || c.id}» está incompleta.`);
    if (!topics.has(c.subject + '/' + c.topic)) throw new Error(`La ficha «${c.title}» es de un tema que no existe.`);
    if (ids.has(c.id)) throw new Error(`La ficha «${c.id}» está repetida.`);
    ids.add(c.id);
  }
  return p;
}

/** Para compartir una asignatura: solo las fichas, sin tus notas ni tu calendario. */
export const sharePack = (s: Subject, cards: Card[]): Pack => ({
  app: 'estudio', version: 1, subjects: [s], cards: cards.filter((c) => c.subject === s.id && !c.draft).map(({ flagged: _, folders: _f, off: _o, idea: _i, ...c }) => c),
});

/** Al volver a importar una ficha que ya tienes, se queda lo que has puesto tú: la marca, las carpetas, tu idea y si está descartada. */
export const keepMine = (c: Card, old?: Card): Card => (old ? { ...c, flagged: c.flagged ?? old.flagged, folders: old.folders ?? c.folders, off: old.off, idea: old.idea ?? c.idea } : c);

/** Archivo de calendario (.ics) para el iPhone. */
export function toICS(t: Pick<Task, 'id' | 'date' | 'time' | 'title' | 'minutes' | 'note'>): string {
  const esc = (s: string) => s.replace(/[\\;,]/g, (m) => '\\' + m).replace(/\n/g, '\\n');
  const d = t.date.replace(/-/g, '');
  const h = (x: string) => x.replace(':', '') + '00';
  const when = t.time
    ? [`DTSTART:${d}T${h(t.time)}`, `DTEND:${d}T${h(addTime(t.time, t.minutes || 60))}`]
    : [`DTSTART;VALUE=DATE:${d}`];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Estudio//ES', 'BEGIN:VEVENT', `UID:${t.id}@estudio`, `DTSTAMP:${stamp}`, ...when, `SUMMARY:${esc(t.title)}`, ...(t.note ? [`DESCRIPTION:${esc(t.note)}`] : []), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
