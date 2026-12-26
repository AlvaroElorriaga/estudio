/** Documentos (PDF y fotos). En la nube van en trozos, porque Firestore no admite más de 1 MB por documento;
 *  en cada dispositivo se guarda una copia entera al subirlos o abrirlos, para tenerlos sin internet. */
import type { DocKind, StudyDoc } from '../types';
import { uid } from './dates';
import { toPart } from './ai';

export const MAX_MB = 20;
export const CHUNK = 900_000; // múltiplo de 4: cada trozo de base64 se puede leer suelto

export const split = (s: string, n = CHUNK) => { const out: string[] = []; for (let i = 0; i < s.length; i += n) out.push(s.slice(i, i + n)); return out; };
export function join(parts: string[]): Uint8Array<ArrayBuffer> {
  const bin = parts.map(atob), out = new Uint8Array(bin.reduce((a, b) => a + b.length, 0));
  let at = 0;
  for (const b of bin) { for (let i = 0; i < b.length; i++) out[at + i] = b.charCodeAt(i); at += b.length; }
  return out;
}
export const size = (n: number) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1).replace('.', ',')} MB`);
export const cleanName = (f: string) => f.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_\s]+/g, ' ').trim() || 'Documento';

const b64 = (f: Blob) => new Promise<string>((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',')[1] ?? '');
  r.onerror = () => no(new Error('No se pudo leer el archivo.'));
  r.readAsDataURL(f);
});

/** Prepara un archivo para guardarlo. Las fotos se reducen y pasan a JPG. */
export async function prepare(f: File, x: { name: string; kind: DocKind; topic?: string }): Promise<{ doc: StudyDoc; parts: string[] }> {
  const pdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
  if (f.size > MAX_MB * 1e6) throw new Error(`«${f.name}» pesa más de ${MAX_MB} MB.`);
  const data = pdf ? await b64(f) : (await toPart(f, 3000)).inline_data!.data;
  if (!data) throw new Error(`«${f.name}» está vacío.`);
  const parts = split(data);
  return { doc: { id: uid(), name: x.name.trim() || cleanName(f.name), kind: x.kind, ...(x.topic ? { topic: x.topic } : {}), at: new Date().toISOString(), mime: pdf ? 'application/pdf' : 'image/jpeg', size: Math.floor(data.length * 0.75), parts: parts.length }, parts };
}

let opening: Promise<IDBDatabase> | undefined;
const open = () => (opening ??= new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('estudio-docs', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('files');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { opening = undefined; no(r.error); };
}));
const run = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
  const db = await open();
  return new Promise<T>((ok, no) => { const t = db.transaction('files', mode), r = f(t.objectStore('files')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); });
};
// La copia del dispositivo es una comodidad: si falla, el documento sigue en la nube.
export const localGet = (id: string) => run<Uint8Array<ArrayBuffer> | undefined>('readonly', (s) => s.get(id)).catch(() => undefined);
export const localPut = (id: string, b: Uint8Array) => run('readwrite', (s) => s.put(b, id)).then(() => {}, () => {});
export const localDel = (id: string) => run('readwrite', (s) => s.delete(id)).then(() => {}, () => {});
