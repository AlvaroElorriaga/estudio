import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useStore } from '../store/Store';
import { Pad, useDraft } from '../components/Pad';
import type { Card, MockResult, Task } from '../types';
import { pick, readClock, record, spentAt, summary, type Clock } from '../lib/mock';
import { start } from '../lib/session';
import { fmtMin } from '../lib/dates';
import { Icon, Md } from '../components/ui';

const num = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
const mins = (s: number) => (s < 60 ? 'menos de 1 min' : fmtMin(Math.round(s / 60)));

export function Mock() {
  const { id } = useParams();
  const { tasks, card, attempts, saveTask, addSeconds } = useStore();
  const nav = useNavigate();
  const t = tasks.find((x) => x.id === id);
  const key = 'estudio:simulacro:' + id;
  const cards = (t?.cards ?? []).map((c) => card[c]).filter((c) => c && !c.off);
  const [run, setRun] = useState<Clock | null>(() => { try { return readClock(localStorage.getItem(key), cards[0]?.id ?? ''); } catch { return null; } });
  const [again, setAgain] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(i); }, []);
  if (!t) return <div className="center"><p>Este simulacro ya no existe.</p><button className="btn" onClick={() => nav('/semana')}>Volver</button></div>;
  if (t.result && !run && !again) return <Result t={t} r={t.result} onAgain={() => setAgain(true)} />;
  const put = (c: Clock | null) => { try { if (c) localStorage.setItem(key, JSON.stringify(c)); else localStorage.removeItem(key); } catch { /* nada */ } setRun(c); };
  const left = run ? t.minutes * 60 - Math.floor((Date.now() - run.from) / 1000) : t.minutes * 60;
  const abs = Math.abs(left), clock = `${left < 0 ? '+' : ''}${Math.floor(abs / 3600)}:${String(Math.floor(abs / 60) % 60).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
  const time = <span className={'clock' + (left < 600 ? ' low' : '')}>{clock}</span>;
  if (!run) return (
    <div className="center">
      <div className="badge big"><Icon name="clock" size={34} /></div>
      <h1>{t.title}</h1>
      <p className="muted">{cards.length} preguntas y {fmtMin(t.minutes)}. Hazlo en papel o en la hoja del iPad, sin apuntes y sin pistas. Al acabar, corriges pregunta a pregunta y sale tu nota.</p>
      <button className="btn primary" disabled={!cards.length} onClick={() => { const n = Date.now(); put({ from: n, cur: cards[0].id, since: n, spent: {} }); }}><Icon name="play" size={18} />Empezar</button>
      {attempts.some((a) => a.missing.length) && <Link className="btn" to="/fallos">Leer antes mis fallos</Link>}
      <button className="btn" onClick={() => (again ? setAgain(false) : nav(-1))}>Ahora no</button>
    </div>
  );
  const spent = spentAt(run, Date.now());
  const go = (c: string) => put(pick(run, c, Date.now()));
  const deliver = () => {
    const seconds = Math.round((Date.now() - run.from) / 1000), at = new Date().toISOString();
    const old = t.result && summary(t.result, card, attempts).score;
    const before = [...(t.result?.before ?? []), ...(t.result && typeof old === 'number' ? [{ at: t.result.at, score: old }] : [])];
    const result: MockResult = { at, seconds, items: cards.map((c) => ({ card: c.id, seconds: Math.round(spent[c.id] ?? 0) })), ...(before.length ? { before } : {}) };
    addSeconds(Math.min(t.minutes * 60 * 1.5, seconds));
    put(null);
    void saveTask({ ...t, done: true, result });
    start(nav, 'Corregir ' + t.title, cards.map((c) => c.id), '/simulacro/' + t.id, t.id);
  };
  return (
    <div className="run">
      <header className="run-head"><button className="icon-btn" aria-label="Salir; el reloj sigue" onClick={() => nav('/')}><Icon name="left" /></button><b className="grow">{t.title}</b>{time}</header>
      <div className="stack">
        <span className="small muted">Toca «Estoy con esta» al cambiar de pregunta y sabrás cuánto te ha llevado cada una. Si usas la hoja, se cambia sola.</span>
        {cards.map((c) => <section className={'card' + (c.id === run.cur ? ' q-on' : '')} key={c.id}>
          <div className="between"><span className="small strong acc">{c.ref}</span>{c.id === run.cur ? <span className="small strong acc" aria-current="true">Ahora · {mins(spent[c.id])}</span> : <button className="link" onClick={() => go(c.id)}>Estoy con esta{spent[c.id] >= 60 ? ` · ${mins(spent[c.id])}` : ''}</button>}</div>
          <Md>{c.front}</Md><SheetButton card={c} time={time} onOpen={() => go(c.id)} /></section>)}
        <button className="btn primary" onClick={deliver}>Entregar y corregir</button>
        <button className="btn" onClick={() => put(null)}>Cancelar simulacro</button>
      </div>
    </div>
  );
}

function Result({ t, r, onAgain }: { t: Task; r: MockResult; onAgain: () => void }) {
  const { card, attempts, saveTask } = useStore();
  const nav = useNavigate();
  const s = summary(r, card, attempts);
  const set = (id: string, score: number) => void saveTask({ ...t, result: record(r, id, { score: Math.min(10, Math.max(0, score)) }) });
  const todo = s.rows.filter((x) => x.score === null && x.card).map((x) => x.item.card);
  const over = Math.round((r.seconds - t.minutes * 60) / 60);
  return (
    <div className="page">
      <header className="head"><div className="row"><button className="icon-btn" aria-label="Volver" onClick={() => nav('/progreso')}><Icon name="left" /></button><h1>{t.title}</h1></div></header>
      <section className="card stack">
        <span className="small strong muted">{s.left ? `Nota de lo corregido (${s.rows.length - s.left} de ${s.rows.length})` : 'Tu nota'}</span>
        <div className="score">{s.score === null ? '—' : num(s.score)}</div>
        <span className="small muted">Tiempo: {mins(r.seconds)} de {fmtMin(t.minutes)}{over > 0 ? `, ${over} min de más` : ''}.{s.about ? ' Las notas con ≈ salen de tu Mal, Regular o Bien: ajústalas abajo.' : ''}</span>
        {r.before?.map((b) => <span className="small muted" key={b.at}>El {b.at.slice(0, 10).split('-').reverse().join('/')} sacaste un {num(b.score)}.</span>)}
        {todo.length > 0 && <button className="btn primary" onClick={() => start(nav, 'Corregir ' + t.title, todo, '/simulacro/' + t.id, t.id)}><Icon name="check" size={18} />{todo.length === 1 ? 'Corregir la que falta' : `Corregir las ${todo.length} que faltan`}</button>}
      </section>
      {s.worst.length > 0 && <section className="card stack"><h2>Donde más has perdido</h2>
        <div className="list">{s.worst.map((x) => <Link key={x.item.card} to={'/ficha/' + x.item.card} className="item"><span className="grow ell">{x.card?.title ?? 'Ficha borrada'}</span><b>−{num(x.lost)}</b></Link>)}</div>
        <Link to="/fallos" className="btn">Ver todos mis fallos</Link>
      </section>}
      <section className="card stack"><h2>Pregunta a pregunta</h2>
        <div className="list">{s.rows.map((x) => <div className="item" key={x.item.card}>
          <span className="grow"><Link to={'/ficha/' + x.item.card}><b>{x.card?.title ?? 'Ficha borrada'}</b></Link><span className="small muted block-s">{num(x.max)} {x.max === 1 ? 'punto' : 'puntos'} · {mins(x.item.seconds)}</span></span>
          <button className="icon-btn" aria-label={`Bajar la nota de ${x.card?.title}`} disabled={!x.score} onClick={() => set(x.item.card, (x.score ?? 0) - 0.5)}>−</button>
          <b className="mark">{x.score === null ? '—' : (x.about ? '≈' : '') + num(x.score)}</b>
          <button className="icon-btn" aria-label={`Subir la nota de ${x.card?.title}`} disabled={x.score === 10} onClick={() => set(x.item.card, (x.score ?? 4.5) + 0.5)}>+</button>
        </div>)}</div>
        <span className="small muted">Cada pregunta se puntúa de 0 a 10 y cuenta según sus puntos.</span>
      </section>
      <button className="btn" onClick={onAgain}><Icon name="redo" size={18} />Repetir el simulacro</button>
    </div>
  );
}

/** Una hoja por pregunta. Al corregir, aparece ya puesta en su ficha. */
function SheetButton({ card, time, onOpen }: { card: Card; time: ReactNode; onOpen: () => void }) {
  const sheet = useDraft(card.id);
  const [pad, setPad] = useState(false);
  return <>
    <button className="btn gap" onClick={() => { onOpen(); setPad(true); }}><Icon name="page" size={18} />{sheet ? 'Seguir en la hoja' : 'Hoja en blanco'}</button>
    {pad && <Pad card={card} sheet={sheet} extra={time} onClose={() => setPad(false)} />}
  </>;
}
