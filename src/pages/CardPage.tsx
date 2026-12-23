import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useStore } from '../store/Store';
import { CardView } from '../components/CardView';
import { Thumb } from '../components/Sheets';
import { Icon, Md, Sheet } from '../components/ui';
import { uid } from '../lib/dates';
import { start } from '../lib/session';
import { KIND_LABEL, type Card, type Kind } from '../types';

export function CardPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { card, subjects, reviews, attempts, saveCard, deleteCards, showToast, sheets } = useStore();
  const nav = useNavigate();
  const isNew = id === 'nueva';
  const [edit, setEdit] = useState(isNew);
  const [del, setDel] = useState(false);
  const s0 = subjects.find((s) => s.id === params.get('s')) ?? subjects[0];
  const c: Card | undefined = isNew
    ? s0 && { id: uid(), subject: s0.id, topic: params.get('t') ?? s0.topics[0].id, kind: 'def', title: '', front: '', back: '', keys: [], hints: [], minutes: 2, weight: 2, order: 800, source: 'me' }
    : card[id!];
  if (!c) return <div className="page"><p>{isNew ? 'Crea primero una asignatura.' : 'Esta ficha ya no existe.'}</p><button className="btn" onClick={() => nav('/temas')}>Ir a Temas</button></div>;
  if (edit) return <Editor c={c} onDone={(to) => (isNew ? nav(to ? '/ficha/' + to : '/temas', { replace: true }) : setEdit(false))} />;
  const r = reviews[c.id], at = attempts.filter((a) => a.card === c.id), mine = sheets.filter((x) => x.card === c.id).reverse();
  return (
    <div className="page wide">
      <header className="head"><button className="icon-btn" aria-label="Volver" onClick={() => nav(-1)}><Icon name="left" /></button><div className="row"><button className="icon-btn" aria-label="Editar" onClick={() => setEdit(true)}><Icon name="pen" /></button><button className="icon-btn" aria-label="Borrar" onClick={() => setDel(true)}><Icon name="trash" /></button></div></header>
      {c.draft ? <div className="card stack"><b>Borrador de la IA</b><span className="small muted">Compruébalo con tus apuntes. No entra en el plan hasta que lo apruebes.</span><button className="btn primary" onClick={() => { void saveCard({ ...c, draft: undefined }); showToast('Ficha aprobada'); nav(-1); }}><Icon name="check" size={18} />Aprobar</button></div>
        : <button className="btn primary" onClick={() => start(nav, c.title, [c.id], '/ficha/' + c.id)}><Icon name="play" size={18} />Practicar</button>}
      <CardView key={c.id} card={c} />
      {(r || at.length > 0 || mine.length > 0) && <section className="card stack"><h2>Tu historial</h2>
        {r && <span className="small muted">{r.n} {r.n === 1 ? 'repaso' : 'repasos'}. El próximo, el {r.due.split('-').reverse().join('/')}.</span>}
        {mine.length > 0 && <div className="thumbs">{mine.map((x) => <Thumb key={x.id} s={x} />)}</div>}
        {at.map((a) => <details key={a.id}><summary><b>{String(a.score).replace('.', ',')}</b> · {a.at.slice(0, 10).split('-').reverse().join('/')} · {a.mode === 'photo' ? 'foto' : a.mode === 'sheet' ? 'hoja' : 'escrito'}{a.by === 'claude' ? ' · Claude' : ''}</summary>{a.missing.length > 0 && <b className="small">Te falta o está mal</b>}{a.missing.map((m, i) => <Md key={'m' + i}>{'- ' + m}</Md>)}{a.good.length > 0 && <b className="small">Está bien</b>}{a.good.map((m, i) => <Md key={'g' + i}>{'- ' + m}</Md>)}{a.english.length > 0 && <b className="small">Tu inglés</b>}{a.english.map((m, i) => <div key={'e' + i} className="small">{m}</div>)}{a.comment && <Md className="muted">{a.comment}</Md>}{a.solution && <><b className="small">Solución de Claude</b><Md>{a.solution}</Md></>}{a.text && <p className="small muted pre">{a.text}</p>}</details>)}
      </section>}
      {del && <Sheet title="¿Borrar esta ficha?" onClose={() => setDel(false)}><p className="muted">Se borran también sus repasos. No se puede deshacer.</p><button className="btn danger" onClick={() => { void deleteCards([c.id]); nav(-1); }}>Borrar</button></Sheet>}
    </div>
  );
}

function Editor({ c, onDone }: { c: Card; onDone: (id?: string) => void }) {
  const { subjects, saveCard } = useStore();
  const [x, setX] = useState({ ...c, keysT: c.keys.join('\n'), hintsT: c.hints.join('\n') });
  const set = (p: Partial<typeof x>) => setX({ ...x, ...p });
  const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);
  const s = subjects.find((y) => y.id === x.subject) ?? subjects[0];
  const area = (k: 'front' | 'back' | 'es' | 'keysT' | 'hintsT', label: string, rows: number, req = false) => <label className="field">{label}<textarea id={'c-' + k} className="input" rows={rows} value={x[k] ?? ''} onChange={(e) => set({ [k]: e.target.value })} required={req} /></label>;
  return (
    <form className="page" onSubmit={(e) => { e.preventDefault(); const { keysT, hintsT, ...rest } = x; void saveCard({ ...rest, keys: lines(keysT), hints: lines(hintsT) }); onDone(c.id); }}>
      <header className="head"><h1>{c.title ? 'Editar ficha' : 'Nueva ficha'}</h1><button type="button" className="icon-btn" aria-label="Cancelar" onClick={() => onDone()}><Icon name="x" /></button></header>
      <div className="two">
        <label className="field">Asignatura<select id="c-s" className="input" value={x.subject} onChange={(e) => set({ subject: e.target.value, topic: subjects.find((y) => y.id === e.target.value)!.topics[0].id })}>{subjects.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select></label>
        <label className="field">Tema<select id="c-t" className="input" value={x.topic} onChange={(e) => set({ topic: e.target.value })}>{s.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label className="field">Tipo<select id="c-k" className="input" value={x.kind} onChange={(e) => set({ kind: e.target.value as Kind })}>{Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field">Minutos<input id="c-m" className="input" type="number" min={1} max={120} value={x.minutes} onChange={(e) => set({ minutes: Math.max(1, Number(e.target.value)) })} /></label>
      </div>
      <label className="field">Título<input id="c-title" className="input" value={x.title} onChange={(e) => set({ title: e.target.value })} required /></label>
      {area('front', 'Pregunta', 3, true)}{area('back', 'Respuesta', 8, true)}{area('keysT', 'Puntos clave, uno por línea', 4)}{area('hintsT', 'Pistas, una por línea', 3)}{area('es', 'Explicación en español', 3)}
      <span className="small muted">Las fórmulas van entre signos $, por ejemplo $\int_X |f|\,d\mu$.</span>
      <div className="card"><span className="small strong muted">Así se verá la respuesta</span><Md>{x.back || '…'}</Md></div>
      <button className="btn primary">Guardar</button>
    </form>
  );
}
