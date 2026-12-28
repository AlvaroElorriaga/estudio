import type { Note, Todo } from '../types';

export const pendingOf = (n?: Note): Todo[] => (n?.items ?? []).filter((x) => !x.done);

/** El último día anterior con tareas sin hacer. */
export function lastPending(notes: Record<string, Note>, now: string): Note | undefined {
  return Object.values(notes).filter((n) => /^\d{4}-/.test(n.id) && n.id < now && pendingOf(n).length).sort((a, b) => b.id.localeCompare(a.id))[0];
}

/** Pasa a otro día lo que quedó sin hacer. Lo hecho se queda donde estaba. */
export function carry(from: Note, to: Note): [Note, Note] {
  return [{ ...from, items: from.items!.filter((x) => x.done) }, { ...to, items: [...(to.items ?? []), ...pendingOf(from)] }];
}

export interface Block { title?: string; body: string }
/** Parte un post-it por sus títulos: una línea que empieza en **negrita** y va seguida de una lista. */
export function blocks(text: string): Block[] {
  const out: Block[] = [], ls = text.split('\n');
  let cur: { title?: string; l: string[] } = { l: [] };
  const push = () => { const body = cur.l.join('\n').trim(); if (cur.title || body) out.push({ title: cur.title, body }); };
  ls.forEach((l, i) => {
    if (/^\s*\*\*.+?\*\*/.test(l) && /^\s*[-•]\s/.test(ls.slice(i + 1).find((x) => x.trim()) ?? '')) { push(); cur = { title: l.trim(), l: [] }; } else cur.l.push(l);
  });
  push();
  return out;
}
