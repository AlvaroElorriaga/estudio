import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useStore } from '../store/Store';
import { uid } from '../lib/dates';
import { start } from '../lib/session';
import { isKey } from '../lib/key';
import { active } from '../lib/plan';
import { KIND_LABEL, type Kind, type Subject } from '../types';
import { Badge, Bar, Icon, Sheet, Star } from '../components/ui';
import { FolderList } from './FolderPage';

const ICON: Record<Kind, string> = { def: 'cards', thm: 'cards', proof: 'book', example: 'search', error: 'x', exercise: 'pen' };
export function CardRow({ id }: { id: string }) {
  const { card, reviews, settings } = useStore();
  const c = card[id], r = reviews[id];
  return (
    <Link to={'/ficha/' + id} className="item">
      <Badge icon={ICON[c.kind]} done={(r?.n ?? 0) >= settings.minReviews && r?.lastGrade === 2} />
      <div className="grow"><b className="ell">{isKey(id) && <><Star /> </>}{c.title}</b><div className="small muted">{[c.ref, KIND_LABEL[c.kind], c.draft ? 'borrador' : r ? `${r.n} ${r.n === 1 ? 'repaso' : 'repasos'}` : 'sin ver', c.flagged ? 'por revisar' : '', c.off ? 'descartada' : ''].filter(Boolean).join(' · ')}</div></div>
      {r && <i className={'dot g' + r.lastGrade} aria-label={['Mal', 'Regular', 'Bien'][r.lastGrade]} />}
    </Link>
  );
}

export function Topics() {
  const { subjects, cards, reviews, settings, docs } = useStore();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Subject | null>(params.get('nueva') ? blank(subjects.length) : null);
  const only = params.get('borradores') ? 'draft' : params.get('dudas') ? 'flag' : params.get('fallos') ? 'fail' : '';
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const list = q.trim() ? cards.filter((c) => norm(`${c.title} ${c.ref ?? ''} ${c.front}`).includes(norm(q.trim())))
    : only ? cards.filter((c) => (only === 'draft' ? c.draft : only === 'flag' ? c.flagged : !c.off && reviews[c.id]?.lastGrade === 0)) : null;
  const CHIPS: [string, string, number][] = [['fallos', 'Falladas', cards.filter((c) => !c.off && reviews[c.id]?.lastGrade === 0).length], ['dudas', 'Por revisar', cards.filter((c) => c.flagged).length], ['borradores', 'Borradores', cards.filter((c) => c.draft).length]];
  return (
    <div className="page">
      <header className="head"><h1>Temas</h1><button className="icon-btn" aria-label="Nueva asignatura" onClick={() => setEdit(blank(subjects.length))}><Icon name="plus" /></button></header>
      <input id="q" className="input" type="search" placeholder="Buscar: Fubini, 5.16, Hölder…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar fichas" />
      <div className="chips">{CHIPS.filter((c) => c[2] > 0).map(([k, l, n]) => <button key={k} className={'chip' + (params.get(k) ? ' on' : '')} onClick={() => setParams(params.get(k) ? {} : { [k]: '1' })}>{l} · {n}</button>)}</div>
      {!list && <Link to="/documentos" className="card row"><Badge icon="page" /><div className="grow"><b>Mis documentos</b><div className="small muted">{docs.length ? `${docs.length} ${docs.length === 1 ? 'guardado' : 'guardados'}` : 'Resúmenes, mapas mentales y esquemas'}</div></div><Icon name="right" size={18} /></Link>}
      {!list && <FolderList />}
      {list ? <section className="card list">
        {list.slice(0, 80).map((c) => <CardRow key={c.id} id={c.id} />)}
        {!list.length && <div className="empty">No hay nada con eso.</div>}
        {list.length > 80 && <div className="small muted">Hay {list.length}. Afina la búsqueda para verlas todas.</div>}
      </section> : subjects.map((s) => (
        <section key={s.id} className="stack">
          <div className="between"><h2>{s.name}</h2><button className="link" onClick={() => setEdit(s)}>Editar</button></div>
          <div className="topics">{s.topics.map((t) => {
            const cs = cards.filter((c) => c.subject === s.id && c.topic === t.id && active(c));
            const got = cs.reduce((a, c) => a + Math.min(settings.minReviews, reviews[c.id]?.n ?? 0), 0);
            const bad = cs.filter((c) => reviews[c.id]?.lastGrade === 0).length;
            return <Link key={t.id} to={`/temas/${s.id}/${t.id}`} className="card stack tight"><b>{t.name}</b><span className="small muted">{cs.length} fichas{bad ? ` · ${bad} falladas` : ''}</span><Bar v={cs.length ? got / (cs.length * settings.minReviews) : 0} /></Link>;
          })}</div>
        </section>
      ))}
      {only === 'fail' && list && list.length > 0 && <button className="btn primary" onClick={() => start(nav, 'Falladas', list.map((c) => c.id), '/temas')}><Icon name="play" size={18} />Repasarlas ahora</button>}
      {edit && <SubjectForm s={edit} onClose={() => { setEdit(null); if (params.get('nueva')) setParams({}); }} />}
    </div>
  );
}
const blank = (order: number): Subject => ({ id: uid(), name: '', topics: [{ id: uid(), name: 'Tema 1' }], order });

function SubjectForm({ s, onClose }: { s: Subject; onClose: () => void }) {
  const { saveSubject, cards } = useStore();
  const [x, setX] = useState(s);
  return (
    <Sheet title={s.name ? 'Editar asignatura' : 'Nueva asignatura'} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); const topics = x.topics.filter((t) => t.name.trim()); if (!x.name.trim() || !topics.length) return; void saveSubject({ ...x, topics }); onClose(); }}>
        <label className="field">Nombre<input id="s-name" className="input" value={x.name} onChange={(e) => setX({ ...x, name: e.target.value })} required /></label>
        <div className="two"><label className="field">Examen<input id="s-exam" className="input" type="date" value={x.exam ?? ''} onChange={(e) => setX({ ...x, exam: e.target.value || undefined })} /></label><label className="field">Hora<input id="s-time" className="input" type="time" value={x.examTime ?? ''} onChange={(e) => setX({ ...x, examTime: e.target.value || undefined })} /></label></div>
        <label className="field">Aula<input id="s-place" className="input" value={x.examPlace ?? ''} onChange={(e) => setX({ ...x, examPlace: e.target.value || undefined })} /></label>
        <span className="strong small">Temas</span>
        {x.topics.map((t, i) => { const used = cards.some((c) => c.subject === s.id && c.topic === t.id); return <div className="row" key={t.id}><input id={'tp-' + t.id} aria-label={`Tema ${i + 1}`} className="input" value={t.name} onChange={(e) => setX({ ...x, topics: x.topics.map((y) => (y.id === t.id ? { ...y, name: e.target.value } : y)) })} />{!used && x.topics.length > 1 && <button type="button" className="icon-btn" aria-label="Quitar tema" onClick={() => setX({ ...x, topics: x.topics.filter((y) => y.id !== t.id) })}><Icon name="x" /></button>}</div>; })}
        <button type="button" className="btn" onClick={() => setX({ ...x, topics: [...x.topics, { id: uid(), name: '' }] })}><Icon name="plus" size={18} />Añadir tema</button>
        <button className="btn primary">Guardar</button>
      </form>
    </Sheet>
  );
}
