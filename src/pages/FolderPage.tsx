import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useStore } from '../store/Store';
import { Badge, Icon, Sheet } from '../components/ui';
import { uid } from '../lib/dates';
import { isKey } from '../lib/key';
import { active, byNeed } from '../lib/plan';
import { start } from '../lib/session';
import type { Card, Folder } from '../types';
import { CardRow } from './Topics';

/** Dos carpetas fijas: las de la estrella y las descartadas. */
const STAR = 'imprescindibles', OFF = 'descartadas';
const inside = (id: string, c: Card) => (id === OFF ? !!c.off : active(c) && (id === STAR ? isKey(c.id) : !!c.folders?.includes(id)));
const count = (n: number) => (n === 1 ? '1 ficha' : `${n} fichas`);

export function FolderList() {
  const { cards, settings } = useStore();
  const [add, setAdd] = useState(false);
  const n = (id: string) => cards.filter((c) => inside(id, c)).length;
  const row = (id: string, name: string, icon: string) => <Link key={id} to={'/carpeta/' + id} className="item"><Badge icon={icon} /><div className="grow"><b className="ell">{name}</b><div className="small muted">{count(n(id))}</div></div><Icon name="right" size={18} /></Link>;
  if (!cards.length) return null;
  return (
    <section className="stack tight">
      <div className="between"><h2>Carpetas</h2><button className="link" onClick={() => setAdd(true)}>Nueva</button></div>
      <div className="card list">
        {n(STAR) > 0 && row(STAR, 'Imprescindibles', 'flag')}
        {settings.folders.map((f) => row(f.id, f.name, 'folder'))}
        {row(OFF, 'Descartadas', 'off')}
      </div>
      {add && <NameForm onClose={() => setAdd(false)} />}
    </section>
  );
}

function NameForm({ f, onClose }: { f?: Folder; onClose: () => void }) {
  const { settings, saveSettings } = useStore();
  const [name, setName] = useState(f?.name ?? '');
  const save = () => {
    const n = name.trim();
    if (!n) return;
    void saveSettings({ folders: f ? settings.folders.map((x) => (x.id === f.id ? { ...x, name: n } : x)) : [...settings.folders, { id: uid(), name: n }] });
    onClose();
  };
  return <Sheet title={f ? 'Cambiar el nombre' : 'Nueva carpeta'} onClose={onClose}><form className="stack" onSubmit={(e) => { e.preventDefault(); save(); }}><label className="field">Nombre<input id="fo-name" className="input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} required /></label><button className="btn primary">Guardar</button></form></Sheet>;
}

export function FolderPage() {
  const { id = '' } = useParams();
  const { cards, reviews, settings, saveCard, saveCards, saveSettings } = useStore();
  const nav = useNavigate();
  const [edit, setEdit] = useState(false);
  const [del, setDel] = useState(false);
  const f = settings.folders.find((x) => x.id === id);
  const name = id === STAR ? 'Imprescindibles' : id === OFF ? 'Descartadas' : f?.name;
  if (!name) return <div className="page"><p>Esta carpeta ya no existe.</p><Link to="/temas" className="btn">Volver a Temas</Link></div>;
  const list = cards.filter((c) => inside(id, c));
  const without = (c: Card): Card => ({ ...c, folders: c.folders?.filter((x) => x !== id) });
  const remove = () => {
    const cs = cards.filter((c) => c.folders?.includes(id));
    if (cs.length) void saveCards(cs.map(without));
    void saveSettings({ folders: settings.folders.filter((x) => x.id !== id) });
    nav('/temas', { replace: true });
  };
  return (
    <div className="page">
      <header className="head"><div className="row"><button className="icon-btn" aria-label="Volver" onClick={() => nav(-1)}><Icon name="left" /></button><h1>{name}</h1></div>
        {f && <div className="row"><button className="icon-btn" aria-label="Cambiar el nombre" onClick={() => setEdit(true)}><Icon name="pen" /></button><button className="icon-btn" aria-label="Borrar la carpeta" onClick={() => setDel(true)}><Icon name="trash" /></button></div>}</header>
      {id === OFF ? <p className="muted">No salen en el plan ni al estudiar. Puedes recuperarlas cuando quieras, con sus repasos.</p>
        : <button className="btn primary" disabled={!list.length} onClick={() => start(nav, name, byNeed(list, reviews), '/carpeta/' + id)}><Icon name="play" size={18} />{list.length ? `Practicar ${count(list.length)}` : 'Practicar'}</button>}
      <section className="card list">
        {list.map((c) => id === STAR ? <CardRow key={c.id} id={c.id} /> : <div className="off-row" key={c.id}><CardRow id={c.id} />
          <button className="icon-btn flat" aria-label={(id === OFF ? 'Recuperar ' : 'Sacar de la carpeta ') + c.title} onClick={() => void saveCard(id === OFF ? { ...c, off: undefined } : without(c))}><Icon name={id === OFF ? 'redo' : 'x'} size={18} /></button></div>)}
        {!list.length && <div className="empty">{id === OFF ? 'No has descartado ninguna.' : 'Está vacía. Abre una ficha y pulsa «Carpeta» para guardarla aquí.'}</div>}
      </section>
      {edit && <NameForm f={f} onClose={() => setEdit(false)} />}
      {del && <Sheet title="¿Borrar esta carpeta?" onClose={() => setDel(false)}><p className="muted">Las fichas no se borran: siguen en su tema.</p><button className="btn danger" onClick={remove}>Borrar carpeta</button></Sheet>}
    </div>
  );
}
