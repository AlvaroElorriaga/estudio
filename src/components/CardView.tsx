import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../store/Store';
import { correct, toPart, type Correction, type Part } from '../lib/ai';
import { fresh, newCode, type Pending } from '../lib/claude';
import { pendings, remove, save, useOutbox } from '../lib/outbox';
import { uid } from '../lib/dates';
import { decode, toJpeg } from '../lib/ink';
import { applyGrade } from '../lib/plan';
import { isKey } from '../lib/key';
import { GRADES, KIND_LABEL, type Attempt, type Card, type Grade } from '../types';
import { AskSheet, ClaudeSheet, IdeaPaste } from './Claude';
import { FolderSheet } from './FolderSheet';
import { Pad, useDraft } from './Pad';
import { IdeaNote } from './PostIts';
import { Icon, Md, Seg, Star, Symbols } from './ui';

type Mode = 'head' | 'write' | 'sheet' | 'photo';
const toGrade = (s: number): Grade => (s < 5 ? 0 : s < 8 ? 1 : 2);
const num = (n: number) => String(n).replace('.', ',');
const SOURCE: Partial<Record<Card['source'], string>> = {
  claude: 'Escrita por Claude, sin comprobar por el profesor.', ai: 'Añadida por la IA: no está en tus apuntes.',
};

