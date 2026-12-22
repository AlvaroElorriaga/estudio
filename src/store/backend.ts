import { collection, deleteDoc, doc, onSnapshot, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';

export type Coll = 'cards' | 'reviews' | 'subjects' | 'tasks' | 'days' | 'attempts' | 'settings';
type Doc = { id: string } & Record<string, unknown>;

export interface Backend {
  subscribe(coll: Coll, cb: (docs: Doc[]) => void, onError?: (e: Error) => void): () => void;
  put(coll: Coll, d: Doc): Promise<void>;
  putMany(coll: Coll, ds: Doc[], onProgress?: (n: number) => void): Promise<void>;
  remove(coll: Coll, id: string): Promise<void>;
}

/** Quita los campos undefined, que Firestore no acepta. */
function clean<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

export function firestoreBackend(uid: string): Backend {
  const col = (c: Coll) => collection(db!, 'users', uid, c);
  return {
    subscribe(c, cb, onError) {
      return onSnapshot(col(c), (snap) => cb(snap.docs.map((d) => ({ ...(d.data() as Doc), id: d.id }))), (e) => onError?.(e));
    },
    async put(c, d) {
      await setDoc(doc(col(c), d.id), clean(d));
    },
    async putMany(c, ds, onProgress) {
      // Firestore admite hasta 500 escrituras por lote
      for (let i = 0; i < ds.length; i += 400) {
        const b = writeBatch(db!);
        for (const d of ds.slice(i, i + 400)) b.set(doc(col(c), d.id), clean(d));
        await b.commit();
        onProgress?.(Math.min(ds.length, i + 400));
      }
    },
    async remove(c, id) {
      await deleteDoc(doc(col(c), id));
    },
  };
}

/** Modo prueba: todo en este dispositivo (localStorage). */
export function localBackend(): Backend {
  const subs = new Map<Coll, Set<(docs: Doc[]) => void>>();
  const key = (c: Coll) => 'estudio:' + c;
  const read = (c: Coll): Doc[] => JSON.parse(localStorage.getItem(key(c)) || '[]');
  const emit = (c: Coll) => subs.get(c)?.forEach((cb) => cb(read(c)));
  const write = (c: Coll, all: Doc[]) => { localStorage.setItem(key(c), JSON.stringify(all)); emit(c); };
  return {
    subscribe(c, cb) {
      if (!subs.has(c)) subs.set(c, new Set());
      subs.get(c)!.add(cb);
      setTimeout(() => cb(read(c)));
      return () => subs.get(c)!.delete(cb);
    },
    async put(c, d) {
      write(c, [...read(c).filter((x) => x.id !== d.id), clean(d)]);
    },
    async putMany(c, ds, onProgress) {
      const ids = new Set(ds.map((d) => d.id));
      write(c, [...read(c).filter((x) => !ids.has(x.id)), ...ds.map(clean)]);
      onProgress?.(ds.length);
    },
    async remove(c, id) {
      write(c, read(c).filter((x) => x.id !== id));
    },
  };
}
