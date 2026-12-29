import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../store/Store';
import { diff, uid } from '../lib/dates';
import { bounds, decode, drawPage, drawStroke, enclosed, encode, erase, H, INKS, INK_NAMES, MAX_POINTS, PAPERS, points, shift, toJpeg, W, type Stroke } from '../lib/ink';
import { fit, type PageSource } from '../lib/pages';
import type { Card, InkSheet } from '../types';
import { Icon, Md } from './ui';

type Tool = 'pen' | 'marker' | 'eraser' | 'lasso';
const pref = (k: string, d: number) => { try { return Number(localStorage.getItem('estudio:hoja:' + k) ?? d); } catch { return d; } };
const setPref = (k: string, v: number) => { try { localStorage.setItem('estudio:hoja:' + k, String(v)); } catch { /* nada */ } };
const WIDTHS = [5, 8, 13];
/** Margen del recuadro de lo seleccionado, para poder cogerlo bien aunque sea pequeño. */
const GRIP = 36;

/** Lo seleccionado con el lazo, movido «dx, dy», con su recuadro. */
function drawSelection(g: CanvasRenderingContext2D, l: Stroke[], dx = 0, dy = 0, ink = false) {
  if (!l.length) return;
  const [a, b, c, d] = bounds(l);
  g.save(); g.translate(dx, dy);
  if (ink) for (const s of l) drawStroke(g, s);
  g.strokeStyle = '#1f5fd6'; g.fillStyle = 'rgba(31,95,214,.07)'; g.lineWidth = 4; g.setLineDash([18, 14]);
  g.beginPath(); g.rect(a - GRIP, b - GRIP, c - a + 2 * GRIP, d - b + 2 * GRIP); g.fill(); g.stroke();
  g.restore();
}

/** La hoja a medias de una ficha: la de hoy o ayer sin terminar. Las más viejas no se abren, para no ver la respuesta anterior. */
export function useDraft(card: string): InkSheet | undefined {
  const { sheets, now } = useStore();
  return sheets.find((s) => s.card === card && !s.done && diff(s.day, now) <= 1);
}

/** Para escribir encima de un documento: sus páginas y lo que ya había escrito. */
export interface DocPad { name: string; src: PageSource; marks: Stroke[][]; at: number; save(pages: Record<number, Stroke[]>): void }

