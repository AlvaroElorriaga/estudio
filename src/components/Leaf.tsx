import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { drawPage, drawStroke, type Stroke } from '../lib/ink';
import { fit, type PageSource } from '../lib/pages';

/** Lo que la hoja necesita de cada página mientras escribes, sin esperar a React. */
export interface LeafApi {
  el: HTMLDivElement;
  paint(s: Stroke[]): void;
  /** Un trazo nuevo se pinta encima, sin repintar lo demás. «all»: la página ya con él. */
  add(s: Stroke, all: Stroke[]): void;
}
interface Props { i: number; strokes: Stroke[]; paper: number; width: number; ratio: number; src?: PageSource; leaves: Map<number, LeafApi>; onError(m: string): void }

/** Una página de la hoja. Lejos de la vista se vacía, para no gastar memoria. */
export const Leaf = memo(function Leaf({ i, strokes, paper, width, ratio, src, leaves, onError }: Props) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  const bg = useRef<{ k: number; cv: HTMLCanvasElement } | null>(null);
  const [shown, setShown] = useState(0);
  const drawn = useRef<{ s?: Stroke[]; k?: string }>({});
  const res = near ? fit(width, ratio) : 0;

  const paint = (s: Stroke[]) => {
    const c = cv.current;
    if (!c) return;
    const back = res && bg.current?.k === res ? bg.current.cv : undefined;
    if (!res || (src && !back)) { c.width = c.height = 0; drawn.current = {}; return; }
    const k = `${paper}/${res}`;
    if (drawn.current.s !== s || drawn.current.k !== k) drawPage(c, s, src ? 0 : paper, res, back);
    drawn.current = { s, k };
  };
  const last = useRef(paint); last.current = paint;
  useLayoutEffect(() => {
    leaves.set(i, {
      el: box.current!,
      paint: (s) => last.current(s),
      add: (s, all) => { drawStroke(cv.current!.getContext('2d')!, s); drawn.current = { ...drawn.current, s: all }; },
    });
    return () => { leaves.delete(i); };
  }, [i, leaves]);
  useEffect(() => {
    const el = box.current!;
    const io = new IntersectionObserver((l) => setNear(l.at(-1)!.isIntersecting), { root: el.closest('.pad-wrap'), rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const drop = () => { if (bg.current) bg.current.cv.width = bg.current.cv.height = 0; bg.current = null; };
    if (!src || !res) { drop(); return; }
    let on = true;
    src.render(i, res).then((c) => { if (!on) { c.width = c.height = 0; return; } drop(); bg.current = { k: res, cv: c }; setShown((n) => n + 1); }, () => on && onError('No se puede abrir esta página.'));
    return () => { on = false; };
  }, [src, i, res, onError]);
  useEffect(() => {
    paint(strokes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes, paper, res, src, shown]);

  return <div ref={box} className="paper" data-i={i} style={{ width, height: width * ratio }}><canvas ref={cv} role="img" aria-label={`Página ${i + 1}`} /></div>;
});
