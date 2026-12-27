import { useRef, useState } from 'react';
import { useStore } from '../store/Store';
import { dayLabel, uid } from '../lib/dates';
import { carry, lastPending, pendingOf } from '../lib/notes';
import { PIN, type Todo } from '../types';
import { Icon, Md, Sheet, Symbols } from './ui';

/** Dos post-its: las tareas de ese día y lo que no hay que olvidar, que está siempre. */
export function PostIts({ date }: { date: string }) {
  return <div className="postits"><DayNote date={date} /><PinNote /></div>;
}

/** Plegado o no, se recuerda en este dispositivo. */
function useShut(k: string) {
  const key = 'estudio:plegado:' + k;
  const [shut, setShut] = useState(() => { try { return !!localStorage.getItem(key); } catch { return false; } });
  return [shut, () => { try { if (shut) localStorage.removeItem(key); else localStorage.setItem(key, '1'); } catch { /* nada */ } setShut(!shut); }] as const;
}

function DayNote({ date }: { date: string }) {
  const { notes, saveNote, now } = useStore();
  const [t, setT] = useState('');
  const [shut, toggle] = useShut('dia');
  const note = notes[date] ?? { id: date }, items = note.items ?? [], left = pendingOf(note).length;
  const put = (l: Todo[]) => saveNote({ ...note, items: l });
  const old = date === now ? lastPending(notes, now) : undefined, n = pendingOf(old).length;
  return (
    <section className="postit">
      <button className="between" aria-expanded={!shut} onClick={toggle}><b>{date === now ? 'Tareas de hoy' : `Tareas del ${dayLabel(date).toLowerCase()}`}</b><span className="small">{items.length ? (left ? `${left} por hacer` : 'Todo hecho') : ''}</span></button>
      {!shut && <>
        {items.length > 0 && <ul>{items.map((x) => <li key={x.id}>
          <label><input type="checkbox" checked={!!x.done} onChange={() => put(items.map((y) => (y.id === x.id ? { ...y, done: !y.done } : y)))} /><span className={x.done ? 'did' : ''}>{x.t}</span></label>
          <button aria-label={'Quitar ' + x.t} onClick={() => put(items.filter((y) => y.id !== x.id))}><Icon name="x" size={16} /></button>
        </li>)}</ul>}
        <form onSubmit={(e) => { e.preventDefault(); if (!t.trim()) return; put([...items, { id: uid(), t: t.trim() }]); setT(''); }}>
          <input id="pi-t" placeholder="Escribe una tarea" aria-label="Nueva tarea" enterKeyHint="done" autoComplete="off" value={t} onChange={(e) => setT(e.target.value)} />
          <button aria-label="Añadir la tarea" disabled={!t.trim()}><Icon name="plus" size={20} /></button>
        </form>
        {old && <button className="carry" onClick={() => carry(old, note).forEach(saveNote)}>Traer {n === 1 ? 'la que quedó' : `las ${n} que quedaron`} del {dayLabel(old.id).toLowerCase()}</button>}
      </>}
    </section>
  );
}

function PinNote() {
  const { notes } = useStore();
  const [edit, setEdit] = useState(false);
  const [shut, toggle] = useShut('fijo');
  const text = notes[PIN]?.text ?? '';
  return (
    <section className="postit pin">
      <div className="between"><button className="grow" aria-expanded={!shut} onClick={toggle}><b>Para no olvidar</b></button><button className="edit" aria-label="Escribir en «Para no olvidar»" onClick={() => setEdit(true)}><Icon name="pen" size={18} /></button></div>
      {!shut && (text ? <Md>{text}</Md> : <button className="hollow" onClick={() => setEdit(true)}>Fórmulas y cosas que quieras tener siempre a la vista.</button>)}
      {edit && <PinForm first={text} onClose={() => setEdit(false)} />}
    </section>
  );
}

function PinForm({ first, onClose }: { first: string; onClose: () => void }) {
  const { saveNote } = useStore();
  const [text, setText] = useState(first);
  const saved = useRef(first), area = useRef<HTMLTextAreaElement>(null);
  // Se guarda al salir del cuadro y al cerrar, para no perder nada.
  const save = () => { if (text !== saved.current) { saved.current = text; saveNote({ id: PIN, text }); } };
  return (
    <Sheet title="Para no olvidar" onClose={() => { save(); onClose(); }}>
      <textarea id="pi-f" ref={area} className="input" rows={7} aria-label="Lo que quieres recordar" placeholder={'- Hölder: $\\|fg\\|_1 \\le \\|f\\|_p \\|g\\|_q$'} value={text} onChange={(e) => setText(e.target.value)} onBlur={save} />
      <Symbols area={area} value={text} onChange={setText} />
      <span className="small muted">Una línea que empieza por «- » sale como lista, **así** sale en negrita y las fórmulas van entre signos $.</span>
      {text.trim() && <div className="postit pin"><Md>{text}</Md></div>}
      <button className="btn primary" onClick={() => { save(); onClose(); }}>Listo</button>
    </Sheet>
  );
}
