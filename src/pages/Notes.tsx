import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '../store/Store';
import { makeCards, toPart } from '../lib/ai';
import { Icon } from '../components/ui';

export function Notes() {
  const { subjects, settings, saveCards } = useStore();
  const nav = useNavigate();
  const [sid, setSid] = useState(subjects[0]?.id ?? '');
  const s = subjects.find((x) => x.id === sid);
  const [tid, setTid] = useState(s?.topics[0]?.id ?? '');
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  if (!s) return <div className="page"><h1>Subir apuntes</h1><p className="muted">Primero crea la asignatura.</p><button className="btn primary" onClick={() => nav('/temas?nueva=1')}>Crear asignatura</button></div>;
  const go = async () => {
    setBusy(true); setErr('');
    try {
      const parts = await Promise.all(files.map(toPart));
      const cs = await makeCards(settings.geminiKey!, settings.geminiModel ?? '', parts, s, tid || s.topics[0].id, note);
      if (!cs.length) throw new Error('No he encontrado nada para hacer fichas en ese archivo.');
      await saveCards(cs);
      nav('/temas?borradores=1');
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  return (
    <div className="page">
      <header className="head"><h1>Subir apuntes</h1></header>
      <p className="muted">La IA lee el archivo y propone fichas. Quedan en borrador hasta que las apruebes, y lo que añada por su cuenta sale marcado.</p>
      <div className="two">
        <label className="field">Asignatura<select id="n-s" className="input" value={sid} onChange={(e) => { setSid(e.target.value); setTid(subjects.find((x) => x.id === e.target.value)!.topics[0].id); }}>{subjects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label className="field">Tema<select id="n-t" className="input" value={tid} onChange={(e) => setTid(e.target.value)}>{s.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      </div>
      <input ref={ref} id="n-f" type="file" accept="application/pdf,image/*" multiple hidden onChange={(e) => { setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, 8)); e.target.value = ''; }} />
      <button className="btn" onClick={() => ref.current?.click()}><Icon name="upload" size={18} />Elegir PDF o fotos</button>
      {files.length > 0 && <section className="card list">{files.map((f, i) => <div className="item" key={i}><span className="grow ell">{f.name}</span><button className="icon-btn flat" aria-label={'Quitar ' + f.name} onClick={() => setFiles(files.filter((_, j) => j !== i))}><Icon name="x" size={18} /></button></div>)}</section>}
      <label className="field">Indicaciones (opcional)<input id="n-n" className="input" placeholder="Solo las definiciones de las páginas 3 a 8" value={note} onChange={(e) => setNote(e.target.value)} /></label>
      {settings.geminiKey ? <button className="btn primary" disabled={!files.length || busy} onClick={go}>{busy ? 'Leyendo tus apuntes…' : 'Proponer fichas'}</button> : <Link to="/ajustes" className="note">Necesitas poner tu clave de Gemini en Ajustes.</Link>}
      {err && <div className="note bad" role="alert">{err}</div>}
      <span className="small muted">Los archivos se envían a Google para leerlos. La app no los guarda. Mejor un capítulo cada vez: si es muy largo, puede quedarse a medias.</span>
    </div>
  );
}
