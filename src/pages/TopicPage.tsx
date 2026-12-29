import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useStore } from '../store/Store';
import { start } from '../lib/session';
import { active, byNeed, isQuick } from '../lib/plan';
import { KIND_PLURAL, type Card, type Kind } from '../types';
import { Icon } from '../components/ui';
import { Resume } from '../components/Resume';
import { CardRow } from './Topics';
import { DocRow } from './Docs';

export function TopicPage() {
  const { subject, topic } = useParams();
  const { subjects, cards, reviews, settings, docs, saveSettings, showToast } = useStore();
  const nav = useNavigate();
  const [kind, setKind] = useState<Kind | ''>('');
  const s = subjects.find((x) => x.id === subject), t = s?.topics.find((x) => x.id === topic);
  if (!s || !t) return <div className="page"><p>Este tema ya no existe.</p><Link to="/temas" className="btn">Volver a Temas</Link></div>;
  const all = cards.filter((c) => c.subject === s.id && c.topic === t.id && active(c));
  const list = all.filter((c) => !kind || c.kind === kind);
  const here = `/temas/${s.id}/${t.id}`;
  const go = (cs: Card[], short = false) => start(nav, [t.name, kind && KIND_PLURAL[kind], short && 'Cortas'].filter(Boolean).join(' · '), byNeed(cs, reviews), here);
  const key = `${s.id}/${t.id}`, mine = docs.filter((d) => d.topic === key);
  const quick = list.filter(isQuick);
  const kinds = (Object.keys(KIND_PLURAL) as Kind[]).filter((k) => all.some((c) => c.kind === k));
  return (
    <div className="page">
      <header className="head"><div><Link to="/temas" className="sub acc">{s.name}</Link><h1>{t.name}</h1></div></header>
      <Resume key={here} back={here} />
      <div className="chips"><button className={'chip' + (!kind ? ' on' : '')} onClick={() => setKind('')}>Todo · {all.length}</button>{kinds.map((k) => <button key={k} className={'chip' + (kind === k ? ' on' : '')} onClick={() => setKind(k)}>{KIND_PLURAL[k]} · {all.filter((c) => c.kind === k).length}</button>)}</div>
      <div className="two">
        <button className="btn primary" disabled={!list.length} onClick={() => go(list)}><Icon name="play" size={18} />Estudiar</button>
        <button className="btn" disabled={!quick.length} onClick={() => go(quick, true)}><Icon name="bolt" size={18} />Solo cortas</button>
      </div>
      {mine.length > 0 && <section className="stack tight"><h2>Mis documentos</h2><div className="card list">{mine.map((d) => <DocRow key={d.id} d={d} />)}</div></section>}
      <section className="card list">{list.map((c) => <CardRow key={c.id} id={c.id} />)}{!list.length && <div className="empty">Aún no hay fichas en este tema.</div>}</section>
      <div className="two">
        <button className="btn" onClick={() => { void saveSettings({ topicOrder: [t.id, ...settings.topicOrder.filter((x) => x !== t.id)] }); showToast('Este tema irá primero en el plan'); }}>Poner primero en el plan</button>
        <button className="btn" onClick={() => nav(`/ficha/nueva?s=${s.id}&t=${t.id}`)}><Icon name="plus" size={18} />Ficha</button>
        <button className="btn" onClick={() => nav(`/documentos?t=${encodeURIComponent(key)}`)}><Icon name="page" size={18} />Documento</button>
      </div>
    </div>
  );
}
