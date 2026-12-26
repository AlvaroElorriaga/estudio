import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon, Sheet } from './ui';
import { TaskForm } from './TaskForm';

export function AddSheet({ onClose, date }: { onClose: () => void; date?: string }) {
  const nav = useNavigate();
  const [task, setTask] = useState(!!date);
  if (task) return <TaskForm onClose={onClose} date={date} />;
  const go = (to: string) => { onClose(); nav(to); };
  const opts: [string, string, string, () => void][] = [
    ['cal', 'Tarea, examen o entrega', 'Aparece en tu calendario', () => setTask(true)],
    ['upload', 'Subir apuntes', 'Un PDF o fotos; la IA propone fichas', () => go('/apuntes')],
    ['page', 'Guardar un documento', 'Resúmenes, mapas mentales y esquemas', () => go('/documentos')],
    ['pen', 'Escribir una ficha', 'La haces tú a mano', () => go('/ficha/nueva')],
    ['cards', 'Asignatura o tema', 'Para estudiar otra cosa', () => go('/temas?nueva=1')],
  ];
  return (
    <Sheet title="Añadir" onClose={onClose}>
      <div className="list">{opts.map(([i, a, b, f]) => <button key={a} className="item" onClick={f}><div className="badge"><Icon name={i} /></div><div className="grow"><b>{a}</b><div className="small muted">{b}</div></div><Icon name="right" size={18} /></button>)}</div>
    </Sheet>
  );
}
