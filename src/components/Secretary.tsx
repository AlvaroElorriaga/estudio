import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '../store/Store';
import { talk } from '../lib/ai';
import { dayLabel, uid } from '../lib/dates';
import { quickPick } from '../lib/plan';
import { brief, Doubt, propose, wantsCarry, type Order, type Proposal } from '../lib/secretary';
import { start } from '../lib/session';
import { Icon, Sheet } from './ui';

interface Msg { id: string; me: boolean; text: string; bad?: boolean; prop?: Proposal; state?: 'open' | 'done' | 'no' | 'undone' | 'old'; day?: string }
type Ask = 'pause' | 'minutes' | null;

// La conversación sigue ahí si cierras y abres el chat; al cerrar la app se borra.
let saved: Msg[] = [];

const HELLO = 'Hola, dime qué ha cambiado y te reorganizo el plan. Antes de tocar nada te lo enseño.';

export function SecretaryButton() {
  const [open, setOpen] = useState(false);
  return <>
    <button className="ask" onClick={() => setOpen(true)}><Icon name="chat" size={20} /><span className="grow ell">¿Algún cambio? Díselo a tu secretaria</span><Icon name="right" size={18} /></button>
    {open && <Secretary onClose={() => setOpen(false)} />}
  </>;
}

function Secretary({ onClose }: { onClose: () => void }) {
  const st = useStore();
  const nav = useNavigate();
  const [msgs, setMsgs] = useState<Msg[]>(saved);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Ask>(null);
  const end = useRef<HTMLDivElement>(null);
  const key = st.settings.geminiKey;

  const update = (f: (m: Msg[]) => Msg[]) => { saved = f(saved).slice(-60); setMsgs(saved); };
  const say = (m: Omit<Msg, 'id'>) => update((l) => [...l, { ...m, id: uid() }]);
  const mark = (id: string, state: Msg['state']) => update((l) => l.map((m) => (m.id === id ? { ...m, state } : m)));
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs, busy, ask]);

  /** Calcula el cambio y lo enseña. Todavía no guarda nada. */
  const show = (orders: Order[], reply: string) => {
    if (!orders.length) { say({ me: false, text: reply || 'No te he entendido bien. ¿Me lo dices de otra forma?' }); return; }
    try {
      const prop = propose(st.world(), orders, uid());
      // Una propuesta sin contestar deja de valer cuando llega otra.
      update((l) => l.map((m) => (m.state === 'open' ? { ...m, state: 'old' } : m)));
      if (prop.changes) say({ me: false, text: reply || 'Te propongo esto:', prop, state: 'open', day: st.now });
      else say({ me: false, text: prop.lines.join(' ') || (prop.easy ? reply || 'Unas pocas fichas cortas y ya está.' : reply), ...(prop.easy ? { prop } : {}) });
    } catch (e) {
      if (!(e instanceof Doubt)) throw e;
      say({ me: false, text: e.message });
    }
  };
  const quick = (label: string, orders: Order[]) => { setAsk(null); say({ me: true, text: label }); show(orders, ''); };

  const send = async () => {
    const t = text.trim();
    if (!t || busy) return;
    if (wantsCarry(t)) { setText(''); quick(t, [{ type: 'carry' }]); return; }
    if (!key) { say({ me: true, text: t }); say({ me: false, bad: true, text: 'Para entender lo que escribes necesito tu clave de Gemini, que se pone en Ajustes. Los botones de abajo funcionan sin ella.' }); setText(''); return; }
    setText(''); setAsk(null); setBusy(true);
    say({ me: true, text: t });
    try {
      const { text: calendar, ids } = brief(st.world());
      const hist = saved.filter((m) => !m.bad).slice(-8).map((m) => ({ me: m.me, text: m.prop?.changes ? `${m.text} ${m.prop.lines.join(' ')} [${m.state === 'done' ? 'aplicado' : m.state === 'open' ? 'sin contestar' : 'no aplicado'}]` : m.text }));
      const r = await talk(key, st.settings.geminiModel ?? '', calendar, hist);
      show(r.orders.map((o) => (o.id ? { ...o, id: ids[o.id.match(/T\d+/i)?.[0].toUpperCase() ?? ''] ?? o.id } : o)), r.reply);
    } catch (e) { say({ me: false, bad: true, text: (e as Error).message }); setText(t); } finally { setBusy(false); }
  };
  const apply = (m: Msg) => {
    if (m.day !== st.now) { mark(m.id, 'old'); say({ me: false, text: 'Esa propuesta era de otro día. Dímelo otra vez y la rehago.' }); return; }
    st.applyPatch(m.prop!.patch);
    // Solo se puede deshacer lo último.
    update((l) => l.map((x) => (x.id === m.id ? { ...x, state: 'done' } : x.state === 'done' ? { ...x, state: undefined } : x)));
  };
  const easy = () => {
    const ids = quickPick(st.cards, st.reviews, st.now, 5);
    if (ids.length) { onClose(); start(nav, 'Algo fácil', ids); } else say({ me: false, text: 'No quedan fichas cortas para hoy. Descansa.' });
  };

  return (
    <Sheet title="Secretaria" onClose={onClose} chat>
      <div className="talk" aria-live="polite">
        <div className="msg">{HELLO}</div>
        {msgs.map((m) => (
          <div key={m.id} className={'msg' + (m.me ? ' me' : '') + (m.bad ? ' bad' : '')}>
            <p className="pre">{m.text}</p>
            {m.bad && !key && <Link className="link" to="/ajustes" onClick={onClose}>Ir a Ajustes</Link>}
            {m.prop?.changes && <>
              <ul>{m.prop.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
              {m.prop.warnings.map((w, i) => <p key={i} className="warn"><Icon name="flag" size={16} /><span>{w}</span></p>)}
              {m.state === 'open' && <div className="after"><b className="small">Así queda {m.prop.day === st.now ? 'hoy' : `el ${dayLabel(m.prop.day).toLowerCase()}`}</b>
                {m.prop.preview.length ? m.prop.preview.slice(0, 8).map((p, i) => <div key={i} className="row small"><span className="muted">{p.time || '·'}</span><span className={'ell' + (p.busy ? ' muted' : '')}>{p.title}</span></div>) : <span className="small muted">Nada pendiente.</span>}
                {m.prop.preview.length > 8 && <span className="small muted">y {m.prop.preview.length - 8} más</span>}</div>}
              {m.state === 'open' && <div className="two"><button className="btn" onClick={() => mark(m.id, 'no')}>Cancelar</button><button className="btn primary" onClick={() => apply(m)}>Aplicar</button></div>}
              {m.state === 'done' && <div className="between"><span className="small strong acc">Aplicado</span><button className="link" onClick={() => { st.applyPatch(m.prop!.undo); mark(m.id, 'undone'); }}>Deshacer</button></div>}
              {(m.state === 'no' || m.state === 'undone' || m.state === 'old') && <span className="small strong muted">{m.state === 'no' ? 'Cancelado, no he cambiado nada' : m.state === 'undone' ? 'Deshecho, todo como antes' : 'Ya no vale'}</span>}
            </>}
            {m.prop?.easy && <button className="btn primary" onClick={easy}><Icon name="play" size={18} />Empezar algo fácil</button>}
          </div>
        ))}
        {busy && <div className="msg muted" role="status">Pensando…</div>}
        <div ref={end} />
      </div>
      <div className="stack tight">
        <div className="chips">
          {ask === 'pause' ? <>{[15, 30, 60, 120].map((m) => <button key={m} className="chip" onClick={() => quick(`Vuelvo en ${m < 60 ? m + ' min' : m / 60 + ' h'}`, [{ type: 'pause', minutes: m }])}>{m < 60 ? `${m} min` : `${m / 60} h`}</button>)}<button className="chip" onClick={() => setAsk(null)}>Atrás</button></>
            : ask === 'minutes' ? <>{[15, 30, 45, 60].map((m) => <button key={m} className="chip" onClick={() => quick(`Hoy me quedan ${m} min`, [{ type: 'minutes', minutes: m }])}>{m} min</button>)}<button className="chip" onClick={() => setAsk(null)}>Atrás</button></>
            : <>
              <button className="chip" onClick={() => quick('Pasa lo que me queda de hoy a mañana', [{ type: 'carry' }])}>Lo de hoy, a mañana</button>
              <button className="chip" onClick={() => setAsk('pause')}>Vuelvo en…</button>
              <button className="chip" onClick={() => quick('Hoy no puedo', [{ type: 'skip_day' }])}>Hoy no puedo</button>
              <button className="chip" onClick={() => setAsk('minutes')}>Tengo menos tiempo</button>
              <button className="chip" onClick={() => quick('Algo fácil', [{ type: 'easy' }])}>Algo fácil</button>
            </>}
        </div>
        <form className="row" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <input id="say" className="input" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="Escribe o dicta aquí" aria-label="Mensaje para la secretaria" autoComplete="off" enterKeyHint="send" />
          <button className="icon-btn send" aria-label="Enviar" disabled={busy || !text.trim()}><Icon name="send" /></button>
        </form>
        <span className="small muted">Tu mensaje y los nombres de tus tareas se envían a Google. No escribas cosas muy personales.</span>
      </div>
    </Sheet>
  );
}
