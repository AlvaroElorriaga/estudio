import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '../store/Store';
import { Thumb } from '../components/Sheets';
import { Bar, Icon } from '../components/ui';
import { addDays, DAY1, dayNum, fmtMin, monday, weekday } from '../lib/dates';
import { active, streak } from '../lib/plan';
import { summary } from '../lib/mock';
import { byTopic } from '../lib/fails';
import { start } from '../lib/session';
import { KIND_PLURAL, type Kind } from '../types';

export function Progress() {
  const { now, cards, subjects, reviews, days, attempts, plan, settings, saveSettings, card, sheets, tasks } = useStore();
  const mocks = tasks.filter((t) => t.result).sort((a, b) => b.result!.at.localeCompare(a.result!.at));
  const fails = byTopic(attempts, card, subjects).reduce((n, t) => n + t.left, 0);
  const nav = useNavigate();
  const live = cards.filter(active);
  const seen = live.filter((c) => reviews[c.id]).length, ok = live.filter((c) => (reviews[c.id]?.n ?? 0) >= settings.minReviews).length;
  const mon = monday(now);
  const wk = Array.from({ length: 7 }, (_, i) => (days[addDays(mon, i)]?.seconds ?? 0) / 60);
  const max = Math.max(30, ...wk);
  const total = Object.values(days).reduce((a, d) => a + (d.seconds ?? 0), 0) / 60;
  const bad = live.filter((c) => reviews[c.id]).map((c) => { const l = reviews[c.id].log; return { c, f: l.filter((x) => x.g === 0).length * 2 + l.filter((x) => x.g === 1).length }; }).filter((x) => x.f > 0 && reviews[x.c.id].lastGrade < 2).sort((a, b) => b.f - a.f).slice(0, 8);
  const kinds = (Object.keys(KIND_PLURAL) as Kind[]).map((k) => { const cs = live.filter((c) => c.kind === k), r = cs.filter((c) => reviews[c.id]); return { k, n: cs.length, r: r.length, good: r.filter((c) => reviews[c.id].lastGrade === 2).length }; }).filter((x) => x.n);
  return (
    <div className="page">
      <header className="head"><h1>Progreso</h1></header>
      <div className="kpis">
        <div className="card"><span className="small muted">Racha</span><b className="big-n">{streak(days, now)} días</b></div>
        <div className="card"><span className="small muted">Esta semana</span><b className="big-n">{fmtMin(wk.reduce((a, b) => a + b, 0))}</b></div>
        <div className="card"><span className="small muted">Vistas</span><b className="big-n">{seen} de {live.length}</b></div>
        <div className="card"><span className="small muted">Con {settings.minReviews} repasos</span><b className="big-n">{ok}</b></div>
      </div>
      {plan.short > 0 && <section className="card stack">
        <h2>No da tiempo a todo</h2>
        <p className="muted">Para {settings.minReviews} repasos de cada ficha harían falta unos {fmtMin(plan.needPerDay)} al día. Tienes puestos {fmtMin(plan.havePerDay)} de media, y {plan.short} fichas se quedarían cortas. La app ya deja para el final lo menos importante.</p>
        <div className="two"><button className="btn" onClick={() => nav('/ajustes')}>Poner más tiempo</button>{settings.minReviews > 1 && <button className="btn" onClick={() => void saveSettings({ minReviews: settings.minReviews - 1 })}>Bajar a {settings.minReviews - 1} {settings.minReviews === 2 ? 'repaso' : 'repasos'}</button>}</div>
      </section>}
      <section className="card stack"><div className="between"><h2>Minutos por día</h2><span className="small muted">{fmtMin(total)} en total</span></div>
        <div className="bars">{wk.map((m, i) => <div key={i} className={i === weekday(now) ? 'on' : ''}><span>{m >= 1 ? Math.round(m) : ''}</span><i style={{ height: `${(m / max) * 100}%` }} /><small>{DAY1[i]} {dayNum(addDays(mon, i))}</small></div>)}</div>
      </section>
      {mocks.length > 0 && <section className="card stack"><h2>Simulacros</h2><div className="list">{mocks.map((t) => { const s = summary(t.result!, card, attempts); return <Link key={t.id} to={'/simulacro/' + t.id} className="item"><Icon name="clock" /><span className="grow ell">{t.title}</span>{s.left > 0 && <span className="small muted">sin acabar</span>}<b>{s.score === null ? '—' : String(s.score).replace('.', ',')}</b></Link>; })}</div></section>}
      {attempts.some((a) => a.missing.length) && <Link to="/fallos" className="card sheet-open"><Icon name="x" /><span className="grow"><b>Mis fallos</b><span className="small muted">{fails ? `${fails} por superar, por temas` : 'Todos superados'}</span></span><Icon name="right" /></Link>}
      {sheets.length > 0 && <section className="card stack"><div className="between"><h2>Tus hojas</h2><Link to="/hojas" className="link">Ver las {sheets.length}</Link></div><div className="thumbs row1">{sheets.slice(0, 6).map((s) => <Thumb key={s.id} s={s} title />)}</div></section>}
      {bad.length > 0 && <section className="card stack"><div className="between"><h2>Lo que más te cuesta</h2><button className="link" onClick={() => start(nav, 'Lo que más te cuesta', bad.map((x) => x.c.id), '/progreso')}>Repasar</button></div><div className="list">{bad.map(({ c }) => <Link key={c.id} to={'/ficha/' + c.id} className="item"><span className="grow ell">{c.title}</span><i className={'dot g' + reviews[c.id].lastGrade} /></Link>)}</div></section>}
      {subjects.map((s) => <section className="card stack" key={s.id}><h2>{s.name}</h2>{s.topics.map((t) => { const cs = live.filter((c) => c.subject === s.id && c.topic === t.id); if (!cs.length) return null; const v = cs.reduce((a, c) => a + Math.min(settings.minReviews, reviews[c.id]?.n ?? 0), 0) / (cs.length * settings.minReviews); return <div key={t.id} className="stack tight"><div className="between small"><span className="strong">{t.name}</span><span className="muted">{Math.round(v * 100)} %</span></div><Bar v={v} /></div>; })}</section>)}
      <section className="card stack"><h2>Por tipo</h2>{kinds.map((x) => <div key={x.k} className="stack tight"><div className="between small"><span className="strong">{KIND_PLURAL[x.k]}</span><span className="muted">{x.r ? `${x.good} de ${x.r} bien` : `${x.n} sin ver`}</span></div><Bar v={x.r ? x.good / x.r : 0} /></div>)}</section>
      {attempts.length > 0 && <section className="card stack"><h2>Últimas correcciones</h2><div className="list">{attempts.slice(0, 10).map((a) => <Link key={a.id} to={'/ficha/' + a.card} className="item"><Icon name={a.mode === 'photo' ? 'cam' : a.mode === 'sheet' ? 'page' : 'pen'} /><span className="grow ell">{card[a.card]?.title ?? 'Ficha borrada'}</span><b>{String(a.score).replace('.', ',')}</b></Link>)}</div></section>}
    </div>
  );
}
