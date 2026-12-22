import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../store/Store';
import { diff, uid } from '../lib/dates';
import { decode, drawPage, drawStroke, encode, erase, H, INKS, INK_NAMES, MAX_POINTS, PAPERS, points, toJpeg, W, type Stroke } from '../lib/ink';
import type { Card, InkSheet } from '../types';
import { Icon, Md } from './ui';

type Tool = 'pen' | 'marker' | 'eraser';
const pref = (k: string, d: number) => { try { return Number(localStorage.getItem('estudio:hoja:' + k) ?? d); } catch { return d; } };
const setPref = (k: string, v: number) => { try { localStorage.setItem('estudio:hoja:' + k, String(v)); } catch { /* nada */ } };
const WIDTHS = [5, 8, 13];

/** La hoja a medias de una ficha: la de hoy o ayer sin terminar. Las más viejas no se abren, para no ver la respuesta anterior. */
export function useDraft(card: string): InkSheet | undefined {
  const { sheets, now } = useStore();
  return sheets.find((s) => s.card === card && !s.done && diff(s.day, now) <= 1);
}

/** Hoja en blanco a pantalla completa. Se guarda sola mientras escribes. */
export function Pad({ card, sheet, onClose, extra }: { card: Card; sheet?: InkSheet; onClose: () => void; extra?: ReactNode }) {
  const st = useStore();
  const api = useRef(st); api.current = st;
  const [pages, setPages] = useState<Stroke[][] | null>(sheet ? null : [[]]);
  const [err, setErr] = useState('');
  const [at, setAt] = useState(0);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState(0); // cada hoja empieza en negro
  const [size, setSize] = useState(() => pref('grosor', 1));
  const [paper, setPaper] = useState(sheet?.paper ?? pref('papel', 0));
  const [finger, setFinger] = useState(() => !pref('lapiz', 0));
  const [question, setQuestion] = useState(true);
  const [undo, setUndo] = useState<{ at: number; s: Stroke[] }[]>([]);
  const [redo, setRedo] = useState<{ at: number; s: Stroke[] }[]>([]);
  const base = useRef<HTMLCanvasElement>(null), live = useRef<HTMLCanvasElement>(null), wrap = useRef<HTMLDivElement>(null);
  const [px, setPx] = useState(0);

  // Lo último, a mano para los gestos y para guardar, sin esperar a que se repinte la pantalla.
  const cur = useRef({ pages, at, tool, color, size, paper, finger });
  cur.current = { pages: cur.current.pages && pages ? cur.current.pages : pages, at, tool, color, size, paper, finger };
  const meta = useRef<InkSheet | undefined>(sheet);
  const dirty = useRef(new Set<number>());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (!sheet) return;
    let on = true;
    st.loadInk(sheet).then((l) => { if (!on) return; const p = l.map(decode); cur.current.pages = p; setPages(p); }).catch((e) => on && setErr((e as Error).message));
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const { pages: p, paper: pp } = cur.current;
    if (!p || !dirty.current.size) return;
    const s = api.current, first = p.findIndex((x) => x.length);
    if (first < 0) { if (meta.current) { s.deleteSheet(meta.current); meta.current = undefined; } dirty.current.clear(); return; }
    const rev = Date.now(), old = meta.current;
    const id = old?.id ?? uid();
    const revs = p.map((_, i) => (dirty.current.has(i) || !old?.pages[i] ? rev : old.pages[i]));
    revs.forEach((r, i) => { if (r === rev) s.saveInk({ id: `${id}_${i}`, rev, ink: encode(p[i]) }); });
    meta.current = { ...old, id, card: card.id, title: card.title, at: old?.at ?? new Date().toISOString(), day: old?.day ?? s.now, pages: revs, paper: pp, thumb: toJpeg(p[first], pp, 200, 0.6) };
    s.saveSheet(meta.current);
    dirty.current.clear();
  }, [card.id, card.title]);

  // Se guarda a los 3 segundos de parar, al salir y al cambiar de app.
  const change = useCallback((i: number, s: Stroke[]) => {
    const p = cur.current.pages!.slice(); p[i] = s;
    cur.current.pages = p; setPages(p);
    dirty.current.add(i);
    clearTimeout(timer.current); timer.current = setTimeout(flush, 3000);
  }, [flush]);
  const edit = useCallback((s: Stroke[], before?: Stroke[]) => {
    const i = cur.current.at, old = before ?? cur.current.pages![i];
    setUndo((u) => [...u.slice(-99), { at: i, s: old }]); setRedo([]);
    change(i, s);
  }, [change]);
  useEffect(() => {
    const hide = () => { if (document.hidden) flush(); };
    document.addEventListener('visibilitychange', hide); addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', hide); removeEventListener('pagehide', flush); flush(); };
  }, [flush]);

  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const f = () => setPx(Math.max(200, Math.min(1100, el.clientWidth - 24)));
    f();
    const o = new ResizeObserver(f); o.observe(el);
    return () => o.disconnect();
  }, []);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  // Un trazo nuevo se añade encima; solo se repinta todo si cambia otra cosa. Así no hay retraso con la hoja llena.
  const drawn = useRef<{ s?: Stroke[]; k?: string }>({});
  useEffect(() => {
    if (!base.current || !pages || !px) return;
    const s = pages[at] ?? [], k = `${at}/${paper}/${px * dpr}`;
    if (drawn.current.s !== s || drawn.current.k !== k) drawPage(base.current, s, paper, px * dpr);
    drawn.current = { s, k };
  }, [pages, at, paper, px, dpr]);
  useEffect(() => { if (live.current && px) { live.current.width = Math.round(px * dpr); live.current.height = Math.round((px * dpr * H) / W); } }, [px, dpr, pages === null]);

  // Lápiz, dedo y ratón.
  const ready = pages !== null;
  useEffect(() => {
    const cv = live.current, box = wrap.current;
    if (!cv || !box || !ready) return;
    let id: number | null = null, s: Stroke | null = null, before: Stroke[] | null = null, raf = 0, lastPen = 0;
    const touches = new Map<number, number>();
    const g = () => { const c = cv.getContext('2d')!; const k = cv.width / W; c.setTransform(k, 0, 0, k, 0, 0); return c; };
    const wipe = () => { const c = g(); c.clearRect(0, 0, W, H); return c; };
    const paint = () => { raf = 0; const c = wipe(); if (s) drawStroke(c, s); };
    const pos = (e: PointerEvent, r: DOMRect) => [Math.round(Math.min(W, Math.max(0, ((e.clientX - r.left) / r.width) * W))), Math.round(Math.min(H, Math.max(0, ((e.clientY - r.top) / r.height) * H)))];
    const add = (e: PointerEvent, all: boolean) => {
      const r = cv.getBoundingClientRect(), l = all && e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const x of l.length ? l : [e]) {
        const [a, b] = pos(x, r);
        if (before) { const p = cur.current.pages!, i = cur.current.at, left = erase(p[i], a, b, 16); if (left !== p[i]) change(i, left); continue; }
        const p = s!.pts, n = p.length;
        if (n && Math.hypot(a - p[n - 3], b - p[n - 2]) < 3) continue;
        // El dedo y el ratón no tienen presión: grosor medio.
        p.push(a, b, x.pointerType === 'pen' && x.pressure > 0 ? Math.round(Math.min(1, x.pressure) * 63) : 32);
      }
      if (s && !raf) raf = requestAnimationFrame(paint);
    };
    const stop = (keep: boolean) => {
      if (id === null) return;
      cancelAnimationFrame(raf); raf = 0;
      const i = cur.current.at, now = cur.current.pages![i];
      if (s && keep && s.pts.length) {
        if (points(now) + s.pts.length / 3 > MAX_POINTS) api.current.showToast('Esta página está llena. Añade otra.');
        else { const l = [...now, s]; drawStroke(base.current!.getContext('2d')!, s); drawn.current = { ...drawn.current, s: l }; edit(l); }
      }
      if (before && before !== now) edit(now, before);
      id = null; s = null; before = null; wipe();
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.pointerType === 'pen') { lastPen = Date.now(); if (cur.current.finger) { setFinger(false); setPref('lapiz', 1); } if (id !== null) stop(false); }
      if (e.pointerType === 'touch') {
        touches.set(e.pointerId, e.clientY);
        if (!cur.current.finger) return;
        if (touches.size > 1) { stop(false); return; } // dos dedos: mover la hoja
      }
      if (id !== null) return;
      e.preventDefault();
      id = e.pointerId;
      try { cv.setPointerCapture(id); } catch { /* el puntero ya no está */ }
      const c = cur.current;
      if (c.tool === 'eraser' || (e.pointerType === 'pen' && (e.buttons & 32) !== 0)) before = c.pages![c.at];
      else s = { marker: c.tool === 'marker', color: c.color, width: c.tool === 'marker' ? 46 : WIDTHS[c.size] ?? 8, pts: [] };
      add(e, false);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
        const y = touches.get(e.pointerId)!; touches.set(e.pointerId, e.clientY);
        if (cur.current.finger && touches.size > 1) { box.scrollTop -= (e.clientY - y) / touches.size; return; }
      }
      if (e.pointerType === 'pen') lastPen = Date.now();
      if (e.pointerId === id) { e.preventDefault(); add(e, true); }
    };
    const up = (e: PointerEvent) => { touches.delete(e.pointerId); if (e.pointerId === id) stop(true); };
    const cancel = (e: PointerEvent) => { touches.delete(e.pointerId); if (e.pointerId === id) stop(true); };
    // En el iPad, el lápiz no debe mover la página; el dedo sí, salvo la palma mientras escribes.
    const touch = (e: TouchEvent) => {
      const pen = Array.from(e.changedTouches).some((t) => (t as Touch & { touchType?: string }).touchType === 'stylus');
      if (e.cancelable && (pen || id !== null || Date.now() - lastPen < 700)) e.preventDefault();
    };
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', cancel);
    cv.addEventListener('touchstart', touch, { passive: false }); cv.addEventListener('touchmove', touch, { passive: false });
    return () => {
      stop(true); cancelAnimationFrame(raf);
      cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', cancel);
      cv.removeEventListener('touchstart', touch); cv.removeEventListener('touchmove', touch);
    };
  }, [ready, change, edit]);

  const back = (from: typeof undo, set: typeof setUndo, to: typeof setRedo) => {
    const l = from.at(-1); if (!l || !cur.current.pages) return;
    const now = cur.current.pages[l.at];
    set(from.slice(0, -1)); to((r) => [...r, { at: l.at, s: now }]);
    setAt(l.at); change(l.at, l.s);
  };
  const go = (i: number) => {
    if (!pages) return;
    if (i >= pages.length) { const p = [...cur.current.pages!, []]; cur.current.pages = p; setPages(p); if (meta.current) { dirty.current.add(p.length - 1); clearTimeout(timer.current); timer.current = setTimeout(flush, 3000); } }
    setAt(i); wrap.current?.scrollTo(0, 0);
  };
  const close = () => { flush(); onClose(); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) back(redo, setRedo, setUndo); else back(undo, setUndo, setRedo); }
      if (e.key === 'Escape') close();
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  });

  const T = (t: Tool, icon: string, label: string) => <button className={'icon-btn' + (tool === t ? ' on' : '')} aria-label={label} aria-pressed={tool === t} onClick={() => setTool(t)}><Icon name={icon} /></button>;
  return createPortal(
    <div className="pad" role="dialog" aria-modal="true" aria-label="Hoja">
      <div className="pad-bar">
        <button className="btn primary" onClick={close}>Listo</button>
        <div className="tools">
          {T('pen', 'pen', 'Bolígrafo')}{T('marker', 'marker', 'Subrayador')}{T('eraser', 'eraser', 'Goma')}
          {tool === 'pen' && <>
            <i className="sep" />
            {INKS.map((c, i) => <button key={c} className={'swatch' + (color === i ? ' on' : '')} aria-label={INK_NAMES[i]} aria-pressed={color === i} onClick={() => { setColor(i); }}><i style={{ background: c }} /></button>)}
            <button className="icon-btn" aria-label={`Grosor ${['fino', 'medio', 'grueso'][size]}`} onClick={() => { const n = (size + 1) % 3; setSize(n); setPref('grosor', n); }}><i className="nib" style={{ height: [2, 4, 7][size] }} /></button>
          </>}
          <i className="sep" />
          <button className="icon-btn" aria-label="Deshacer" disabled={!undo.length} onClick={() => back(undo, setUndo, setRedo)}><Icon name="undo" /></button>
          <button className="icon-btn" aria-label="Rehacer" disabled={!redo.length} onClick={() => back(redo, setRedo, setUndo)}><Icon name="redo" /></button>
        </div>
        {extra}
      </div>
      <div className="pad-body">
        <aside className={'pad-q' + (question ? '' : ' shut')}>
          <button className="between" aria-expanded={question} onClick={() => setQuestion(!question)}><b className="ell">{card.title}</b><span className="link">{question ? 'Ocultar' : 'Ver'}</span></button>
          {question && <Md>{card.front}</Md>}
          {question && <div className="pad-opts">
            <button className="chip" onClick={() => { const n = (paper + 1) % 3; setPaper(n); setPref('papel', n); cur.current.paper = n; if (meta.current) { dirty.current.add(at); clearTimeout(timer.current); timer.current = setTimeout(flush, 3000); } }}>Hoja: {PAPERS[paper].toLowerCase()}</button>
            <button className="chip" aria-pressed={!finger} onClick={() => { setFinger(!finger); setPref('lapiz', finger ? 1 : 0); }}>{finger ? 'Escribe el lápiz o el dedo' : 'Escribe solo el lápiz'}</button>
            <button className="chip" disabled={!pages?.[at]?.length} onClick={() => edit([])}>Borrar página</button>
          </div>}
        </aside>
        <div className="pad-wrap" ref={wrap}>
          {err ? <div className="note bad">{err}</div> : !pages ? <div className="empty">Abriendo la hoja…</div> :
            <div className="paper" style={{ width: px, height: (px * H) / W }}><canvas ref={base} /><canvas ref={live} className="live" style={{ touchAction: finger ? 'none' : 'pan-y' }} aria-label={`Página ${at + 1}`} /></div>}
        </div>
      </div>
      {pages && <div className="pad-foot">
        <button className="icon-btn" aria-label="Página anterior" disabled={at === 0} onClick={() => go(at - 1)}><Icon name="left" /></button>
        <span className="small strong">Página {at + 1} de {pages.length}</span>
        {at < pages.length - 1 ? <button className="icon-btn" aria-label="Página siguiente" onClick={() => go(at + 1)}><Icon name="right" /></button>
          : <button className="icon-btn" aria-label="Añadir página" disabled={!pages[at].length || pages.length >= 12} onClick={() => go(at + 1)}><Icon name="plus" /></button>}
      </div>}
    </div>, document.body);
}
