import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useStore } from '../store/Store';
import { DocView } from '../components/DocView';
import { Pad } from '../components/Pad';
import { Icon, Sheet } from '../components/ui';
import { decode, encode, type Stroke } from '../lib/ink';
import { openPages, type PageSource } from '../lib/pages';
import { DocForm } from './Docs';

const ZOOM = [1, 1.5, 2, 3];

/** Un documento guardado, para leerlo y escribir encima dentro de la app. */
export function DocPage() {
  const { id } = useParams();
  const { docs, loadDoc, loadMarks, saveMarks, deleteDoc, showToast } = useStore();
  const nav = useNavigate();
  const d = docs.find((x) => x.id === id);
  const [data, setData] = useState<Uint8Array<ArrayBuffer> | null>(null);
  const [src, setSrc] = useState<PageSource | null>(null);
  const [marks, setMarks] = useState<Record<string, Stroke[]> | null>(null);
  const [err, setErr] = useState('');
  const [errInk, setErrInk] = useState('');
  const [zoom, setZoom] = useState(0);
  const [write, setWrite] = useState<number | null>(null);
  const [edit, setEdit] = useState(false);
  const [del, setDel] = useState(false);
  const pending = d?.uploading;
  useEffect(() => {
    let on = true, s: PageSource | undefined;
    setData(null); setSrc(null); setErr('');
    if (d && !pending) void (async () => {
      const b = await loadDoc(d);
      if (!on) return;
      setData(b);
      s = await openPages(b, d.mime);
      if (on) setSrc(s); else s.close();
    })().catch((e) => on && setErr((e as Error).message));
    return () => { on = false; s?.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d?.id, pending]);
  // Lo escrito se vuelve a leer cuando cambia, también si ha sido en otro dispositivo.
  const key = d ? d.id + JSON.stringify(d.marks ?? {}) : '';
  const had = useRef<{ id?: string; revs: Record<string, number>; l: Record<string, Stroke[]> }>({ revs: {}, l: {} });
  useEffect(() => {
    if (!d) return;
    let on = true;
    if (had.current.id !== d.id) { had.current = { id: d.id, revs: {}, l: {} }; setMarks(null); }
    const { revs, l } = had.current, want = d.marks ?? {};
    loadMarks(d, Object.keys(want).filter((i) => revs[i] !== want[i])).then((got) => {
      if (!on) return;
      const all = Object.fromEntries(Object.keys(want).map((i) => [i, i in got ? decode(got[i]) : l[i]]));
      had.current = { id: d.id, revs: want, l: all };
      setMarks(all); setErrInk('');
    }).catch((e) => on && setErrInk((e as Error).message));
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const list = useMemo(() => Array.from({ length: src?.count ?? 0 }, (_, i) => marks?.[i] ?? NONE), [src, marks]);
  if (!d) return <div className="page"><p>Este documento ya no existe.</p><button className="btn" onClick={() => nav('/documentos', { replace: true })}>Ver mis documentos</button></div>;
  const share = async () => {
    const f = new File([data!], d.name.replace(/[\\/:*?"<>|]/g, '-') + (d.mime === 'application/pdf' ? '.pdf' : '.jpg'), { type: d.mime });
    try {
      if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer:coarse)').matches) await navigator.share({ files: [f] });
      else { const u = URL.createObjectURL(f), l = document.createElement('a'); l.href = u; l.download = f.name; l.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); }
    } catch (e) { if ((e as Error).name !== 'AbortError') showToast('No se pudo compartir'); }
  };
  // Se empieza a escribir en la página que estás mirando.
  const start = () => { const i = [...document.querySelectorAll('.doc-page')].findIndex((p) => p.getBoundingClientRect().bottom > innerHeight * 0.4); setWrite(Math.max(0, i)); };
  return (
    <div className="page wide">
      <header className="head"><button className="icon-btn" aria-label="Volver" onClick={() => nav(-1)}><Icon name="left" /></button><div className="row">
        <button className="icon-btn" aria-label="Más pequeño" disabled={!src || !zoom} onClick={() => setZoom(zoom - 1)}>−</button>
        <button className="icon-btn" aria-label="Más grande" disabled={!src || zoom === ZOOM.length - 1} onClick={() => setZoom(zoom + 1)}>+</button>
        <button className="icon-btn" aria-label="Abrir en otra app o descargar" disabled={!data} onClick={() => void share()}><Icon name="download" /></button>
        <button className="icon-btn" aria-label="Cambiar nombre, tipo o tema" onClick={() => setEdit(true)}><Icon name="gear" /></button>
        <button className="icon-btn" aria-label="Borrar" onClick={() => setDel(true)}><Icon name="trash" /></button>
      </div></header>
      <h1 className="q">{d.name}</h1>
      {pending ? <div className="note">Este documento no se ha terminado de subir. Si no se está subiendo ahora desde otro dispositivo, bórralo y guárdalo otra vez.</div>
        : err ? <div className="note bad" role="alert">{err}</div>
        : !src ? <div className="empty">Abriendo…</div>
        : <>
          {errInk && <div className="note bad" role="alert">{errInk}</div>}
          <button className="btn primary doc-write" disabled={!marks || !!errInk} onClick={start}><Icon name="pen" size={18} />Escribir encima</button>
          <DocView src={src} marks={list} zoom={ZOOM[zoom]} />
        </>}
      {write !== null && src && <Pad doc={{ name: d.name, src, marks: list, at: write, save: (p) => saveMarks(d.id, Object.fromEntries(Object.entries(p).map(([i, s]) => [i, encode(s)]))) }} onClose={() => setWrite(null)} />}
      {edit && <DocForm doc={d} onClose={() => setEdit(false)} />}
      {del && <Sheet title="¿Borrar este documento?" onClose={() => setDel(false)}><p className="muted">Se quita de todos tus dispositivos, con lo que hayas escrito encima, y no se puede recuperar.</p><button className="btn danger" onClick={() => { deleteDoc(d); nav('/documentos', { replace: true }); }}>Borrar</button></Sheet>}
    </div>
  );
}
const NONE: Stroke[] = [];
