import { useState } from 'react';
import { useStore } from '../store/Store';
import { uid } from '../lib/dates';
import { download, toICS } from '../lib/files';
import type { Task } from '../types';
import { Icon, Seg, Sheet } from './ui';

type K = 'task' | 'study' | 'exam' | 'deadline';
export function TaskForm({ onClose, task, date }: { onClose: () => void; task?: Task; date?: string }) {
  const { now, saveTask, deleteTask, showToast } = useStore();
  const [t, setT] = useState<Task>(task ?? { id: uid(), date: date ?? now, title: '', kind: 'study', minutes: 30 });
  const set = (p: Partial<Task>) => setT({ ...t, ...p });
  const timed = t.kind !== 'exam' && t.kind !== 'deadline';
  return (
    <Sheet title={task ? 'Editar' : 'Añadir al calendario'} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (!t.title.trim()) return; void saveTask({ ...t, title: t.title.trim() }); showToast('Guardado en el calendario'); onClose(); }}>
        {t.kind !== 'mock' && t.kind !== 'busy' && <Seg<K> label="Tipo" value={t.kind as K} onChange={(kind) => set({ kind })} options={[['study', 'Estudio'], ['task', 'Tarea'], ['exam', 'Examen'], ['deadline', 'Entrega']]} />}
        <label className="field">Qué<input id="t-title" className="input" value={t.title} onChange={(e) => set({ title: e.target.value })} placeholder="Repasar Fubini en papel" required /></label>
        <div className="two">
          <label className="field">Día<input id="t-date" className="input" type="date" value={t.date} onChange={(e) => e.target.value && set({ date: e.target.value })} required /></label>
          <label className="field">Hora (opcional)<input id="t-time" className="input" type="time" value={t.time ?? ''} onChange={(e) => set({ time: e.target.value || undefined })} /></label>
        </div>
        {timed && <label className="field">Minutos<input id="t-min" className="input" type="number" inputMode="numeric" min={0} max={600} value={t.minutes} onChange={(e) => set({ minutes: Math.max(0, Number(e.target.value)) })} /><span className="small muted">{t.kind === 'busy' ? 'La app no pone estudio a esa hora.' : 'La app deja libre ese tiempo ese día.'}</span></label>}
        <label className="field">Nota (opcional)<input id="t-note" className="input" value={t.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></label>
        <button className="btn primary">Guardar</button>
        {task && <div className="two">
          <button type="button" className="btn" onClick={() => download('estudio.ics', toICS(t), 'text/calendar')}><Icon name="cal" size={18} />Al iPhone</button>
          <button type="button" className="btn danger" onClick={() => { void deleteTask(t.id); onClose(); }}><Icon name="trash" size={18} />Borrar</button>
        </div>}
      </form>
    </Sheet>
  );
}