export function CardView({ card, onGrade, onLater, onDocs, onOff }: { card: Card; onGrade?: (g: Grade, score?: number) => void; onLater?: () => void; onDocs?: () => void; onOff?: () => void }) {
  const { settings, reviews, subjects, now, attempts, saveAttempt, saveCard, saveSheet, sheets, loadInk, showToast } = useStore();
  const sheet = useDraft(card.id);
  const [pad, setPad] = useState(false);
  const draftKey = 'estudio:texto:' + card.id;
  const [mode, setMode] = useState<Mode>(onGrade && sheet ? 'sheet' : 'head');
  const [open, setOpen] = useState(false);
  const [es, setEs] = useState(false);
  const [hints, setHints] = useState(0);
  const [keys, setKeys] = useState<boolean[]>(() => card.keys.map(() => false));
  const [text, setText] = useState(() => { try { return localStorage.getItem(draftKey) ?? ''; } catch { return ''; } });
  const [photos, setPhotos] = useState<{ url: string; part: Part }[]>([]);
  const [busy, setBusy] = useState(false);
  const [secs, setSecs] = useState(0);
  const [err, setErr] = useState('');
  const [res, setRes] = useState<Correction | null>(null);
  const waiting = useOutbox().find((p) => p.card === card.id);
  const [send, setSend] = useState(false);
  const [ask, setAsk] = useState(false);
  const [ideaIn, setIdeaIn] = useState(''); // corrección de la que ya has pegado la idea
  const [filing, setFiling] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [score, setScore] = useState(0);
  const area = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => { try { if (text) localStorage.setItem(draftKey, text); else localStorage.removeItem(draftKey); } catch { /* sin espacio */ } }, [text, draftKey]);
  useEffect(() => {
    if (!busy) return;
    const from = Date.now(); setSecs(0);
    const t = setInterval(() => setSecs(Math.round((Date.now() - from) / 1000)), 1000);
    return () => clearInterval(t);
  }, [busy]);
  // Si saliste sin poner la nota, la corrección vuelve a salir.
  const seen = useRef(new Set<string>());
  const pending = onGrade && attempts.find((a) => a.card === card.id && fresh(a));
  useEffect(() => {
    if (!pending || busy || seen.current.has(pending.id)) return;
    seen.current.add(pending.id);
    if (pending.text) setText((t) => t || pending.text!);
    setMode(pending.mode); setAttempt(pending); setRes({ ...pending, score: pending.proposed }); setScore(pending.score);
  }, [pending, busy]);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const exam = subjects.find((s) => s.id === card.subject)?.exam;
  const inDays = (g: Grade) => { const d = applyGrade(card.id, reviews[card.id], g, now, exam && exam > now ? exam : undefined, settings.minReviews).interval; return d === 1 ? 'mañana' : `en ${d} días`; };
  const marked = keys.filter(Boolean).length;
  const suggested: Grade | null = res ? toGrade(score) : keys.length && marked ? (marked === keys.length ? 2 : marked >= keys.length / 2 ? 1 : 0) : null;

  const addPhotos = async (fs: FileList | null) => {
    setErr('');
    for (const f of Array.from(fs ?? []).slice(0, 5 - photos.length)) {
      try { const part = await toPart(f); const url = URL.createObjectURL(f); urls.current.push(url); setPhotos((p) => [...p, { url, part }]); } catch (e) { setErr((e as Error).message); }
    }
  };
  const inkImages = async () => (await loadInk(sheet!)).map(decode).filter((p) => p.length).map((p) => toJpeg(p, sheet!.paper, 1400, 0.85));
  const run = async () => {
    setBusy(true); setErr('');
    const how = mode === 'head' ? 'write' : mode;
    try {
      const parts: Part[] = mode === 'write' ? [{ text }] : mode === 'photo' ? photos.map((p) => p.part)
        : (await inkImages()).map((u) => ({ inline_data: { mime_type: 'image/jpeg', data: u.split(',')[1] } }));
      const r = await correct(settings.geminiKey!, settings.geminiModel ?? '', card, parts);
      const a: Attempt = { id: uid(), card: card.id, at: new Date().toISOString(), mode: how, open: true, ...(how === 'write' ? { text } : {}), ...(how === 'sheet' && sheet ? { sheet: sheet.id } : {}), score: r.score, proposed: r.score, good: r.good, missing: r.missing, english: r.english, comment: r.comment };
      // Se guarda nada más llegar, aunque ya hayas salido de la ficha.
      seen.current.add(a.id);
      void saveAttempt(a);
      setMode(how); setAttempt(a); setRes(r); setScore(r.score);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  /** Guarda la respuesta para Claude. Si ya había una de esta ficha, la cambia por esta. */
  const forClaude = async (later: boolean) => {
    if (mode === 'head' || saving) return;
    setSaving(true); setErr('');
    try {
      const images = mode === 'photo' ? photos.map((p) => `data:image/jpeg;base64,${p.part.inline_data!.data}`) : mode === 'sheet' ? await inkImages() : [];
      if (mode === 'sheet' && !images.length) throw new Error('La hoja está en blanco.');
      const old = pendings().filter((p) => p.card === card.id).map((p) => p.code);
      const p: Pending = { code: newCode(pendings().map((x) => x.code)), card: card.id, at: new Date().toISOString(), mode, images, ...(mode === 'write' ? { text } : {}), ...(mode === 'sheet' ? { sheet: sheet!.id } : {}) };
      await save([p]);
      if (old.length) await remove(old);
      if (later) { showToast('Guardada para Claude'); onLater?.(); } else setSend(true);
    } catch (e) { setErr((e as Error).message); }
    setSaving(false);
  };
  const close = (score: number) => { if (attempt) void saveAttempt({ ...attempt, open: undefined, score }); setAttempt(null); };
  const finish = (g: Grade) => {
    close(score);
    // Se borra ya: al pasar de ficha, esta pantalla se cierra antes de poder guardarlo vacío.
    if (res || mode === 'write') { setText(''); try { localStorage.removeItem(draftKey); } catch { /* nada */ } }
    // La hoja queda en tu historial con la nota de hoy.
    const used = (attempt?.sheet && sheets.find((s) => s.id === attempt.sheet)) || sheet;
    if (used) saveSheet({ ...used, done: true, grade: g, ...(res && mode === 'sheet' ? { score } : {}) });
    onGrade?.(g, res ? score : undefined);
  };
  const discard = () => {
    if (attempt) close(score);
    void saveCard({ ...card, off: card.off ? undefined : true });
    if (card.off) showToast('Vuelve a estar en tu estudio'); else if (onOff) onOff(); else showToast('Descartada');
  };
  const folders = settings.folders.filter((f) => card.folders?.includes(f.id));
  const flag = () => { void saveCard({ ...card, flagged: card.flagged ? undefined : 'No me cuadra' }); showToast(card.flagged ? 'Marca quitada' : 'Marcada para revisar'); };
  const ready = mode === 'write' ? text.trim().length > 3 : mode === 'sheet' ? !!sheet : photos.length > 0;

  // También después de Gemini: la corrección de Claude sustituye a la suya y la de Gemini queda en el historial.
  const claude = onLater && mode !== 'head' && attempt?.by !== 'claude' && <>
    <div className="two">
      <button className="btn" disabled={!ready || busy || saving} onClick={() => void forClaude(false)}><Icon name="send" size={18} />{res ? 'Corregir también con Claude' : 'Corregir con Claude'}</button>
      <button className="btn" disabled={!ready || busy || saving} onClick={() => void forClaude(true)}><Icon name="clock" size={18} />Dejar para luego</button>
    </div>
    {res && mode === 'photo' && !photos.length && <span className="small muted">Para enviársela a Claude, vuelve a elegir la foto arriba: al salir de la ficha no se guarda.</span>}
  </>;
  const waitingNote = onLater && waiting && attempt?.by !== 'claude' && <button className="note" onClick={() => setSend(true)}>{waiting.sent ? 'Esperando la corrección de Claude.' : 'Tienes una respuesta guardada para Claude.'} <b>{waiting.sent ? 'Pegarla' : 'Enviarla'}</b></button>;

  return (
    <div className="study">
      <div className="stack">
        <section className="card">
          <span className="small strong acc">{isKey(card.id) && <><Star /> Imprescindible · </>}{[card.ref, KIND_LABEL[card.kind]].filter(Boolean).join(' · ')}</span>
          <h1 className="q">{card.title}</h1>
          <Md>{card.front}</Md>
        </section>

        {!card.draft && <IdeaNote card={card} hide={!!onGrade && !open && !res} />}

        {card.hints.length > 0 && !open && <section className="card stack">
          <div className="between"><h2>Pistas</h2>{hints < card.hints.length && <button className="link" onClick={() => setHints(hints + 1)}>{hints ? 'Otra pista' : 'Dame una pista'}</button>}</div>
          {hints === 0 && <span className="small muted">Inténtalo primero. Hay {card.hints.length}.</span>}
          {card.hints.slice(0, hints).map((h, i) => <div className="hint" key={i}><b>{i + 1}</b><Md>{h}</Md></div>)}
        </section>}

        {onGrade && <Seg<Mode> label="Cómo respondes" value={mode} onChange={(m) => { if (res) close(res.score); setMode(m); setRes(null); setErr(''); if (m === 'sheet') setPad(true); }} options={[['head', 'Cabeza', 'head'], ['write', 'Teclado', 'kbd'], ['sheet', 'Hoja', 'pen'], ['photo', 'Foto', 'cam']]} />}

        {mode === 'write' && <div className="stack tight">
          <label className="small strong muted" htmlFor="ans">Tu respuesta</label>
          <textarea id="ans" ref={area} className="input" rows={6} value={text} onChange={(e) => setText(e.target.value)} />
          <Symbols area={area} value={text} onChange={setText} />
        </div>}
        {mode === 'sheet' && (sheet
          ? <button className="card sheet-open" onClick={() => setPad(true)}>{sheet.thumb && <img src={sheet.thumb} alt="" />}<span className="grow"><b>Seguir en la hoja</b><span className="small muted">{sheet.pages.length === 1 ? '1 página' : `${sheet.pages.length} páginas`}, guardada</span></span><Icon name="right" /></button>
          : <button className="btn" onClick={() => setPad(true)}><Icon name="page" size={18} />Abrir una hoja en blanco</button>)}
        {pad && <Pad card={card} sheet={sheet} onClose={() => setPad(false)} extra={onDocs && <button className="icon-btn" aria-label="Consultar mis esquemas" onClick={onDocs}><Icon name="book" /></button>} />}
        {mode === 'photo' && <div className="stack">
          <input ref={file} id="ph" type="file" accept="image/*" multiple hidden onChange={(e) => { void addPhotos(e.target.files); e.target.value = ''; }} />
          {photos.length > 0 && <div className="photos">{photos.map((p, i) => <div key={p.url}><img src={p.url} alt={`Hoja ${i + 1}`} /><button className="icon-btn" aria-label={`Quitar la hoja ${i + 1}`} onClick={() => setPhotos(photos.filter((x) => x !== p))}><Icon name="x" size={16} /></button></div>)}</div>}
          {photos.length < 5 && <button className="btn" onClick={() => file.current?.click()}><Icon name="cam" size={18} />{photos.length ? 'Añadir otra hoja' : 'Hacer o elegir foto'}</button>}
        </div>}
        {mode !== 'head' && !res && (settings.geminiKey
          ? <button className="btn primary" disabled={!ready || busy} onClick={run}><Icon name="check" size={18} />{busy ? `Corrigiendo… ${secs} s` : 'Corregir'}</button>
          : <Link to="/ajustes" className="note">Para que la IA corrija, pon tu clave de Gemini en Ajustes. Mientras tanto, compara tú con la solución.</Link>)}
        {!res && <>{claude}{waitingNote}</>}
        {send && waiting && <ClaudeSheet codes={[waiting.code]} onClose={() => setSend(false)} />}
        {busy && secs >= 10 && <span className="small muted">Puede tardar hasta 2 minutos y medio. No cierres la app.</span>}
        {err && <div className="note bad" role="alert">{err}</div>}

        {res && <section className="card stack">
          <div className="between"><div><span className="small strong muted">Nota propuesta: {num(res.score)}</span><div className="score">{num(score)}</div></div>
            <div className="row"><button className="icon-btn" aria-label="Bajar medio punto" onClick={() => setScore(Math.max(0, score - 0.5))}>−</button><button className="icon-btn" aria-label="Subir medio punto" onClick={() => setScore(Math.min(10, score + 0.5))}>+</button></div></div>
          <div className="list">
            {res.missing.map((m, i) => <div className="fix bad" key={'m' + i}><Icon name="x" /><Md>{m}</Md></div>)}
            {res.good.map((m, i) => <div className="fix" key={'g' + i}><Icon name="check" /><Md>{m}</Md></div>)}
          </div>
          {res.english.length > 0 && <div><b className="small">Tu inglés</b>{res.english.map((m, i) => <div key={i} className="small">{m}</div>)}</div>}
          {res.comment && <Md className="muted">{res.comment}</Md>}
          {attempt?.solution && <details><summary><b>Solución de Claude</b></summary><Md>{attempt.solution}</Md></details>}
          {attempt?.by === 'claude' && ideaIn !== attempt.id && <div className="stack tight"><b className="small">Idea general</b><span className="small muted">Claude la da en otro recuadro, al final. Cópialo, vuelve aquí y pulsa el botón.</span><IdeaPaste card={card} onDone={() => setIdeaIn(attempt.id)} /></div>}
          <span className="small muted">La IA se puede equivocar. La nota la decides tú.</span>
        </section>}
        {res && <>{claude}{waitingNote}</>}
      </div>

      <div className="stack">
        {!open ? <button className={'btn' + (mode === 'head' || res ? ' primary' : '')} onClick={() => setOpen(true)}>{card.kind === 'exercise' ? 'Ver solución y puntos clave' : card.kind === 'proof' ? 'Ver demostración' : 'Destapar respuesta'}</button> : <>
          <section className="card">
            <div className="between"><h2>{card.kind === 'exercise' ? 'Solución' : card.kind === 'proof' ? 'Demostración' : 'Respuesta'}</h2><button className="link" onClick={flag}>{card.flagged ? 'Quitar marca' : 'No me cuadra'}</button></div>
            <Md>{card.back}</Md>
            {SOURCE[card.source] && <span className="small muted">{SOURCE[card.source]}</span>}
          </section>
          {card.keys.length > 0 && <section className="card">
            <div className="between"><h2>{onGrade ? '¿Qué has puesto?' : 'No se te puede olvidar'}</h2>{onGrade && <span className="small strong acc">{marked} de {keys.length}</span>}</div>
            {card.keys.map((k, i) => onGrade
              ? <label className="key" key={i}><input type="checkbox" checked={keys[i]} onChange={() => setKeys(keys.map((x, j) => (j === i ? !x : x)))} /><Md>{k}</Md></label>
              : <div className="key" key={i}><Icon name="check" size={18} /><Md>{k}</Md></div>)}
          </section>}
          {card.es && (es ? <section className="card"><h2>En español</h2><Md>{card.es}</Md></section> : <button className="btn" onClick={() => setEs(true)}>Ver en español</button>)}
        </>}
        {(open || res) && <button className="btn" onClick={() => setAsk(true)}><Icon name="chat" size={18} />No lo entiendo: preguntar a Claude</button>}
        {ask && <AskSheet card={card} answer={mode === 'write' ? text : undefined} missing={res?.missing} onClose={() => setAsk(false)} />}
        {onGrade && (open || res) && <div className="grades">{GRADES.map((l, i) => <button key={l} className={suggested === i ? 'on' : ''} onClick={() => finish(i as Grade)}><b>{l}</b><span>{inDays(i as Grade)}</span></button>)}</div>}
        {!card.draft && <div className="two">
          <button className="btn" onClick={() => setFiling(true)}><Icon name="folder" size={18} /><span className="ell">{folders.length === 1 ? folders[0].name : folders.length ? `En ${folders.length} carpetas` : 'Carpeta'}</span></button>
          <button className="btn" disabled={busy || saving} onClick={discard}><Icon name={card.off ? 'redo' : 'off'} size={18} />{card.off ? 'Recuperar' : 'Descartar'}</button>
        </div>}
        {filing && <FolderSheet card={card} onClose={() => setFiling(false)} />}
      </div>
    </div>
  );
}
