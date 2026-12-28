import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../store/Store';
import { ICON, norm } from '../pages/Docs';
import { DOC_LABEL, PIN, type StudyDoc } from '../types';
import { DocView, useDoc, ZOOM } from './DocView';
import { PinText } from './PostIts';
import { Badge, Icon } from './ui';

/** Consultar tus documentos sin salir de la ficha. Al ocultarlo sigue montado: vuelves a la misma página.
 *  En pantallas anchas se queda al lado; en el móvil ocupa toda la pantalla. */
export function DocPeek({ topic, open, onClose }: { topic: string; open: boolean; onClose: () => void }) {
  const { docs, subjects, notes } = useStore();
  const pin = notes[PIN]?.text;
  const [id, setId] = useState('');
  const [q, setQ] = useState('');
  const d = docs.find((x) => x.id === id);
  useEffect(() => {
    if (!open) return;
    // Antes que la hoja, que también se cierra con Escape.
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); } };
    addEventListener('keydown', k, true);
    return () => removeEventListener('keydown', k, true);
  }, [open, onClose]);
  const list = docs.filter((x) => norm(x.name).includes(norm(q.trim())));
  const names = new Map<string, string>(subjects.flatMap((s) => s.topics.map((t) => [`${s.id}/${t.id}`, t.name] as const)));
  const mine = list.filter((x) => x.topic === topic), rest = list.filter((x) => x.topic !== topic);
  const rows = (l: StudyDoc[], where: boolean) => <div className="card list">{l.map((x) => (
    <button key={x.id} className="item" onClick={() => setId(x.id)}>
      <Badge icon={ICON[x.kind]} />
      <span className="grow"><b className="ell">{x.name}</b><span className="small muted">{[DOC_LABEL[x.kind], where && names.get(x.topic ?? '')].filter(Boolean).join(' · ')}</span></span>
      <Icon name="right" size={18} />
    </button>))}</div>;
  return createPortal(
    <div className={'peek' + (open ? '' : ' away')} role="dialog" aria-label="Mis esquemas">
      {d ? <Reader key={d.id} d={d} onBack={() => setId('')} onClose={onClose} /> : <>
        <div className="peek-bar"><b className="grow">Mis esquemas</b><button className="icon-btn" aria-label="Cerrar y volver a la ficha" onClick={onClose}><Icon name="x" /></button></div>
        <div className="peek-body">
          {pin && <section className="postit pin"><b>Para no olvidar</b><PinText text={pin} /></section>}
          {docs.length > 6 && <input id="pk-q" className="input" type="search" placeholder="Buscar un documento" aria-label="Buscar documentos" value={q} onChange={(e) => setQ(e.target.value)} />}
          {mine.length > 0 && <section className="stack tight"><h2>De este tema</h2>{rows(mine, false)}</section>}
          {rest.length > 0 && <section className="stack tight"><h2>{mine.length ? 'Los demás' : 'Todos'}</h2>{rows(rest, true)}</section>}
          {!docs.length ? <div className="empty">Aún no has guardado ninguno. Se guardan en Temas, en «Mis documentos».</div> : !list.length && <div className="empty">No hay nada con eso.</div>}
        </div>
      </>}
    </div>, document.body);
}

function Reader({ d, onBack, onClose }: { d: StudyDoc; onBack: () => void; onClose: () => void }) {
  const { src, list, err, errInk } = useDoc(d);
  const [zoom, setZoom] = useState(0);
  return <>
    <div className="peek-bar">
      <button className="icon-btn" aria-label="Ver todos los esquemas" onClick={onBack}><Icon name="left" /></button>
      <b className="grow ell">{d.name}</b>
      <button className="icon-btn" aria-label="Más pequeño" disabled={!src || !zoom} onClick={() => setZoom(zoom - 1)}>−</button>
      <button className="icon-btn" aria-label="Más grande" disabled={!src || zoom === ZOOM.length - 1} onClick={() => setZoom(zoom + 1)}>+</button>
      <button className="icon-btn" aria-label="Cerrar y volver a la ficha" onClick={onClose}><Icon name="x" /></button>
    </div>
    <div className="peek-body">
      {d.uploading ? <div className="note">Este documento no se ha terminado de subir.</div>
        : err ? <div className="note bad" role="alert">{err}</div>
        : !src ? <div className="empty">Abriendo…</div>
        : <>{errInk && <div className="note bad" role="alert">{errInk}</div>}<DocView src={src} marks={list} zoom={ZOOM[zoom]} /></>}
    </div>
  </>;
}
