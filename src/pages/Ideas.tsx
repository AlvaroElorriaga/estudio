import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../store/Store';
import { IdeaNote } from '../components/PostIts';
import { Bar, Icon, Md } from '../components/ui';
import { loadLog, order, pool, saveLog } from '../lib/ideas';
import { useStudyClock } from './Study';

const ROUND = 10;

/** Lees el enunciado, piensas cómo se hace y destapas la idea. No cambia los repasos. */
export function Ideas() {
  const { cards, card, tasks, subjects, now, addSeconds } = useStore();
  const nav = useNavigate();
  useStudyClock(addSeconds);
  const [topic, setTopic] = useState('');
  const [mine, setMine] = useState(false);
  const [run, setRun] = useState<{ ids: string[]; i: number; miss: string[] } | null>(null);
  const [open, setOpen] = useState(false);
  const all = pool(cards, tasks), inTopic = all.filter((c) => !topic || c.subject + '/' + c.topic === topic);
  const list = inTopic.filter((c) => !mine || c.idea), withIdea = inTopic.filter((c) => c.idea).length;
  const begin = (ids: string[]) => { setOpen(false); setRun({ ids, i: 0, miss: [] }); };
  const round = () => begin(order(list, loadLog()).slice(0, ROUND));

  if (!run) return (
    <div className="center">
      <div className="badge big"><Icon name="head" size={34} /></div>
      <h1>Repaso de ideas</h1>
      <p className="muted">Lee el enunciado, piensa cómo lo harías y destapa la idea. Sin escribir la solución. Van de {ROUND} en {ROUND}, y primero las que no te salieron.</p>
      <label className="field">Tema<select id="id-t" className="input" value={topic} onChange={(e) => setTopic(e.target.value)}><option value="">Todos</option>{subjects.flatMap((s) => s.topics.map((t) => { const k = s.id + '/' + t.id, n = all.filter((c) => c.subject + '/' + c.topic === k).length; return n > 0 && <option key={k} value={k}>{t.name} ({n})</option>; }))}</select></label>
      <label className="key"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />Solo las que tienen mi idea escrita ({withIdea})</label>
      <button className="btn primary" disabled={!list.length} onClick={round}><Icon name="play" size={18} />{list.length ? `Empezar con ${Math.min(ROUND, list.length)}` : 'No hay ninguna'}</button>
      <button className="btn" onClick={() => nav('/')}>Volver</button>
    </div>
  );
  const c = card[run.ids[run.i]];
  if (run.i >= run.ids.length) return (
    <div className="center">
      <div className="badge done big"><Icon name="check" size={34} /></div>
      <h1>{run.ids.length - run.miss.length} de {run.ids.length} ideas</h1>
      {run.miss.length > 0 && <button className="btn" onClick={() => begin(run.miss)}><Icon name="redo" size={18} />Repetir las que no tenías</button>}
      <button className="btn" onClick={round}>Otra ronda</button>
      <button className="btn primary" onClick={() => nav('/')}>Terminar</button>
    </div>
  );
  const next = (ok: boolean) => {
    if (c) saveLog({ ...loadLog(), [c.id]: { d: now, ok } });
    setOpen(false); setRun({ ...run, i: run.i + 1, miss: ok || !c ? run.miss : [...run.miss, c.id] });
    document.getElementById('run')?.scrollTo(0, 0);
  };
  return (
    <div id="run" className="run">
      <header className="run-head"><button className="icon-btn" aria-label="Salir" onClick={() => setRun(null)}><Icon name="x" /></button><div className="grow"><Bar v={run.i / run.ids.length} /></div><span className="small strong muted">{run.i + 1} de {run.ids.length}</span></header>
      {!c ? <button className="btn" onClick={() => next(true)}>Esta ficha ya no existe. Seguir</button> : <div className="stack narrow-col">
        <section className="card">{c.ref && <span className="small strong acc">{c.ref}</span>}<h1 className="q">{c.title}</h1><Md>{c.front}</Md></section>
        {!open ? <button className="btn primary" onClick={() => setOpen(true)}>Destapar la idea</button> : <>
          <IdeaNote key={c.id} card={c} hide={false} />
          {!c.idea && <section className="card"><h2>Puntos clave</h2>{c.keys.map((k, i) => <div className="key" key={i}><Icon name="check" size={18} /><Md>{k}</Md></div>)}</section>}
          <div className="two"><button className="btn" onClick={() => next(false)}>No la tenía</button><button className="btn primary" onClick={() => next(true)}>La tenía</button></div>
        </>}
      </div>}
    </div>
  );
}
