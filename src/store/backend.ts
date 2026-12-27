import { collection, deleteDoc, doc, getDoc, getDocFromCache, getDocs, onSnapshot, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';

export type Coll = 'cards' | 'reviews' | 'subjects' | 'tasks' | 'days' | 'attempts' | 'settings' | 'sheets' | 'ink' | 'docs' | 'parts' | 'notes';
type Doc = { id: string } & Record<string, unknown>;

export interface Backend {
  subscribe(coll: Coll, cb: (docs: Doc[]) => void, onError?: (e: Error) => void): () => void;
  put(coll: Coll, d: Doc): Promise<void>;
  putMany(coll: Coll, ds: Doc[], onProgress?: (n: number) => void): Promise<void>;
  remove(coll: Coll, id: string): Promise<void>;
  /** Un documento suelto. Con «rev», vale la copia del dispositivo si es de esa versión. */
  get(coll: Coll, id: string, rev?: number): Promise<Doc | null>;
  all(coll: Coll): Promise<Doc[]>;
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
      const n = c === 'ink' ? 8 : 400; // las hojas pesan más, y un lote no puede pasar de 10 MB
      for (let i = 0; i < ds.length; i += n) {
        const b = writeBatch(db!);
        for (const d of ds.slice(i, i + n)) b.set(doc(col(c), d.id), clean(d));
        await b.commit();
        onProgress?.(Math.min(ds.length, i + n));
      }
    },
    async remove(c, id) {
      await deleteDoc(doc(col(c), id));
    },
    async get(c, id, rev) {
      const ref = doc(col(c), id);
      if (rev !== undefined) { const s = await getDocFromCache(ref).catch(() => null); if (s?.exists() && s.data().rev === rev) return { ...(s.data() as Doc), id }; }
      const s = await getDoc(ref);
      return s.exists() ? { ...(s.data() as Doc), id } : null;
    },
    async all(c) { return (await getDocs(col(c))).docs.map((d) => ({ ...(d.data() as Doc), id: d.id })); },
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
    async get(c, id) { return read(c).find((x) => x.id === id) ?? null; },
    async all(c) { return read(c); },
  };
}
