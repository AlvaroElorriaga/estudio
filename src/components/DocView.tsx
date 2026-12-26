import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../store/Store';
import { decode, drawPage, type Stroke } from '../lib/ink';
import { fit, openPages, type PageSource } from '../lib/pages';
import type { StudyDoc } from '../types';

export const ZOOM = [1, 1.5, 2, 3];
const NONE: Stroke[] = [];

/** Abre un documento guardado, con lo que hayas escrito encima. */
export function useDoc(d: StudyDoc | undefined) {
  const { loadDoc, loadMarks } = useStore();
  const [data, setData] = useState<Uint8Array<ArrayBuffer> | null>(null);
  const [src, setSrc] = useState<PageSource | null>(null);
  const [marks, setMarks] = useState<Record<string, Stroke[]> | null>(null);
  const [err, setErr] = useState('');
  const [errInk, setErrInk] = useState('');
  const pending = d?.uploading;
  useEffect(() => {
    let on = true, s: PageSource | undefined;
    setData(null); setSrc(null); setErr('');
    if (d && !pending) void (async () => {
      const b = await loadDoc(d);
      if (!on) return;
      setData(b);
      s = await openPages(b, d.mime);
      if (on) setSrc(s); else s.close();
    })().catch((e) => on && setErr((e as Error).message));
    return () => { on = false; s?.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d?.id, pending]);
  // Lo escrito se vuelve a leer cuando cambia, también si ha sido en otro dispositivo.
  const key = d ? d.id + JSON.stringify(d.marks ?? {}) : '';
  const had = useRef<{ id?: string; revs: Record<string, number>; l: Record<string, Stroke[]> }>({ revs: {}, l: {} });
  useEffect(() => {
    if (!d) return;
    let on = true;
    if (had.current.id !== d.id) { had.current = { id: d.id, revs: {}, l: {} }; setMarks(null); }
    const { revs, l } = had.current, want = d.marks ?? {};
    loadMarks(d, Object.keys(want).filter((i) => revs[i] !== want[i])).then((got) => {
      if (!on) return;
      const all = Object.fromEntries(Object.keys(want).map((i) => [i, i in got ? decode(got[i]) : l[i]]));
      had.current = { id: d.id, revs: want, l: all };
      setMarks(all); setErrInk('');
    }).catch((e) => on && setErrInk((e as Error).message));
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const list = useMemo(() => Array.from({ length: src?.count ?? 0 }, (_, i) => marks?.[i] ?? NONE), [src, marks]);
  return { data, src, marks, list, err, errInk };
}

/** Las páginas de un documento, con lo que has escrito encima. */
export const DocView = ({ src, marks, zoom }: { src: PageSource; marks: Stroke[][]; zoom: number }) => (
  <div className="doc"><div className="doc-pages">{Array.from({ length: src.count }, (_, i) => <Page key={i} src={src} i={i} strokes={marks[i]} zoom={zoom} />)}</div></div>
);

function Page({ src, i, strokes, zoom }: { src: PageSource; i: number; strokes?: Stroke[]; zoom: number }) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null);
  const [ratio, setRatio] = useState(1.414);
  const [near, setNear] = useState(i < 2);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = box.current!;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '900px' });
    const ro = new ResizeObserver(() => setW(Math.round(el.clientWidth)));
    io.observe(el); ro.observe(el);
    return () => { io.disconnect(); ro.disconnect(); };
  }, []);
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    // Lejos de la vista se vacía, para no gastar memoria.
    if (!near || !w) { c.width = c.height = 0; return; }
    let on = true;
    void (async () => {
      const r = await src.ratio(i);
      if (!on) return;
      setRatio(r);
      const bg = await src.render(i, fit(w, r));
      if (on) drawPage(c, strokes ?? [], 0, bg.width, bg);
      bg.width = bg.height = 0;
    })().catch(() => { /* se cerró el documento */ });
    return () => { on = false; };
  }, [src, i, near, w, strokes]);
  return <div ref={box} className="doc-page" style={{ width: `${zoom * 100}%`, aspectRatio: `1 / ${ratio}` }}><canvas ref={cv} role="img" aria-label={`Página ${i + 1}`} /></div>;
}
