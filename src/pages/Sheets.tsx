import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../store/Store';
import { Thumb } from '../components/Sheets';
import { Icon, Seg } from '../components/ui';
import { longDay } from '../lib/dates';
import type { InkSheet } from '../types';

const group = (l: InkSheet[], f: (s: InkSheet) => string) => { const m = new Map<string, InkSheet[]>(); for (const s of l) m.set(f(s), [...(m.get(f(s)) ?? []), s]); return [...m]; };

/** Todas tus hojas: por día o por ficha, para ver cómo cambia cada una. */
export function Sheets() {
  const { sheets } = useStore();
  const nav = useNavigate();
  const [by, setBy] = useState<'day' | 'card'>('day');
  const [max, setMax] = useState(20);
  const groups = by === 'day' ? group(sheets, (s) => s.day) : group(sheets, (s) => s.card).map(([k, l]) => [k, l.slice().reverse()] as [string, InkSheet[]]);
  return (
    <div className="page wide">
      <header className="head"><div className="row"><button className="icon-btn" aria-label="Volver" onClick={() => nav(-1)}><Icon name="left" /></button><h1>Tus hojas</h1></div></header>
      <Seg label="Ordenar" value={by} onChange={setBy} options={[['day', 'Por día'], ['card', 'Por ficha']]} />
      {!sheets.length && <div className="card empty">Todavía no hay hojas. Al responder una ficha, elige «Hoja».</div>}
      {groups.slice(0, max).map(([k, l]) => <section key={k} className="stack tight"><h2>{by === 'day' ? longDay(k) : l[0].title}</h2><div className="thumbs">{l.map((s) => <Thumb key={s.id} s={s} title={by === 'day'} />)}</div></section>)}
      {groups.length > max && <button className="btn" onClick={() => setMax(max + 20)}>Ver más</button>}
    </div>
  );
}
