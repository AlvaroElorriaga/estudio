import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../store/Store';
import { correct, toPart, type Correction, type Part } from '../lib/ai';
import { uid } from '../lib/dates';
import { decode, toJpeg } from '../lib/ink';
import { applyGrade } from '../lib/plan';
import { GRADES, KIND_LABEL, type Attempt, type Card, type Grade } from '../types';
import { Pad, useDraft } from './Pad';
import { Icon, Md, Seg } from './ui';

type Mode = 'head' | 'write' | 'sheet' | 'photo';
const SYMBOLS = ['∀', '∃', '∈', '⊂', '∪', '∩', '∅', '≤', '≥', '≠', '→', '⇒', '⇔', '∞', '∫', '∑', '‖·‖', '⟨·,·⟩', 'ε', 'δ', 'μ', 'λ', 'σ', '∎'];
const toGrade = (s: number): Grade => (s < 5 ? 0 : s < 8 ? 1 : 2);
const num = (n: number) => String(n).replace('.', ',');
const SOURCE: Partial<Record<Card['source'], string>> = {
  claude: 'Escrita por Claude, sin comprobar por el profesor.', ai: 'Añadida por la IA: no está en tus apuntes.',
};

export function CardView({ card, onGrade }: { card: Card; onGrade?: (g: Grade) => void }) {
  const { settings, reviews, subjects, now, attempts, saveAttempt, saveCard, saveSheet, loadInk, showToast } = useStore();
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
  // Si saliste sin poner la nota, la corrección de las últimas 12 horas vuelve a salir.
  const seen = useRef(new Set<string>());
  const pending = onGrade && attempts.find((a) => a.card === card.id && a.open && Date.now() - Date.parse(a.at) < 12 * 3600_000);
  useEffect(() => {
    if (!pending || busy || seen.current.has(pending.id)) return;
    seen.current.add(pending.id);
    setMode(pending.mode); setAttempt(pending); setRes({ ...pending, score: pending.proposed }); setScore(pending.score);
  }, [pending, busy]);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const exam = subjects.find((s) => s.id === card.subject)?.exam;
  const inDays = (g: Grade) => { const d = applyGrade(card.id, reviews[card.id], g, now, exam && exam > now ? exam : undefined, settings.minReviews).interval; return d === 1 ? 'mañana' : `en ${d} días`; };
  const marked = keys.filter(Boolean).length;
  const suggested: Grade | null = res ? toGrade(score) : keys.length && marked ? (marked === keys.length ? 2 : marked >= keys.length / 2 ? 1 : 0) : null;

  const insert = (s: string) => {
    const el = area.current; if (!el) return;
    const a = el.selectionStart, b = el.selectionEnd;
    setText(text.slice(0, a) + s + text.slice(b));
    const at = s.includes('·') ? a + 1 : a + s.length;
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(at, s.includes('·') ? a + s.length - 1 : at); });
  };
  const addPhotos = async (fs: FileList | null) => {
    setErr('');
    for (const f of Array.from(fs ?? []).slice(0, 5 - photos.length)) {
      try { const part = await toPart(f); const url = URL.createObjectURL(f); urls.current.push(url); setPhotos((p) => [...p, { url, part }]); } catch (e) { setErr((e as Error).message); }
    }
  };
  const run = async () => {
    setBusy(true); setErr('');
    const how = mode === 'head' ? 'write' : mode;
    try {
      const parts: Part[] = mode === 'write' ? [{ text }] : mode === 'photo' ? photos.map((p) => p.part)
        : (await loadInk(sheet!)).map(decode).filter((p) => p.length).map((p) => ({ inline_data: { mime_type: 'image/jpeg', data: toJpeg(p, sheet!.paper, 1400, 0.85).split(',')[1] } }));
      const r = await correct(settings.geminiKey!, settings.geminiModel ?? '', card, parts);
      const a: Attempt = { id: uid(), card: card.id, at: new Date().toISOString(), mode: how, open: true, ...(how === 'write' ? { text } : {}), ...(how === 'sheet' && sheet ? { sheet: sheet.id } : {}), score: r.score, proposed: r.score, good: r.good, missing: r.missing, english: r.english, comment: r.comment };
      // Se guarda nada más llegar, aunque ya hayas salido de la ficha.
      seen.current.add(a.id);
      void saveAttempt(a);
      setMode(how); setAttempt(a); setRes(r); setScore(r.score);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const close = (score: number) => { if (attempt) void saveAttempt({ ...attempt, open: undefined, score }); setAttempt(null); };
  const finish = (g: Grade) => {
    close(score);
    if (res || mode === 'write') setText('');
    // La hoja queda en tu historial con la nota de hoy.
    if (sheet) saveSheet({ ...sheet, done: true, grade: g, ...(res && mode === 'sheet' ? { score } : {}) });
    onGrade?.(g);
  };
  const flag = () => { void saveCard({ ...card, flagged: card.flagged ? undefined : 'No me cuadra' }); showToast(card.flagged ? 'Marca quitada' : 'Marcada para revisar'); };
  const ready = mode === 'write' ? text.trim().length > 3 : mode === 'sheet' ? !!sheet : photos.length > 0;

  return (
    <div className="study">
      <div className="stack">
        <section className="card">
          <span className="small strong acc">{[card.ref, KIND_LABEL[card.kind]].filter(Boolean).join(' · ')}</span>
          <h1 className="q">{card.title}</h1>
          <Md>{card.front}</Md>
        </section>

        {card.hints.length > 0 && !open && <section className="card stack">
          <div className="between"><h2>Pistas</h2>{hints < card.hints.length && <button className="link" onClick={() => setHints(hints + 1)}>{hints ? 'Otra pista' : 'Dame una pista'}</button>}</div>
          {hints === 0 && <span className="small muted">Inténtalo primero. Hay {card.hints.length}.</span>}
          {card.hints.slice(0, hints).map((h, i) => <div className="hint" key={i}><b>{i + 1}</b><Md>{h}</Md></div>)}
        </section>}

        {onGrade && <Seg<Mode> label="Cómo respondes" value={mode} onChange={(m) => { if (res) close(res.score); setMode(m); setRes(null); setErr(''); if (m === 'sheet') setPad(true); }} options={[['head', 'Cabeza', 'head'], ['write', 'Teclado', 'kbd'], ['sheet', 'Hoja', 'pen'], ['photo', 'Foto', 'cam']]} />}

        {mode === 'write' && <div className="stack tight">
          <label className="small strong muted" htmlFor="ans">Tu respuesta</label>
          <textarea id="ans" ref={area} className="input" rows={6} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="symbols">{SYMBOLS.map((s) => <button key={s} onClick={() => insert(s)}>{s}</button>)}</div>
        </div>}
        {mode === 'sheet' && (sheet
          ? <button className="card sheet-open" onClick={() => setPad(true)}>{sheet.thumb && <img src={sheet.thumb} alt="" />}<span className="grow"><b>Seguir en la hoja</b><span className="small muted">{sheet.pages.length === 1 ? '1 página' : `${sheet.pages.length} páginas`}, guardada</span></span><Icon name="right" /></button>
          : <button className="btn" onClick={() => setPad(true)}><Icon name="page" size={18} />Abrir una hoja en blanco</button>)}
        {pad && <Pad card={card} sheet={sheet} onClose={() => setPad(false)} />}
        {mode === 'photo' && <div className="stack">
          <input ref={file} id="ph" type="file" accept="image/*" multiple hidden onChange={(e) => { void addPhotos(e.target.files); e.target.value = ''; }} />
          {photos.length > 0 && <div className="photos">{photos.map((p, i) => <div key={p.url}><img src={p.url} alt={`Hoja ${i + 1}`} /><button className="icon-btn" aria-label={`Quitar la hoja ${i + 1}`} onClick={() => setPhotos(photos.filter((x) => x !== p))}><Icon name="x" size={16} /></button></div>)}</div>}
          {photos.length < 5 && <button className="btn" onClick={() => file.current?.click()}><Icon name="cam" size={18} />{photos.length ? 'Añadir otra hoja' : 'Hacer o elegir foto'}</button>}
        </div>}
        {mode !== 'head' && !res && (settings.geminiKey
          ? <button className="btn primary" disabled={!ready || busy} onClick={run}><Icon name="check" size={18} />{busy ? `Corrigiendo… ${secs} s` : 'Corregir'}</button>
          : <Link to="/ajustes" className="note">Para que la IA corrija, pon tu clave de Gemini en Ajustes. Mientras tanto, compara tú con la solución.</Link>)}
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
          <span className="small muted">La IA se puede equivocar. La nota la decides tú.</span>
        </section>}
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
        {onGrade && (open || res) && <div className="grades">{GRADES.map((l, i) => <button key={l} className={suggested === i ? 'on' : ''} onClick={() => finish(i as Grade)}><b>{l}</b><span>{inDays(i as Grade)}</span></button>)}</div>}
      </div>
    </div>
  );
}
