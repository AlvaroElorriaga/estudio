import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../store/Store';
import { CardView } from '../components/CardView';
import { DocPeek } from '../components/DocPeek';
import { Bar, Icon } from '../components/ui';
import { load, store, type Running } from '../lib/session';
import { useOutbox } from '../lib/outbox';
import type { Grade } from '../types';

export function Study() {
  const { card, grade, addSeconds, tasks, saveTask, now } = useStore();
  const nav = useNavigate();
  const unsent = useOutbox().filter((p) => !p.sent && card[p.card]).length;
  const [run, setRun] = useState<Running | null>(load);
  const [peek, setPeek] = useState<boolean | null>(null); // null: aún no se ha abierto
  useStudyClock(addSeconds);
  const ids = run?.cards.filter((id) => card[id]) ?? [];
  const i = run?.i ?? 0, c = card[ids[i]];
  const leave = () => { const to = run?.back ?? '/'; store(null); nav(to, { replace: true }); };

  if (!run || !ids.length) return <div className="center"><p>No hay ninguna sesión en marcha.</p><button className="btn primary" onClick={leave}>Volver</button></div>;
  if (!c) {
    const r = Object.values(run.results), n = (g: number) => r.filter((x) => x === g).length;
    const failed = ids.filter((id) => run.results[id] === 0);
    return (
      <div className="center">
        <div className="badge done big"><Icon name="check" size={34} /></div>
        <h1>{run.title}, hecho</h1>
        <p className="muted">{!r.length ? 'Todavía sin notas.' : <>{r.length} {r.length === 1 ? 'ficha' : 'fichas'}: {n(2)} bien, {n(1)} regular y {n(0)} mal.</>}</p>
        {failed.length > 0 && <button className="btn" onClick={() => { const x = { ...run, title: 'Repetir falladas', cards: failed, i: 0, results: {} }; store(x); setRun(x); }}><Icon name="redo" size={18} />Repetir las falladas</button>}
        {unsent > 0 && <button className="btn" onClick={() => { store(null); nav('/claude', { replace: true }); }}><Icon name="send" size={18} />{unsent === 1 ? 'Enviar 1 a Claude' : `Enviar ${unsent} a Claude`}</button>}
        <button className="btn primary" onClick={leave}>Terminar</button>
      </div>
    );
  }
  const onGrade = (g: Grade) => {
    void grade(c.id, g);
    const x = { ...run, i: i + 1, results: { ...run.results, [c.id]: g } };
    store(x); setRun(x); scrollTo(0, 0); document.getElementById('run')?.scrollTo(0, 0);
    // Si era una tarea tuya con fichas, queda hecha al acabarla.
    if (x.i >= ids.length) tasks.filter((t) => !t.done && t.kind === 'study' && t.date <= now && t.cards?.length && t.cards.every((id) => id in x.results)).forEach((t) => void saveTask({ ...t, done: true }));
  };
  // «Dejar para luego»: pasa a la siguiente sin poner nota.
  const onLater = () => { const x = { ...run, i: i + 1 }; store(x); setRun(x); scrollTo(0, 0); document.getElementById('run')?.scrollTo(0, 0); };
  return (
    <div id="run" className="run">
      <header className="run-head"><button className="icon-btn" aria-label="Salir" onClick={leave}><Icon name="x" /></button><div className="grow"><Bar v={i / ids.length} /></div><span className="small strong muted">{i + 1} de {ids.length}</span><button className="btn peek-btn" aria-expanded={!!peek} onClick={() => setPeek(!peek)}><Icon name="book" size={18} />Esquemas</button></header>
      <CardView key={c.id + i} card={c} onGrade={onGrade} onLater={onLater} onDocs={() => setPeek(true)} />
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
