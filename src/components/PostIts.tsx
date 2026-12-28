import { useRef, useState } from 'react';
import { useStore } from '../store/Store';
import { readIdea, tidy, unwrap } from '../lib/claude';
import { dayLabel, uid } from '../lib/dates';
import { blocks, carry, lastPending, pendingOf } from '../lib/notes';
import { PIN, type Card, type Todo } from '../types';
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
  const { notes, saveNote } = useStore();
  const [edit, setEdit] = useState(false);
  const [shut, toggle] = useShut('fijo');
  const text = notes[PIN]?.text ?? '';
  return (
    <section className="postit pin">
      <div className="between"><button className="grow" aria-expanded={!shut} onClick={toggle}><b>Para no olvidar</b></button><button className="edit" aria-label="Escribir en «Para no olvidar»" onClick={() => setEdit(true)}><Icon name="pen" size={18} /></button></div>
      {!shut && (text ? <PinText text={text} /> : <button className="hollow" onClick={() => setEdit(true)}>Fórmulas y cosas que quieras tener siempre a la vista.</button>)}
      {edit && <NoteForm title="Para no olvidar" tone=" pin" hint={'- Hölder: $\\|fg\\|_1 \\le \\|f\\|_p \\|g\\|_q$'} first={text} onSave={(t) => saveNote({ id: PIN, text: t })} onClose={() => setEdit(false)} />}
    </section>
  );
}

/** El post-it azul: cada título en negrita abre y cierra su bloque. */
export const PinText = ({ text }: { text: string }) => <>{blocks(text).map((b, i) => (b.title ? <Fold key={b.title + i} title={b.title} body={b.body} /> : <Md key={i}>{b.body}</Md>))}</>;
function Fold({ title, body }: { title: string; body: string }) {
  const [shut, toggle] = useShut('azul:' + title);
  return <div><button className={'fold' + (shut ? ' shut' : '')} aria-expanded={!shut} onClick={toggle}><Md>{title}</Md><Icon name="right" size={16} /></button>{!shut && <Md>{body}</Md>}</div>;
}

/** El post-it de una ficha. Al practicar sale tapado, para que no te dé la respuesta. */
export function IdeaNote({ card, hide }: { card: Card; hide: boolean }) {
  const { saveCard } = useStore();
  const [edit, setEdit] = useState(false);
  const [seen, setSeen] = useState(false);
  const text = card.idea ?? '';
  const shut = hide && !seen && !!text;
  return <>
    <section className="postit">
      <div className="between"><b>Idea general</b>{!shut && <button className="edit" aria-label="Escribir la idea general" onClick={() => setEdit(true)}><Icon name="pen" size={18} /></button>}</div>
      {shut ? <button className="hollow" onClick={() => setSeen(true)}>Tapada para que lo intentes antes. Toca para verla.</button>
        : text ? <Md>{text}</Md> : <><button className="hollow" onClick={() => setEdit(true)}>Escribe con tus palabras cómo se hace.</button><PasteIdea card={card} className="carry" onDone={() => setSeen(true)} onBlocked={() => setEdit(true)} /></>}
    </section>
    {edit && <NoteForm title="Idea general" hint="Acotar por una función integrable y usar DCT" first={text} onSave={(t) => { setSeen(true); void saveCard({ ...card, idea: tidy(unwrap(t)) || undefined }); }} onClose={() => setEdit(false)} />}
  </>;
}

/** Pega en el post-it la idea que has copiado del chat de Claude. */
export function PasteIdea({ card, className, onDone, onBlocked }: { card: Card; className: string; onDone?: () => void; onBlocked: () => void }) {
  const { saveCard, showToast } = useStore();
  const paste = async () => {
    let src = '';
    try { src = await navigator.clipboard.readText(); } catch { showToast('No se pudo leer lo copiado. Pégala a mano'); onBlocked(); return; }
    const idea = readIdea(src);
    if (!idea) { showToast('Primero copia la idea en el chat de Claude'); return; }
    void saveCard({ ...card, idea }); showToast('Idea guardada en el post-it'); onDone?.();
  };
  return <button className={className} onClick={() => void paste()}>{card.idea ? 'Cambiar mi idea por la de Claude' : 'Pegar la idea de Claude'}</button>;
}

export function NoteForm({ title, tone = '', hint, first, onSave, onClose }: { title: string; tone?: string; hint: string; first: string; onSave: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState(first);
  const saved = useRef(first), area = useRef<HTMLTextAreaElement>(null);
  // Se guarda al salir del cuadro y al cerrar, para no perder nada.
  const save = () => { if (text !== saved.current) { saved.current = text; onSave(text); } };
  return (
    <Sheet title={title} onClose={() => { save(); onClose(); }}>
      <textarea id="pi-f" ref={area} className="input" rows={7} aria-label={title} placeholder={hint} value={text} onChange={(e) => setText(e.target.value.includes('@@@ FIN') ? unwrap(e.target.value) : e.target.value)} onBlur={save} />
      <Symbols area={area} value={text} onChange={setText} />
      <span className="small muted">Una línea que empieza por «- » sale como lista, **así** sale en negrita y las fórmulas van entre signos $.</span>
      {text.trim() && <div className={'postit' + tone}><Md>{text}</Md></div>}
      <button className="btn primary" onClick={() => { save(); onClose(); }}>Listo</button>
    </Sheet>
  );
}
