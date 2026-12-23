import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClaudeSheet, PasteReply } from '../components/Claude';
import { Icon } from '../components/ui';
import { fresh, type Pending } from '../lib/claude';
import { remove, useOutbox } from '../lib/outbox';
import { start } from '../lib/session';
import { useStore } from '../store/Store';

const HOW = { write: 'escrita', photo: 'foto', sheet: 'hoja' };

/** Las respuestas que esperan a Claude: por enviar, enviadas y ya corregidas. */
export function ClaudePage() {
  const { card, attempts, showToast } = useStore();
  const nav = useNavigate();
  const all = useOutbox().filter((p) => card[p.card]);
  const [off, setOff] = useState<string[]>([]);
  const [send, setSend] = useState<string[] | null>(null);
  const todo = all.filter((p) => !p.sent), sent = all.filter((p) => p.sent);
  const pick = todo.filter((p) => !off.includes(p.code)).map((p) => p.code);
  const back = [...new Set(attempts.filter((a) => a.by === 'claude' && fresh(a) && card[a.card]).map((a) => a.card))];
  const del = (p: Pending) => { void remove([p.code]).then(() => showToast('Quitada'), (e: Error) => showToast(e.message)); };
  const row = (p: Pending, check: boolean) => (
    <div className="item" key={p.code}>
      {check && <input type="checkbox" aria-label={`Enviar ${card[p.card].title}`} checked={!off.includes(p.code)} onChange={() => setOff(off.includes(p.code) ? off.filter((x) => x !== p.code) : [...off, p.code])} />}
      <span className="grow"><b className="ell">{card[p.card].title}</b><span className="small muted">{p.code} · {HOW[p.mode]}</span></span>
      <button className="icon-btn flat" aria-label={`Quitar ${card[p.card].title}`} onClick={() => del(p)}><Icon name="trash" size={18} /></button>
    </div>
  );
  return (
    <div className="page">
      <header className="head"><div className="row"><button className="icon-btn" aria-label="Volver" onClick={() => nav('/')}><Icon name="left" /></button><h1>Para Claude</h1></div></header>
      {!all.length && !back.length && <div className="card empty">No hay nada esperando. Al responder una ficha con teclado, hoja o foto, elige «Dejar para luego» o «Corregir con Claude».</div>}
      {back.length > 0 && <section className="card stack"><h2>{back.length === 1 ? '1 corregida, sin nota final' : `${back.length} corregidas, sin nota final`}</h2><button className="btn primary" onClick={() => start(nav, 'Corregidas por Claude', back, '/claude')}><Icon name="check" size={18} />Ver y poner nota</button></section>}
      {todo.length > 0 && <section className="card stack">
        <h2>Por enviar</h2>
        <div className="list">{todo.map((p) => row(p, true))}</div>
        {pick.length > 6 && <span className="small muted">Son muchas para una vez. Claude las mira con más detalle si envías unas pocas y luego el resto.</span>}
        <button className="btn primary" disabled={!pick.length} onClick={() => setSend(pick)}><Icon name="send" size={18} />{pick.length === 1 ? 'Enviar 1 pregunta' : `Enviar ${pick.length} en un PDF`}</button>
      </section>}
      {sent.length > 0 && <section className="card stack">
        <h2>Esperando corrección</h2>
        <div className="list">{sent.map((p) => row(p, false))}</div>
        <button className="btn" onClick={() => setSend(sent.map((p) => p.code))}><Icon name="redo" size={18} />Volver a enviar</button>
      </section>}
      {/* Siempre a la vista: si algo del bloque falla, el aviso no se pierde. */}
      <section className="card stack"><h2>¿Ya te ha contestado?</h2><PasteReply primary={sent.length > 0 && !todo.length} /></section>
      {all.length > 0 && <span className="small muted">Las respuestas se guardan solo en este dispositivo hasta que pegas su corrección. Pégala en el mismo desde el que la enviaste.</span>}
      {send && <ClaudeSheet codes={send} onClose={() => setSend(null)} />}
    </div>
  );
}
