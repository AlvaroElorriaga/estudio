import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useStore } from '../store/Store';
import { Badge, Icon, Seg, Sheet } from '../components/ui';
import { cleanName, prepare, size } from '../lib/docs';
import { DOC_LABEL, type DocKind, type StudyDoc } from '../types';

export const ICON: Record<DocKind, string> = { sum: 'page', map: 'chart', sch: 'cards' };
const KINDS = Object.entries(DOC_LABEL) as [DocKind, string][];
export const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const DocRow = ({ d }: { d: StudyDoc }) => (
  <Link to={'/documento/' + d.id} className="item">
    <Badge icon={ICON[d.kind]} />
    <div className="grow"><b className="ell">{d.name}</b><div className="small muted">{d.uploading ? 'Sin terminar de subir' : `${DOC_LABEL[d.kind]} · ${size(d.size)}`}</div></div>
    <Icon name="right" size={18} />
  </Link>
);

/** Tus resúmenes, mapas mentales y esquemas, ordenados por tema. */
export function Docs() {
  const { docs, subjects } = useStore();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<DocKind | ''>('');
  const [files, setFiles] = useState<File[]>([]);
  const ref = useRef<HTMLInputElement>(null);
  const list = docs.filter((d) => (!kind || d.kind === kind) && norm(d.name).includes(norm(q.trim())));
  const topics = subjects.flatMap((s) => s.topics.map((t) => ({ key: `${s.id}/${t.id}`, name: subjects.length > 1 ? `${s.name}: ${t.name}` : t.name })));
  const known = new Set(topics.map((t) => t.key));
  const groups = [...topics.map((t) => ({ name: t.name, l: list.filter((d) => d.topic === t.key) })), { name: 'Sin tema', l: list.filter((d) => !d.topic || !known.has(d.topic)) }].filter((g) => g.l.length);
  return (
    <div className="page">
      <header className="head"><div className="row"><button className="icon-btn" aria-label="Volver" onClick={() => nav(-1)}><Icon name="left" /></button><h1>Mis documentos</h1></div></header>
      <input ref={ref} id="d-f" type="file" accept="application/pdf,.pdf,image/*" multiple hidden onChange={(e) => { setFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
      <button className="btn primary" onClick={() => ref.current?.click()}><Icon name="upload" size={18} />Guardar un PDF o una foto</button>
      {docs.length > 0 && <>
        <input id="d-q" className="input" type="search" placeholder="Buscar un documento" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar documentos" />
        <div className="chips"><button className={'chip' + (!kind ? ' on' : '')} onClick={() => setKind('')}>Todo · {docs.length}</button>{KINDS.filter(([k]) => docs.some((d) => d.kind === k)).map(([k, l]) => <button key={k} className={'chip' + (kind === k ? ' on' : '')} onClick={() => setKind(k)}>{l} · {docs.filter((d) => d.kind === k).length}</button>)}</div>
      </>}
      {groups.map((g) => <section key={g.name} className="stack tight"><h2>{g.name}</h2><div className="card list">{g.l.map((d) => <DocRow key={d.id} d={d} />)}</div></section>)}
      {!docs.length && <div className="card empty">Aquí van tus resúmenes, mapas mentales y esquemas.</div>}
      {docs.length > 0 && !list.length && <div className="empty">No hay nada con eso.</div>}
      {files.length > 0 && <DocForm files={files} topic={params.get('t') ?? ''} onClose={() => setFiles([])} />}
    </div>
  );
}

/** Guardar archivos nuevos o cambiar los datos de uno. */
export function DocForm({ files, doc, topic: t0 = '', onClose }: { files?: File[]; doc?: StudyDoc; topic?: string; onClose: () => void }) {
  const { subjects, addDoc, saveDoc, showToast } = useStore();
  const [left, setLeft] = useState(files ?? []);
  const [name, setName] = useState(doc?.name ?? (files?.length === 1 ? cleanName(files[0].name) : ''));
  const [kind, setKind] = useState<DocKind>(doc?.kind ?? 'sum');
  const [topic, setTopic] = useState(doc?.topic ?? t0);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const save = async () => {
    setErr('');
    if (doc) { saveDoc({ ...doc, name: name.trim() || doc.name, kind, topic: topic || undefined }); onClose(); return; }
    const n = left.length;
    let done = 0;
    try {
      for (const f of left) {
        const pre = n > 1 ? `${done + 1} de ${n}: ` : '';
        setBusy(pre + 'preparando…');
        const p = await prepare(f, { name: n === 1 ? name : '', kind, topic });
        await addDoc(p.doc, p.parts, (x) => setBusy(`${pre}subiendo ${Math.round(x * 100)} %`));
        done++;
      }
      showToast(n > 1 ? `${n} documentos guardados` : 'Documento guardado');
      onClose();
    } catch (e) { setErr((e as Error).message); setLeft(left.slice(done)); }
    setBusy('');
  };
  return (
    <Sheet title={doc ? 'Editar documento' : left.length > 1 ? `Guardar ${left.length} documentos` : 'Guardar documento'} onClose={() => { if (!busy) onClose(); }}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (!busy) void save(); }}>
        {doc || left.length === 1 ? <label className="field">Nombre<input id="d-n" className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
          : <div className="small muted">{left.map((f) => cleanName(f.name)).join(' · ')}</div>}
        <Seg<DocKind> label="Tipo" value={kind} onChange={setKind} options={KINDS} />
        <label className="field">Tema<select id="d-t" className="input" value={topic} onChange={(e) => setTopic(e.target.value)}><option value="">Sin tema</option>{subjects.map((s) => <optgroup key={s.id} label={s.name}>{s.topics.map((t) => <option key={t.id} value={`${s.id}/${t.id}`}>{t.name}</option>)}</optgroup>)}</select></label>
        {err && <div className="note bad" role="alert">{err}</div>}
        <button className="btn primary" disabled={!!busy}>{busy ? busy[0].toUpperCase() + busy.slice(1) : err ? 'Probar otra vez' : 'Guardar'}</button>
        {busy && <span className="small muted" role="status">No cierres la app hasta que termine.</span>}
      </form>
    </Sheet>
  );
}
