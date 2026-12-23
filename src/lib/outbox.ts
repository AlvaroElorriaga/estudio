/** Respuestas que esperan a Claude. Van en IndexedDB porque las fotos no caben en localStorage. */
import { useSyncExternalStore } from 'react';
import type { Pending } from './claude';

let list: Pending[] = [];
const subs = new Set<() => void>();
const set = (l: Pending[]) => { list = l.slice().sort((a, b) => a.at.localeCompare(b.at)); subs.forEach((f) => f()); };

let opening: Promise<IDBDatabase> | undefined;
const open = () => (opening ??= new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('estudio-claude', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('pending', { keyPath: 'code' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { opening = undefined; no(r.error); };
}));
const run = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void) => {
  const db = await open();
  return new Promise<T>((ok, no) => {
    const t = db.transaction('pending', mode), r = f(t.objectStore('pending'));
    t.oncomplete = () => ok(r?.result as T);
    t.onerror = t.onabort = () => no(new Error('No se pudo guardar la respuesta en este dispositivo. ¿Queda espacio?'));
  });
};
if (typeof indexedDB !== 'undefined') void run<Pending[]>('readonly', (s) => s.getAll()).then(set, () => { /* sin almacén: se empieza vacío */ });

export async function save(ps: Pending[]) {
  await run('readwrite', (s) => { ps.forEach((p) => s.put(p)); });
  const codes = new Set(ps.map((p) => p.code));
  set([...list.filter((p) => !codes.has(p.code)), ...ps]);
}
export async function remove(codes: string[]) {
  await run('readwrite', (s) => { codes.forEach((c) => s.delete(c)); });
  set(list.filter((p) => !codes.includes(p.code)));
}
export const pendings = () => list;
export const useOutbox = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, pendings);
