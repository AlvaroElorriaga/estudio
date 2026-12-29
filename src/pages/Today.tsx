import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '../store/Store';
import { Agenda, useRows } from '../components/Agenda';
import { Bar, Icon } from '../components/ui';
import { SecretaryButton } from '../components/Secretary';
import { Resume } from '../components/Resume';
import { PostIts } from '../components/PostIts';
import { ImportButton } from '../components/ImportButton';
import { addDays, cap, DAY1, dayLabel, dayNum, diff, fmtMin, monday, monthName } from '../lib/dates';
import { minutesOn, quickPick } from '../lib/plan';
import { start } from '../lib/session';
import { fresh } from '../lib/claude';
import { useOutbox } from '../lib/outbox';

export function Today() {
  const { now, subjects, cards, reviews, days, settings, plan, tasks, attempts, card, replanToday, showToast } = useStore();
  const nav = useNavigate();
  const [sel, setSel] = useState(now);
  const rows = useRows(sel);
  const box = useOutbox().filter((p) => card[p.card]), unsent = box.filter((p) => !p.sent).length;
  const back = new Set(attempts.filter((a) => a.by === 'claude' && fresh(a)).map((a) => a.card)).size;
  const claude = [unsent && `${unsent} por enviar`, box.length - unsent && `${box.length - unsent} esperando corrección`, back && `${back} por poner nota`].filter(Boolean).join(' · ');
  const next = subjects.filter((s) => s.exam && s.exam >= now).sort((a, b) => a.exam!.localeCompare(b.exam!))[0];
  const left = next ? diff(now, next.exam!) : 0;
  const quick = quickPick(cards, reviews, now);
  const spent = (days[sel]?.seconds ?? 0) / 60;
  const goal = minutesOn(settings, sel);
  const drafts = cards.filter((c) => c.draft).length;
  const old = !settings.lastBackup || diff(settings.lastBackup, now) >= 30;
  const studied = Object.values(days).filter((d) => d.seconds > 60).length;

  if (!cards.length) return (
    <div className="page">
      <header className="head"><div><h1>Estudio</h1></div><Link to="/ajustes" className="icon-btn" aria-label="Ajustes"><Icon name="gear" /></Link></header>
      <section className="card stack">
        <h2>Empieza cargando tus fichas</h2>
        <p className="muted">Importa el archivo de fichas o crea una asignatura y sube tus apuntes.</p>
        <ImportButton primary />
        <button className="btn" onClick={() => nav('/temas?nueva=1')}><Icon name="plus" size={18} />Crear una asignatura</button>
      </section>
    </div>
  );
  return (
    <div className="page">
      <header className="head">
        <div>
          <span className="sub">{next ? (left === 0 ? `Hoy es el examen, ${next.examTime ?? ''}` : `${left === 1 ? 'Queda 1 día' : `Quedan ${left} días`} para el examen`) : 'Sin exámenes a la vista'}</span>
          <h1>{cap(monthName(sel))}</h1>
        </div>
        <Link to="/ajustes" className="icon-btn narrow" aria-label="Ajustes"><Icon name="gear" /></Link>
      </header>
      <div className="strip">
        {DAY1.map((l, i) => {
          const d = addDays(monday(now), i), m = d < now ? (days[d]?.seconds ?? 0) / 60 : minutesOn(settings, d);
          const ex = tasks.some((t) => t.date === d && t.kind === 'exam') || subjects.some((s) => s.exam === d);
          return <button key={d} className={(d === sel ? 'on' : '') + (ex ? ' ex' : '')} aria-label={dayLabel(d)} aria-pressed={d === sel} onClick={() => setSel(d)}><span>{l}</span><b>{dayNum(d)}</b><i style={{ opacity: m === 0 ? 0.15 : m < 30 ? 0.45 : 1 }} /></button>;
        })}
      </div>
      <div className="between"><h2>{sel === now ? 'Hoy' : dayLabel(sel)}</h2><span className="small strong muted">{sel <= now ? `${Math.floor(spent)} de ${fmtMin(goal)}` : fmtMin(rows.reduce((a, r) => a + r.minutes, 0))}</span></div>
      {sel === now && goal > 0 && <Bar v={spent / goal} />}
      {sel === now && <Resume />}
      <PostIts key={sel} date={sel} />
      <SecretaryButton />
      <Agenda date={sel} />
      {sel === now && <>
        {claude && <Link to="/claude" className="card sheet-open"><Icon name="send" /><span className="grow"><b>Para Claude</b><span className="small muted">{claude}</span></span><Icon name="right" /></Link>}
        {quick.length > 0 && <button className="five" onClick={() => start(nav, '5 minutos', quick)}><Icon name="bolt" size={24} /><span className="grow"><b>¿Tienes 5 minutos?</b><span>{quick.length} fichas cortas, sin papel ni conexión</span></span><Icon name="right" /></button>}
        <Link to="/ideas" className="card sheet-open"><Icon name="head" /><span className="grow"><b>Repaso de ideas</b><span className="small muted">Lee el problema y piensa cómo se hace</span></span><Icon name="right" /></Link>
        <div className="two">
          <button className="btn" onClick={() => nav('/temas')}><Icon name="cards" size={18} />Elegir tema</button>
          <button className="btn" onClick={() => { replanToday(); showToast('Plan de hoy rehecho'); }}><Icon name="redo" size={18} />Rehacer hoy</button>
        </div>
        {plan.short > 0 && next && <Link to="/progreso" className="note">Con el tiempo que tienes puesto, {plan.short} fichas no llegarán a {settings.minReviews} repasos. Harían falta unos {fmtMin(plan.needPerDay)} al día y tienes {fmtMin(plan.havePerDay)} de media. <b>Ver qué hacer</b></Link>}
        {drafts > 0 && <Link to="/temas?borradores=1" className="note">Tienes {drafts} fichas en borrador por revisar.</Link>}
        {old && studied >= 3 && <Link to="/ajustes" className="note">{settings.lastBackup ? 'Hace más de un mes de tu última copia de seguridad.' : 'Aún no has hecho una copia de seguridad.'}</Link>}
      </>}
    </div>
  );
}
