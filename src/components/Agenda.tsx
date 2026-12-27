import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../store/Store';
import { addDays, dayLabel, fmtMin, uid } from '../lib/dates';
import { start } from '../lib/session';
import { layout, toTime } from '../lib/agenda';
import type { Session, Task } from '../types';
import { Badge, Icon, Sheet } from './ui';
import { TaskForm } from './TaskForm';

const T_ICON: Record<Task['kind'], string> = { study: 'book', task: 'check', exam: 'flag', deadline: 'clock', mock: 'clock', busy: 'cal' };
const SUB: Partial<Record<Task['kind'], string>> = { exam: 'Examen', deadline: 'Entrega', mock: 'Simulacro con reloj', busy: 'Compromiso' };
type Row = { key: string; time: string; title: string; sub: string; icon: string; minutes: number; done: boolean; part?: string; s?: Session; t?: Task };

/** Filas de un día: lo que tiene hora fija y, alrededor, lo de la app. */
export function useRows(date: string): Row[] {
  const { now, tasks, todaySessions, plan, doneToday, settings, reviews, days } = useStore();
  const auto = date === now ? todaySessions : plan.byDay[date] ?? [];
  const count = (ids: string[]) => ids.filter((c) => (date === now ? doneToday.has(c) : reviews[c]?.last === date)).length;
  return layout(auto.map((s) => ({ s, done: count(s.cards) === s.cards.length })), tasks.filter((t) => t.date === date), settings.startTime, days[date]?.resume).map(({ key, from, minutes, done, s, t }) => {
    const base = { key, time: from === null ? '' : toTime(from), minutes, done };
    if (s) { const n = count(s.cards); return { ...base, title: s.title, sub: s.sub, icon: s.icon, part: n && !done ? `${n} de ${s.cards.length}` : undefined, s }; }
    return { ...base, title: t!.title, sub: SUB[t!.kind] ?? (t!.note || 'Añadida por ti'), icon: T_ICON[t!.kind], t };
  });
}

export function Agenda({ date }: { date: string }) {
  const { now, saveTask, skipSession, doneToday, showToast, card } = useStore();
  const nav = useNavigate();
  const rows = useRows(date);
  const [edit, setEdit] = useState<Task | null>(null);
  const [menu, setMenu] = useState<Session | null>(null);
  const [to, setTo] = useState('');
  const isToday = date === now;
  const cur = isToday ? rows.find((r) => !r.done && (r.s || (r.t?.kind !== 'exam' && r.t?.kind !== 'busy'))) : undefined;
  const open = (r: Row) => {
    if (r.s) { const left = r.s.cards.filter((c) => !doneToday.has(c)); start(nav, r.s.title, left.length ? left : r.s.cards); }
    else if (r.t?.kind === 'mock') nav('/simulacro/' + r.t.id);
    else if (r.t?.cards?.length) { const on = r.t.cards.filter((c) => !card[c]?.off); start(nav, r.t.title, on.length ? on : r.t.cards); }
    else if (r.t) void saveTask({ ...r.t, done: !r.t.done });
  };
  const move = (s: Session, to: string) => {
    void saveTask({ id: uid(), date: to, title: s.title, kind: 'study', minutes: s.minutes, note: s.sub, cards: s.cards });
    if (isToday) skipSession(s.id);
    setMenu(null); showToast(`Movido al ${dayLabel(to).toLowerCase()}`);
  };
  if (!rows.length) return <div className="card empty">{date < now ? 'Sin tareas ese día.' : 'Nada para este día. Puedes añadir lo que quieras.'}</div>;
  return (
    <div className="agenda">
      {rows.map((r) => (
        <div className="slot" key={r.key}>
          <span className="time">{r.time}</span>
          <div className={'block' + (r === cur ? ' cur' : '') + (r.t?.kind === 'exam' ? ' exam' : '')}>
            <div className="row">
              <button className="row grow open" onClick={() => open(r)}>
                <Badge icon={r.icon} done={r.done} />
                <span className="grow"><b className="ell">{r.title}</b><span className="small muted">{[r.minutes ? fmtMin(r.minutes) : '', r.part, r.sub].filter(Boolean).join(' · ')}</span></span>
              </button>
              {(r.t || !r.done) && date >= now && <button className="icon-btn flat" aria-label={`Opciones de ${r.title}`} onClick={() => (r.t ? setEdit(r.t) : (setTo(addDays(date, 1)), setMenu(r.s!)))}><Icon name="pen" size={18} /></button>}
            </div>
            {r === cur && (r.s || r.t?.cards || r.t?.kind === 'mock') && <button className="btn primary" onClick={() => open(r)}><Icon name="play" size={18} />{r.part ? 'Seguir' : 'Empezar'}</button>}
          </div>
        </div>
      ))}
      {edit && <TaskForm task={edit} onClose={() => setEdit(null)} />}
      {menu && <Sheet title={menu.title} onClose={() => setMenu(null)}>
        <p className="muted">{fmtMin(menu.minutes)} · {menu.sub}</p>
        <div className="stack">
          {!isToday && <button className="btn primary" onClick={() => start(nav, menu.title, menu.cards)}><Icon name="play" size={18} />Hacerla ya</button>}
          <button className="btn" onClick={() => move(menu, addDays(date, 1))}>Pasar al día siguiente</button>
          {/* El iPad cambia la fecha nada más abrir el calendario: solo se mueve al pulsar el botón. */}
          <label className="field">O elige otro día<input id="mv" className="input" type="date" min={now} value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <button className="btn" disabled={!to || to < now || to === date} onClick={() => move(menu, to)}>{!to ? 'Elige un día' : to < now ? 'Ese día ya ha pasado' : to === date ? 'Ya está en ese día' : `Pasar al ${dayLabel(to).toLowerCase()}`}</button>
          {isToday && <button className="btn danger" onClick={() => { skipSession(menu.id); setMenu(null); }}>Quitar de hoy</button>}
        </div>
      </Sheet>}
    </div>
  );
}
