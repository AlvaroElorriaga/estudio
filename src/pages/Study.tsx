import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../store/Store';
import { CardView } from '../components/CardView';
import { DocPeek } from '../components/DocPeek';
import { Bar, Icon } from '../components/ui';
import { load, store, type Running } from '../lib/session';
import { record } from '../lib/mock';
import { useOutbox } from '../lib/outbox';
import { GRADES, type Card, type Grade } from '../types';

export function Study() {
  const { card, saveCard, grade, addSeconds, tasks, saveTask, now } = useStore();
  const nav = useNavigate();
  const box = useOutbox(), unsent = box.filter((p) => !p.sent && card[p.card]).length;
  const [run, setRun] = useState<Running | null>(load);
  const [peek, setPeek] = useState<boolean | null>(null); // null: aún no se ha abierto
  const [gone, setGone] = useState<Card | null>(null); // la que acabas de descartar
  useStudyClock(addSeconds);
  const ids = run?.cards.filter((id) => card[id]) ?? [];
  const i = run?.i ?? 0, c = card[ids[i]];
  const leave = () => { const to = run?.back ?? '/'; store(null); nav(to, { replace: true }); };

  if (!run || !ids.length) return <div className="center"><p>No hay ninguna sesión en marcha.</p><button className="btn primary" onClick={leave}>Volver</button></div>;
  const undo = gone && <div className="note between" role="status"><span className="ell">Descartada: {gone.title}</span><button className="link" onClick={() => { void saveCard({ ...gone, off: undefined }); const x = { ...run, i: Math.max(0, i - 1) }; store(x); setRun(x); setGone(null); }}>Deshacer</button></div>;
  if (!c) {
    const r = Object.values(run.results), n = (g: number) => r.filter((x) => x === g).length;
    const blank = ids.filter((id) => !(id in run.results) && !card[id].off && !box.some((p) => p.card === id)); // las que saltaste
    const failed = ids.filter((id) => run.results[id] === 0);
    return (
      <div className="center">
        <div className="badge done big"><Icon name="check" size={34} /></div>
        <h1>{run.title}, hecho</h1>
        <p className="muted">{!r.length ? 'Todavía sin notas.' : <>{r.length} {r.length === 1 ? 'ficha' : 'fichas'}: {n(2)} bien, {n(1)} regular y {n(0)} mal.</>}</p>
        {undo}
        {blank.length > 0 && <button className="btn" onClick={() => { const x = { ...run, cards: blank, i: 0, results: {} }; store(x); setRun(x); }}><Icon name="play" size={18} />{blank.length === 1 ? 'Hacer la que falta por puntuar' : `Hacer las ${blank.length} sin nota`}</button>}
        {failed.length > 0 && <button className="btn" onClick={() => { const x = { ...run, title: 'Repetir falladas', cards: failed, i: 0, results: {}, mock: undefined }; store(x); setRun(x); }}><Icon name="redo" size={18} />Repetir las falladas</button>}
        {unsent > 0 && <button className="btn" onClick={() => { store(null); nav('/claude', { replace: true }); }}><Icon name="send" size={18} />{unsent === 1 ? 'Enviar 1 a Claude' : `Enviar ${unsent} a Claude`}</button>}
        <button className="btn primary" onClick={leave}>{run.mock ? 'Ver mi nota' : 'Terminar'}</button>
      </div>
    );
  }
  const next = (x: Running) => { store(x, x.i >= ids.length); setRun(x); scrollTo(0, 0); document.getElementById('run')?.scrollTo(0, 0); };
  /** Pasa a la siguiente con esta resuelta: con nota o descartada. */
  const settle = (x: Running, off?: string) => {
    next(x);
    // Si era una tarea tuya con fichas, queda hecha al acabarla.
    if (x.i >= ids.length) tasks.filter((t) => !t.done && t.kind === 'study' && t.date <= now && t.cards?.length && t.cards.every((id) => id in x.results || id === off || card[id]?.off)).forEach((t) => void saveTask({ ...t, done: true }));
  };
  const onGrade = (g: Grade, score?: number) => {
    setGone(null); void grade(c.id, g);
    const m = run.mock && tasks.find((t) => t.id === run.mock);
    if (m && m.result) void saveTask({ ...m, result: record(m.result, c.id, { grade: g, ...(score === undefined ? {} : { score }) }) });
    settle({ ...run, i: i + 1, results: { ...run.results, [c.id]: g } });
  };
  const onOff = () => { setGone(c); settle({ ...run, i: i + 1 }, c.id); };
  /** Cambia de ficha sin poner nota ni tocar los repasos. */
  const move = (d: number) => { setGone(null); next({ ...run, i: i + d }); };
  // «Dejar para luego»: pasa a la siguiente sin poner nota.
  const onLater = () => { setGone(null); next({ ...run, i: i + 1 }); };
  return (
    <div id="run" className="run">
      <header className="run-head"><button className="icon-btn" aria-label="Salir" onClick={leave}><Icon name="x" /></button><div className="grow"><Bar v={i / ids.length} /></div><span className="small strong muted">{i + 1} de {ids.length}</span><button className="btn peek-btn" aria-expanded={!!peek} onClick={() => setPeek(!peek)}><Icon name="book" size={18} />Esquemas</button></header>
      {ids.length > 1 && <nav className="between undo" aria-label="Moverse por la sesión">
        <button className="chip step" disabled={i === 0} onClick={() => move(-1)}><Icon name="left" size={16} />Anterior</button>
        <span className="small muted">{c.id in run.results ? `Puesta: ${GRADES[run.results[c.id] as Grade]}` : 'Sin nota'}</span>
        <button className="chip step" disabled={i === ids.length - 1} onClick={() => move(1)}>Siguiente<Icon name="right" size={16} /></button>
      </nav>}
      {undo && <div className="undo">{undo}</div>}
      <CardView key={c.id + i} card={c} onGrade={onGrade} onLater={onLater} onOff={onOff} onDocs={() => setPeek(true)} />
      {peek !== null && <DocPeek topic={`${c.subject}/${c.topic}`} open={peek} onClose={() => setPeek(false)} />}
    </div>
  );
}

/** Cuenta el tiempo solo con la app a la vista y si has tocado algo en los últimos 10 minutos. */
export function useStudyClock(add: (n: number) => void) {
  const ref = useRef(add); ref.current = add;
  useEffect(() => {
    let last = Date.now(), touched = Date.now(), acc = 0;
    const tick = () => { const t = Date.now(); if (!document.hidden && t - touched < 600000) acc += Math.min(15, (t - last) / 1000); last = t; if (acc >= 30) { ref.current(acc); acc = 0; } };
    const touch = () => { touched = Date.now(); };
    const hide = () => { tick(); if (document.hidden && acc >= 1) { ref.current(acc); acc = 0; } last = Date.now(); };
    const id = setInterval(tick, 5000);
    for (const e of ['pointerdown', 'keydown', 'scroll']) addEventListener(e, touch, true);
    document.addEventListener('visibilitychange', hide);
    return () => { clearInterval(id); tick(); if (acc >= 1) ref.current(acc); for (const e of ['pointerdown', 'keydown', 'scroll']) removeEventListener(e, touch, true); document.removeEventListener('visibilitychange', hide); };
  }, []);
}
