import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../store/Store';
import { decode, drawPage, type Stroke } from '../lib/ink';
import { GRADES, type InkSheet } from '../types';

export const short = (d: string) => d.slice(5).split('-').reverse().join('/');
export const gradeText = (s: InkSheet) => (s.score !== undefined ? String(s.score).replace('.', ',') : s.grade !== undefined ? GRADES[s.grade] : 'Sin nota');

/** Miniatura con la fecha y cómo te salió. */
export const Thumb = ({ s, title }: { s: InkSheet; title?: boolean }) => (
  <Link to={'/hoja/' + s.id} className="thumb" aria-label={`Hoja de ${s.title}, ${short(s.day)}, ${gradeText(s)}`}>
    {s.thumb ? <img src={s.thumb} alt="" /> : <span />}
    {title && <b className="small ell">{s.title}</b>}
    <span className="small"><i className={'dot' + (s.grade !== undefined ? ' g' + s.grade : ' none')} />{title ? gradeText(s) : `${short(s.day)} · ${gradeText(s)}`}</span>
  </Link>
);

export function useInk(s: InkSheet | undefined) {
  const { loadInk } = useStore();
  const [r, setR] = useState<{ pages?: Stroke[][]; err?: string }>({});
  const key = s ? s.id + s.pages.join() : '';
  useEffect(() => {
    let on = true;
    setR({});
    if (s) loadInk(s).then((l) => on && setR({ pages: l.map(decode).filter((p) => p.length) })).catch((e) => on && setR({ err: (e as Error).message }));
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return r;
}
export function Pages({ s }: { s: InkSheet }) {
  const { pages, err } = useInk(s);
  if (err) return <div className="note bad">{err}</div>;
  if (!pages) return <div className="empty">Abriendo la hoja…</div>;
  return <div className="stack">{pages.map((p, i) => <Page key={i} strokes={p} paper={s.paper} n={i + 1} />)}</div>;
}
function Page({ strokes, paper, n }: { strokes: Stroke[]; paper: number; n: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const c = ref.current; if (c) drawPage(c, strokes, paper, Math.min(1400, c.clientWidth * Math.min(2, devicePixelRatio || 1))); }, [strokes, paper]);
  return <canvas ref={ref} className="page-img" role="img" aria-label={`Página ${n}`} />;
}
