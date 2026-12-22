import { useState } from 'react';
import { useStore } from '../store/Store';
import { Agenda, useRows } from '../components/Agenda';
import { SecretaryButton } from '../components/Secretary';
import { AddSheet } from '../components/AddSheet';
import { Icon, Seg } from '../components/ui';
import { addDays, cap, DAY1, dayLabel, dayNum, diff, fmtMin, monday, monthName } from '../lib/dates';
import { FINAL_DAYS, minutesOn } from '../lib/plan';

const COLOR = ['cards', 'bolt', 'x'];
export function Week() {
  const { now, subjects, tasks, plan, settings, saveSettings, days } = useStore();
  const [view, setView] = useState<'week' | 'month'>('week');
  const [sel, setSel] = useState(now);
  // El mes no se mueve al tocar un día; solo con las flechas.
  const [first, setFirst] = useState(monday(now));
  const [adding, setAdding] = useState(false);
  const [mins, setMins] = useState(false);
  const mon = monday(sel);
  const week = DAY1.map((_, i) => addDays(mon, i));
  const label = (a: string, b: string) => `${dayNum(a)}${a.slice(5, 7) !== b.slice(5, 7) ? ' de ' + monthName(a) : ''} al ${dayNum(b)} de ${monthName(b)}`;
  const next = subjects.filter((s) => s.exam && s.exam >= now).sort((a, b) => a.exam!.localeCompare(b.exam!))[0];
  const step = view === 'week' ? 7 : 28;
  const go = (n: number) => { setSel(addDays(sel, n)); if (view === 'month') setFirst(addDays(first, n)); };
  const weeks = [0, 1, 2, 3].map((w) => Array.from({ length: 7 }, (_, i) => addDays(first, w * 7 + i)));
  const examOn = (d: string) => subjects.find((s) => s.exam === d) || tasks.find((t) => t.date === d && t.kind === 'exam');

  return (
    <div className="page">
      <header className="head">
        <div><span className="sub">{view === 'week' ? label(week[0], week[6]) : label(weeks[0][0], weeks[3][6])}</span><h1>{view === 'week' ? 'Semana' : next ? 'Hasta el examen' : 'Mes'}</h1></div>
        <div className="row"><button className="icon-btn" aria-label="Anterior" onClick={() => go(-step)}><Icon name="left" /></button><button className="icon-btn" aria-label="Siguiente" onClick={() => go(step)}><Icon name="right" /></button></div>
      </header>
      <Seg label="Vista" value={view} onChange={(v) => { setView(v); if (v === 'month' && (sel < first || diff(first, sel) > 27)) setFirst(mon); }} options={[['week', 'Semana'], ['month', 'Mes']]} />
      <div className="split">
        {view === 'week' ? (
          <section className="card cols">
            {week.map((d, i) => <DayCol key={d} d={d} l={DAY1[i]} on={d === sel} today={d === now} exam={!!examOn(d)} onClick={() => setSel(d)} />)}
          </section>
        ) : (
          <section className="card month">
            <div className="m7">{DAY1.map((l) => <span key={l} className="small strong muted">{l}</span>)}</div>
            {weeks.map((ds) => (
              <div key={ds[0]} className="stack tight">
                <span className="small strong acc">{phase(ds, next?.exam, tasks)}</span>
                <div className="m7">{ds.map((d) => {
                  const m = d < now ? (days[d]?.seconds ?? 0) / 60 : minutesOn(settings, d), ex = examOn(d);
                  const n = m === 0 || (d > now && next && !subjects.some((s) => s.exam && s.exam > d)) ? 0 : m < 30 ? 1 : m < 150 ? 2 : 3;
                  return <button key={d} className={'cell' + (d === sel ? ' on' : '') + (ex ? ' ex' : '') + (d < now ? ' past' : '')} aria-label={dayLabel(d) + (ex ? ', examen' : '')} onClick={() => setSel(d)}><b>{dayNum(d)}</b>{ex ? <small>{('examTime' in ex && ex.examTime) || 'Examen'}</small> : <span>{Array.from({ length: n }, (_, k) => <i key={k} />)}</span>}</button>;
                })}</div>
              </div>
            ))}
            <span className="small muted">Cada punto es más tiempo: menos de 30 min, hasta 2 h 30 y más.</span>
          </section>
        )}
        <div className="stack">
          <div className="between"><h2>{sel === now ? 'Hoy' : dayLabel(sel)}</h2><button className="link" onClick={() => setMins(!mins)}>{fmtMin(minutesOn(settings, sel))} disponibles</button></div>
          {mins && <div className="card stack"><label className="field">Minutos para estudiar el {dayLabel(sel).toLowerCase()}<input id="mins" className="input" type="number" inputMode="numeric" min={0} max={720} step={5} defaultValue={minutesOn(settings, sel)} key={sel} onBlur={(e) => void saveSettings({ special: { ...settings.special, [sel]: Math.max(0, Number(e.target.value)) } })} /></label><span className="small muted">Solo cambia este día. Los de cada semana están en Ajustes.{sel === now ? ' Para aplicarlo hoy, pulsa «Rehacer hoy».' : ''}</span></div>}
          {examOn(sel) && <div className="card exam-card"><b>{cap(('name' in examOn(sel)! ? 'Examen: ' + (examOn(sel) as { name: string }).name : (examOn(sel) as { title: string }).title))}</b><span className="small">{[(examOn(sel) as { examTime?: string }).examTime, (examOn(sel) as { examPlace?: string }).examPlace].filter(Boolean).join(' · ')}</span></div>}
          <SecretaryButton />
          <Agenda date={sel} />
          <button className="btn" onClick={() => setAdding(true)}><Icon name="plus" size={18} />Añadir a este día</button>
        </div>
      </div>
      {adding && <AddSheet date={sel} onClose={() => setAdding(false)} />}
      <span className="small muted">{plan.short > 0 ? '' : 'El plan de los próximos días se ajusta solo según cómo te vaya.'}</span>
    </div>
  );
}

function DayCol({ d, l, on, today, exam, onClick }: { d: string; l: string; on: boolean; today: boolean; exam: boolean; onClick: () => void }) {
  const rows = useRows(d);
  const H = 300, scale = Math.min(1.6, H / Math.max(1, rows.reduce((a, r) => a + r.minutes, 0)));
  return (
    <button className={'col' + (on ? ' on' : '') + (today ? ' today' : '')} onClick={onClick} aria-label={`${dayLabel(d)}, ${rows.length} tareas`} aria-pressed={on}>
      <span className="col-h"><small>{l}</small><b>{dayNum(d)}</b></span>
      <span className="track">
        {exam && <i className="ex"><em>Examen</em></i>}
        {rows.filter((r) => r.minutes).map((r) => { const h = Math.max(14, r.minutes * scale); return <i key={r.key} className={r.done ? 'done' : COLOR.includes(r.icon) ? 'a' : 'b'} style={{ height: h }}><em className={h > 70 ? 'v' : ''}>{h > 24 ? r.title : ''}</em></i>; })}
      </span>
    </button>
  );
}

/** Título de cada semana en la vista de mes. */
function phase(ds: string[], exam: string | undefined, tasks: { kind: string; date: string }[]): string {
  if (exam && ds.some((d) => d === exam || (diff(d, exam) > 0 && diff(d, exam) <= FINAL_DAYS))) return 'Solo enunciados y examen';
  if (tasks.some((t) => t.kind === 'mock' && ds.includes(t.date))) return 'Repaso y simulacro';
  return exam && ds[0] < exam ? 'Temas nuevos y repasos' : 'Semana del ' + dayNum(ds[0]);
}