/** Hoja a pantalla completa: en blanco para una ficha, o encima de un documento. Se guarda sola mientras escribes. */
export function Pad({ card, sheet, doc, onClose, extra }: { card?: Card; sheet?: InkSheet; doc?: DocPad; onClose: () => void; extra?: ReactNode }) {
  const st = useStore();
  const api = useRef(st); api.current = st;
  const [pages, setPages] = useState<Stroke[][] | null>(doc ? doc.marks : sheet ? null : [[]]);
  const [err, setErr] = useState('');
  const [at, setAt] = useState(doc?.at ?? 0);
  const [zoom, setZoom] = useState(1);
  const [ratio, setRatio] = useState(doc ? 0 : H / W); // 0: aún no se sabe
  const bg = useRef<{ k: string; cv: HTMLCanvasElement } | null>(null);
  const [shown, setShown] = useState('');
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState(0); // cada hoja empieza en negro
  const [size, setSize] = useState(() => pref('grosor', 1));
  const [paper, setPaper] = useState(sheet?.paper ?? pref('papel', 0));
  const [finger, setFinger] = useState(() => !pref('lapiz', 0));
  const [question, setQuestion] = useState(!doc);
  const [undo, setUndo] = useState<{ at: number; s: Stroke[] }[]>([]);
  const [redo, setRedo] = useState<{ at: number; s: Stroke[] }[]>([]);
  const base = useRef<HTMLCanvasElement>(null), live = useRef<HTMLCanvasElement>(null), wrap = useRef<HTMLDivElement>(null);
  const [px, setPx] = useState(0);

  // Lo último, a mano para los gestos y para guardar, sin esperar a que se repinte la pantalla.
  const cur = useRef({ pages, at, tool, color, size, paper, finger, h: H });
  cur.current = { pages: cur.current.pages && pages ? cur.current.pages : pages, at, tool, color, size, paper, finger, h: Math.round(W * (ratio || H / W)) };
  const meta = useRef<InkSheet | undefined>(sheet);
  const dirty = useRef(new Set<number>());
  const docRef = useRef(doc); docRef.current = doc;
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
    if (docRef.current) { docRef.current.save(Object.fromEntries([...dirty.current].map((i) => [i, p[i]]))); dirty.current.clear(); return; }
    if (!card) return;
    const s = api.current, first = p.findIndex((x) => x.length);
    if (first < 0) { if (meta.current) { s.deleteSheet(meta.current); meta.current = undefined; } dirty.current.clear(); return; }
    const rev = Date.now(), old = meta.current;
    const id = old?.id ?? uid();
    const revs = p.map((_, i) => (dirty.current.has(i) || !old?.pages[i] ? rev : old.pages[i]));
    revs.forEach((r, i) => { if (r === rev) s.saveInk({ id: `${id}_${i}`, rev, ink: encode(p[i]) }); });
    meta.current = { ...old, id, card: card.id, title: card.title, at: old?.at ?? new Date().toISOString(), day: old?.day ?? s.now, pages: revs, paper: pp, thumb: toJpeg(p[first], pp, 200, 0.6) };
    s.saveSheet(meta.current);
    dirty.current.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.id, card?.title]);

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
  // Un documento tiene páginas de cualquier forma, y se dibujan de fondo.
  const full = px * zoom, res = px && ratio ? fit(full, ratio) : 0, src = doc?.src;
  useEffect(() => {
    if (!src) return;
    let on = true;
    src.ratio(at).then((r) => on && setRatio(r), () => on && setErr('No se puede abrir esta página.'));
    return () => { on = false; };
  }, [src, at]);
  useEffect(() => {
    if (!src || !res) return;
    let on = true;
    const k = `${at}/${res}`;
    src.render(at, res).then((cv) => { if (!on) { cv.width = cv.height = 0; return; } if (bg.current) bg.current.cv.width = bg.current.cv.height = 0; bg.current = { k, cv }; setShown(k); }, () => on && setErr('No se puede abrir esta página.'));
    return () => { on = false; };
  }, [src, at, res]);
  // Un trazo nuevo se añade encima; solo se repinta todo si cambia otra cosa. Así no hay retraso con la hoja llena.
  const drawn = useRef<{ s?: Stroke[]; k?: string }>({});
  const paintBase = (s: Stroke[]) => {
    if (!base.current || !res) return;
    const back = bg.current?.k === `${at}/${res}` ? bg.current.cv : undefined;
    if (src && !back) { base.current.width = base.current.height = 0; drawn.current = {}; return; }
    const k = `${at}/${paper}/${res}`;
    if (drawn.current.s !== s || drawn.current.k !== k) drawPage(base.current, s, src ? 0 : paper, res, back);
    drawn.current = { s, k };
  };
  const repaint = useRef(paintBase); repaint.current = paintBase;
  useEffect(() => {
    if (pages) paintBase(pages[at] ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, at, paper, res, src, shown]);
  useEffect(() => { if (live.current && res) { live.current.width = res; live.current.height = Math.round(res * ratio); } }, [res, ratio, pages === null]);
  // Lo seleccionado deja de estarlo al cambiar de página o de herramienta, o si ese trazo ya no está (goma, deshacer).
  const sel = useRef<Stroke[]>([]);
  const showSel = useRef(() => { /* se pone con los gestos */ });
  useEffect(() => {
    if (sel.current.length) { const here = new Set(tool === 'lasso' ? pages?.[at] : []); sel.current = sel.current.filter((s) => here.has(s)); }
    showSel.current();
  }, [pages, at, tool, res, ratio]);

  // Lápiz, dedo y ratón.
  const ready = pages !== null && ratio > 0;
  useEffect(() => {
    const cv = live.current, box = wrap.current;
    if (!cv || !box || !ready) return;
    let id: number | null = null, s: Stroke | null = null, before: Stroke[] | null = null, raf = 0, lastPen = 0;
    let loop: number[] | null = null; // el lazo mientras se dibuja
    let drag: { x: number; y: number; dx: number; dy: number; l: Stroke[]; box: number[] } | null = null; // lo seleccionado mientras se mueve
    const touches = new Map<number, [number, number]>();
    const g = () => { const c = cv.getContext('2d')!; const k = cv.width / W; c.setTransform(k, 0, 0, k, 0, 0); return c; };
    const wipe = () => { const c = g(); c.clearRect(0, 0, W, cur.current.h); return c; };
    const paint = () => { raf = 0; const c = wipe();
      if (s) drawStroke(c, s);
      else if (drag) drawSelection(c, drag.l, drag.dx, drag.dy, true);
      else if (loop) {
        c.strokeStyle = '#1f5fd6'; c.fillStyle = 'rgba(31,95,214,.07)'; c.lineWidth = 5; c.lineJoin = 'round'; c.setLineDash([18, 14]);
        c.beginPath(); for (let i = 0; i < loop.length; i += 2) c.lineTo(loop[i], loop[i + 1]);
        c.fill(); c.stroke(); c.setLineDash([]);
      } else drawSelection(c, sel.current);
    };
    showSel.current = () => { if (id === null) paint(); };
    const pos = (e: PointerEvent, r: DOMRect) => [Math.round(Math.min(W, Math.max(0, ((e.clientX - r.left) / r.width) * W))), Math.round(Math.min(cur.current.h, Math.max(0, ((e.clientY - r.top) / r.height) * cur.current.h)))];
    const add = (e: PointerEvent, all: boolean) => {
      const r = cv.getBoundingClientRect(), l = all && e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const x of l.length ? l : [e]) {
        const [a, b] = pos(x, r);
        if (before) { const p = cur.current.pages!, i = cur.current.at, left = erase(p[i], a, b, 16); if (left !== p[i]) change(i, left); continue; }
        if (drag) { // sin salirse de la hoja
          const [x0, y0, x1, y1] = drag.box;
          drag.dx = Math.max(-x0, Math.min(Math.max(0, W - x1), a - drag.x)); drag.dy = Math.max(-y0, Math.min(Math.max(0, cur.current.h - y1), b - drag.y));
          continue;
        }
        if (loop) { const n = loop.length; if (!n || Math.hypot(a - loop[n - 2], b - loop[n - 1]) >= 3) loop.push(a, b); continue; }
        const p = s!.pts, n = p.length;
        if (n && Math.hypot(a - p[n - 3], b - p[n - 2]) < 3) continue;
        // El dedo y el ratón no tienen presión: grosor medio.
        p.push(a, b, x.pointerType === 'pen' && x.pressure > 0 ? Math.round(Math.min(1, x.pressure) * 63) : 32);
      }
      if (!before && !raf) raf = requestAnimationFrame(paint);
    };
    const stop = (keep: boolean) => {
      if (id === null) return;
      cancelAnimationFrame(raf); raf = 0;
      const i = cur.current.at, now = cur.current.pages![i];
      if (s && keep && s.pts.length) {
        if (points(now) + s.pts.length / 3 > MAX_POINTS) api.current.showToast(docRef.current ? 'En esta página ya no cabe más.' : 'Esta página está llena. Añade otra.');
        else { const l = [...now, s]; drawStroke(base.current!.getContext('2d')!, s); drawn.current = { ...drawn.current, s: l }; edit(l); }
      }
      if (before && before !== now) edit(now, before);
      if (loop && keep) sel.current = enclosed(now, loop);
      if (drag) {
        const { l, dx, dy } = drag;
        if (keep && (dx || dy)) {
          const moved = new Map(l.map((x) => [x, shift(x, dx, dy)])), next = now.map((x) => moved.get(x) ?? x);
          sel.current = [...moved.values()];
          repaint.current(next); edit(next);
        } else repaint.current(now);
      }
      id = null; s = null; before = null; loop = null; drag = null; paint();
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.pointerType === 'pen') { lastPen = Date.now(); if (cur.current.finger) { setFinger(false); setPref('lapiz', 1); } if (id !== null) stop(false); }
      if (e.pointerType === 'touch') {
        touches.set(e.pointerId, [e.clientX, e.clientY]);
        if (!cur.current.finger) return;
        if (touches.size > 1) { stop(false); return; } // dos dedos: mover la hoja
      }
      if (id !== null) return;
      e.preventDefault();
      id = e.pointerId;
      try { cv.setPointerCapture(id); } catch { /* el puntero ya no está */ }
      const c = cur.current;
      if (c.tool === 'eraser' || (e.pointerType === 'pen' && (e.buttons & 32) !== 0)) before = c.pages![c.at];
      else if (c.tool === 'lasso') {
        const [x, y] = pos(e, cv.getBoundingClientRect()), l = sel.current, box = bounds(l);
        if (l.length && x >= box[0] - GRIP && x <= box[2] + GRIP && y >= box[1] - GRIP && y <= box[3] + GRIP) {
          drag = { x, y, dx: 0, dy: 0, l, box };
          const out = new Set(l); repaint.current(c.pages![c.at].filter((q) => !out.has(q)));
        } else { sel.current = []; loop = []; }
      } else s = { marker: c.tool === 'marker', color: c.color, width: c.tool === 'marker' ? 46 : WIDTHS[c.size] ?? 8, pts: [] };
      add(e, false);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
        const [x, y] = touches.get(e.pointerId)!; touches.set(e.pointerId, [e.clientX, e.clientY]);
        if (cur.current.finger && touches.size > 1) { box.scrollTop -= (e.clientY - y) / touches.size; box.scrollLeft -= (e.clientX - x) / touches.size; return; }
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
    if (i >= pages.length && doc) return;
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
    <div className="pad" role="dialog" aria-modal="true" aria-label={doc ? doc.name : 'Hoja'}>
      <div className="pad-bar">
        <button className="btn primary" onClick={close}>Listo</button>
        <div className="tools">
          {T('pen', 'pen', 'Bolígrafo')}{T('marker', 'marker', 'Subrayador')}{T('eraser', 'eraser', 'Goma')}{T('lasso', 'lasso', 'Lazo: rodea lo escrito y arrástralo')}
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
      <div className={'pad-body' + (doc ? ' over' : '')}>
        <aside className={'pad-q' + (question ? '' : ' shut')}>
          <button className="between" aria-expanded={question} onClick={() => setQuestion(!question)}><b className="ell">{doc ? doc.name : card!.title}</b><span className="link">{question ? 'Ocultar' : doc ? 'Opciones' : 'Ver'}</span></button>
          {question && card && <Md>{card.front}</Md>}
          {question && <div className="pad-opts">
            {!doc && <button className="chip" onClick={() => { const n = (paper + 1) % 3; setPaper(n); setPref('papel', n); cur.current.paper = n; if (meta.current) { dirty.current.add(at); clearTimeout(timer.current); timer.current = setTimeout(flush, 3000); } }}>Hoja: {PAPERS[paper].toLowerCase()}</button>}
            <button className="chip" aria-pressed={!finger} onClick={() => { setFinger(!finger); setPref('lapiz', finger ? 1 : 0); }}>{finger ? 'Escribe el lápiz o el dedo' : 'Escribe solo el lápiz'}</button>
            <button className="chip" disabled={!pages?.[at]?.length} onClick={() => edit([])}>{doc ? 'Quitar lo escrito en esta página' : 'Borrar página'}</button>
          </div>}
        </aside>
        <div className="pad-wrap" ref={wrap}>
          {err ? <div className="note bad">{err}</div> : !pages || !ratio ? <div className="empty">Abriendo la hoja…</div> :
            <div className="paper" style={{ width: full, height: full * ratio }}><canvas ref={base} /><canvas ref={live} className="live" style={{ touchAction: finger ? 'none' : zoom > 1 ? 'pan-x pan-y' : 'pan-y' }} aria-label={`Página ${at + 1}`} /></div>}
        </div>
      </div>
      {pages && <div className="pad-foot">
        <button className="icon-btn" aria-label="Página anterior" disabled={at === 0} onClick={() => go(at - 1)}><Icon name="left" /></button>
        <span className="small strong">Página {at + 1} de {pages.length}</span>
        {at < pages.length - 1 ? <button className="icon-btn" aria-label="Página siguiente" onClick={() => go(at + 1)}><Icon name="right" /></button>
          : doc ? <button className="icon-btn" aria-label="Página siguiente" disabled><Icon name="right" /></button>
          : <button className="icon-btn" aria-label="Añadir página" disabled={!pages[at].length || pages.length >= 12} onClick={() => go(at + 1)}><Icon name="plus" /></button>}
        {doc && <><i className="sep" /><button className="icon-btn" aria-label="Más pequeño" disabled={zoom === 1} onClick={() => setZoom(zoom === 2 ? 1.5 : zoom === 3 ? 2 : 1)}>−</button><button className="icon-btn" aria-label="Más grande" disabled={zoom === 3} onClick={() => setZoom(zoom === 1 ? 1.5 : zoom === 1.5 ? 2 : 3)}>+</button></>}
      </div>}
    </div>, document.body);
}
