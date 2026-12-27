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
