import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { forget, paused, resume, type Paused } from '../lib/session';
import { useStore } from '../store/Store';
import { Icon } from './ui';

/** Las sesiones que dejaste a medias en este dispositivo. Con «back», solo las que empezaron en esa pantalla. */
export function Resume({ back }: { back?: string }) {
  const { card } = useStore();
  const nav = useNavigate();
  const [list, setList] = useState(paused);
  const rows = list.filter((p) => back === undefined || p.back === back)
    .map((p) => ({ p, n: p.cards.filter((id) => card[id]).length })).filter((x) => x.p.i < x.n).slice(0, 3);
  const drop = (p: Paused) => { forget(p); setList(paused()); };
  if (!rows.length) return null;
  return <div className="stack tight">{rows.map(({ p, n }) => (
    <div key={p.back + p.title} className="card sheet-open">
      <button className="grow sheet-go" onClick={() => resume(nav, p)}><Icon name="play" /><span className="grow"><b>Seguir donde lo dejaste</b><span className="small muted">{p.title} · {p.i + 1} de {n}</span></span></button>
      <button className="icon-btn flat" aria-label={`Quitar ${p.title}`} onClick={() => drop(p)}><Icon name="x" size={18} /></button>
    </div>
  ))}</div>;
}
