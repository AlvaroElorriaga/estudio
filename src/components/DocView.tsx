import { useEffect, useRef, useState } from 'react';
import { drawPage, type Stroke } from '../lib/ink';
import { fit, type PageSource } from '../lib/pages';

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
