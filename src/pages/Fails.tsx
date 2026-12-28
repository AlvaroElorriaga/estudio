import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '../store/Store';
import { Icon, Md } from '../components/ui';
import { byTopic, setFixed, type Fail } from '../lib/fails';

export function Fails() {
  const { attempts, card, subjects, saveAttempt } = useStore();
  const nav = useNavigate();
  const topics = byTopic(attempts, card, subjects), left = topics.reduce((n, t) => n + t.left, 0);
  const done = topics.flatMap((t) => t.cards.flatMap((c) => c.fails.filter((f) => f.fixed)));
  const row = (f: Fail) => <label className="key" key={f.a.id + f.text}><input type="checkbox" checked={f.fixed} onChange={() => void saveAttempt(setFixed(f, !f.fixed))} /><Md>{f.text}</Md></label>;
  return (
    <div className="page">
      <header className="head"><div className="row"><button className="icon-btn" aria-label="Volver" onClick={() => nav(-1)}><Icon name="left" /></button><h1>Mis fallos</h1></div></header>
      <p className="muted">{left ? 'Lo que te han marcado en tus correcciones. Marca los que ya no te pasan.' : done.length ? 'No te queda ninguno pendiente.' : 'Aquí saldrá lo que te marquen Claude o Gemini al corregirte.'}</p>
      {topics.filter((t) => t.left).map((t) => <details className="card" key={t.id} open>
        <summary><b>{t.name}</b> <span className="small muted">· {t.left}</span></summary>
        {t.cards.filter((c) => c.fails.some((f) => !f.fixed)).map(({ card: c, fails }) => <div className="gap" key={c.id}><Link className="small strong acc" to={'/ficha/' + c.id}>{c.title}</Link>{fails.filter((f) => !f.fixed).map(row)}</div>)}
      </details>)}
      {done.length > 0 && <details className="card"><summary><b>Superados</b> <span className="small muted">· {done.length}</span></summary>{done.map(row)}</details>}
    </div>
  );
}
