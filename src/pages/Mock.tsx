import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useStore } from '../store/Store';
import { start } from '../lib/session';
import { fmtMin } from '../lib/dates';
import { Icon, Md } from '../components/ui';

export function Mock() {
  const { id } = useParams();
  const { tasks, card, saveTask, addSeconds } = useStore();
  const nav = useNavigate();
  const t = tasks.find((x) => x.id === id);
  const key = 'estudio:simulacro:' + id;
  const [from, setFrom] = useState<number | null>(() => { try { return Number(localStorage.getItem(key)) || null; } catch { return null; } });
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(i); }, []);
  if (!t) return <div className="center"><p>Este simulacro ya no existe.</p><button className="btn" onClick={() => nav('/semana')}>Volver</button></div>;
  const cards = (t.cards ?? []).map((c) => card[c]).filter(Boolean);
  const left = from ? t.minutes * 60 - Math.floor((Date.now() - from) / 1000) : t.minutes * 60;
  const abs = Math.abs(left), clock = `${left < 0 ? '+' : ''}${Math.floor(abs / 3600)}:${String(Math.floor(abs / 60) % 60).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
  const clear = () => { try { localStorage.removeItem(key); } catch { /* nada */ } };
  if (!from) return (
    <div className="center">
      <div className="badge big"><Icon name="clock" size={34} /></div>
      <h1>{t.title}</h1>
      <p className="muted">{cards.length} preguntas y {fmtMin(t.minutes)}. Hazlo en papel, sin apuntes y sin pistas. Al acabar, corriges pregunta a pregunta con foto o a mano.</p>
      <button className="btn primary" disabled={!cards.length} onClick={() => { const n = Date.now(); try { localStorage.setItem(key, String(n)); } catch { /* nada */ } setFrom(n); }}><Icon name="play" size={18} />Empezar</button>
      <button className="btn" onClick={() => nav(-1)}>Ahora no</button>
    </div>
  );
  return (
    <div className="run">
      <header className="run-head"><button className="icon-btn" aria-label="Salir; el reloj sigue" onClick={() => nav('/')}><Icon name="left" /></button><b className="grow">{t.title}</b><span className={'clock' + (left < 600 ? ' low' : '')}>{clock}</span></header>
      <div className="stack">
        {cards.map((c) => <section className="card" key={c.id}><span className="small strong acc">{c.ref}</span><Md>{c.front}</Md></section>)}
        <button className="btn primary" onClick={() => { addSeconds(Math.min(t.minutes * 60 * 1.5, (Date.now() - from) / 1000)); clear(); void saveTask({ ...t, done: true }); start(nav, 'Corregir ' + t.title, cards.map((c) => c.id)); }}>Entregar y corregir</button>
        <button className="btn" onClick={() => { clear(); setFrom(null); }}>Cancelar simulacro</button>
      </div>
    </div>
  );
}
