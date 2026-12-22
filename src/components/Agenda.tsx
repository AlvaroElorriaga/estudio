import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../store/Store';
import { addDays, addTime, dayLabel, fmtMin, uid } from '../lib/dates';
import { start } from '../lib/session';
import type { Session, Task } from '../types';
import { Badge, Icon, Sheet } from './ui';
import { TaskForm } from './TaskForm';

const T_ICON: Record<Task['kind'], string> = { study: 'book', task: 'check', exam: 'flag', deadline: 'clock', mock: 'clock' };
type Row = { key: string; time: string; title: string; sub: string; icon: string; minutes: number; done: boolean; part?: string; s?: Session; t?: Task };

/** Filas de un día: lo tuyo con hora fija y lo de la app a continuación. */
export function useRows(date: string): Row[] {
  const { now, tasks, todaySessions, plan, doneToday, settings, reviews } = useStore();
  const mine = tasks.filter((t) => t.date === date);
  const auto = date === now ? todaySessions : plan.byDay[date] ?? [];
  let clock = settings.startTime;
  const rows: Row[] = [];
  const isDone = (ids: string[]) => ids.filter((c) => (date === now ? doneToday.has(c) : reviews[c]?.last === date)).length;
  for (const s of auto) {
    const n = isDone(s.cards);
    rows.push({ key: s.id, time: clock, title: s.title, sub: s.sub, icon: s.icon, minutes: s.minutes, done: n === s.cards.length, part: n && n < s.cards.length ? `${n} de ${s.cards.length}` : undefined, s });
    clock = addTime(clock, s.minutes);
  }
  for (const t of mine) {
    const timed = t.kind === 'study' || t.kind === 'task' || t.kind === 'mock';
    rows.push({ key: t.id, time: t.time ?? (timed ? clock : ''), title: t.title, sub: t.kind === 'exam' ? 'Examen' : t.kind === 'deadline' ? 'Entrega' : t.kind === 'mock' ? 'Simulacro con reloj' : t.note || 'Añadida por ti', icon: T_ICON[t.kind], minutes: timed ? t.minutes : 0, done: !!t.done, t });
    if (timed && !t.time) clock = addTime(clock, t.minutes);
  }
  return rows.sort((a, b) => (a.time || '00').localeCompare(b.time || '00'));
}

export function Agenda({ date }: { date: string }) {
  const { now, saveTask, skipSession, doneToday, showToast } = useStore();
  const nav = useNavigate();
  const rows = useRows(date);
  const [edit, setEdit] = useState<Task | null>(null);
  const [menu, setMenu] = useState<Session | null>(null);
  const isToday = date === now;
  const cur = isToday ? rows.find((r) => !r.done && (r.s || r.t?.kind !== 'exam')) : undefined;
  const open = (r: Row) => {
    if (r.s) { const left = r.s.cards.filter((c) => !doneToday.has(c)); start(nav, r.s.title, left.length ? left : r.s.cards); }
    else if (r.t?.kind === 'mock') nav('/simulacro/' + r.t.id);
    else if (r.t?.cards?.length) start(nav, r.t.title, r.t.cards);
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
              {(r.t || !r.done) && date >= now && <button className="icon-btn flat" aria-label={`Opciones de ${r.title}`} onClick={() => (r.t ? setEdit(r.t) : setMenu(r.s!))}><Icon name="pen" size={18} /></button>}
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
          <label className="field">Pasar a otro día<input id="mv" className="input" type="date" min={now} onChange={(e) => e.target.value && e.target.value >= now && move(menu, e.target.value)} /></label>
          {isToday && <button className="btn danger" onClick={() => { skipSession(menu.id); setMenu(null); }}>Quitar de hoy</button>}
        </div>
      </Sheet>}
    </div>
  );
}
