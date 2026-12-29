import { useEffect, useState } from 'react';
import { useStore } from '../store/Store';
import { chatLink, makePdf, MESSAGE, parseReply, question, tidy, unwrap, type Pending } from '../lib/claude';
import { uid } from '../lib/dates';
import { pendings, remove, save, useOutbox } from '../lib/outbox';
import type { Attempt, Card } from '../types';
import { NoteForm, PasteIdea } from './PostIts';
import { Icon, Md, Sheet } from './ui';

/** Lee el bloque de Claude y deja cada corrección en su ficha, a falta de la nota final. */
function useReceive() {
  const { saveAttempt, attempts } = useStore();
  return async (src: string): Promise<{ ok: boolean; text: string }> => {
    const { replies, cut, bad } = parseReply(src);
    const waiting = new Map(pendings().map((p) => [p.code, p]));
    const mine = replies.filter((r) => waiting.has(r.code));
    for (const r of mine) {
      const p = waiting.get(r.code)!;
      const a: Attempt = {
        id: uid(), card: p.card, at: new Date().toISOString(), mode: p.mode, open: true, by: 'claude', score: r.score, proposed: r.score,
        good: r.good, missing: r.missing, english: r.english, comment: r.comment, ...(r.solution ? { solution: r.solution } : {}), ...(p.text ? { text: p.text } : {}), ...(p.sheet ? { sheet: p.sheet } : {}),
      };
      // Una corrección anterior sin cerrar de la misma ficha pasa al historial.
      attempts.filter((x) => x.card === p.card && x.open).forEach((x) => void saveAttempt({ ...x, open: undefined }));
      void saveAttempt(a);
    }
    if (mine.length) await remove(mine.map((r) => r.code));
    const lost = [...bad, ...replies.filter((r) => !waiting.has(r.code)).map((r) => r.code)];
    const text = [
      mine.length && (mine.length === 1 ? 'Corrección guardada.' : `${mine.length} correcciones guardadas.`),
      cut && 'El texto está cortado y falta la última. Copia el bloque entero, hasta «@@@ FIN», o pídele a Claude que siga.',
      lost.length > 0 && `No he podido usar ${lost.join(', ')}: o ya la habías pegado, o se envió desde otro dispositivo, o le falta la nota.`,
      !mine.length && !cut && !lost.length && (/^[ \t]*@@@[ \t]*IDEA\b/im.test(src) ? 'Eso es la idea general, que se pega después en la ficha. Aquí va el otro recuadro, el de la corrección.'
        : 'Ahí no hay ninguna corrección. En Claude, usa el botón de copiar del recuadro de la corrección.'),
    ].filter(Boolean).join(' ');
    return { ok: mine.length > 0 && !cut && !lost.length, text };
  };
}

export function PasteReply({ onDone, primary }: { onDone?: () => void; primary?: boolean }) {
  const receive = useReceive();
  const { showToast } = useStore();
  const [box, setBox] = useState(false);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const use = async (src: string) => {
    try {
      const r = await receive(src);
      if (r.ok) { showToast(r.text); setErr(''); setBox(false); setText(''); onDone?.(); } else setErr(r.text);
    } catch (e) { setErr((e as Error).message); }
  };
  const paste = async () => {
    let src: string;
    // Si el navegador no deja leer lo copiado, se pega a mano.
    try { src = await navigator.clipboard.readText(); } catch { setBox(true); return; }
    await use(src);
  };
  return <>
    <button className={'btn' + (primary ? ' primary' : '')} onClick={() => void paste()}><Icon name="download" size={18} />Pegar corrección</button>
    {!box && <button className="link" onClick={() => setBox(true)}>Pegarla a mano</button>}
    {box && <><label className="field">Pega aquí el bloque de Claude<textarea id="cl-t" className="input" rows={5} value={text} onChange={(e) => setText(e.target.value)} /></label><button className="btn" disabled={!text.trim()} onClick={() => void use(text)}>Guardar corrección</button></>}
    {err && <div className="note bad" role="alert">{err}</div>}
  </>;
}

/** Botón para pasar al post-it la idea copiada de Claude. Si no se puede leer lo copiado, se pega a mano. */
export function IdeaPaste({ card, onDone }: { card: Card; onDone?: () => void }) {
  const { saveCard } = useStore();
  const [hand, setHand] = useState(false);
  return <>
    <PasteIdea card={card} className="btn" onDone={onDone} onBlocked={() => setHand(true)} />
    {hand && <NoteForm title="Idea general" hint="Mantén pulsado aquí y elige Pegar" first={card.idea ?? ''} onSave={(t) => void saveCard({ ...card, idea: tidy(unwrap(t)) || undefined })} onClose={() => setHand(false)} />}
  </>;
}

/** Abre un chat de Claude con la ficha ya explicada, para preguntarle dudas. */
export function AskSheet({ card, answer, missing, onClose }: { card: Card; answer?: string; missing?: string[]; onClose: () => void }) {
  const { subjects, showToast } = useStore();
  const [doubt, setDoubt] = useState('');
  const msg = question(card, subjects.find((s) => s.id === card.subject)?.name ?? '', { doubt, answer, missing });
  const copy = () => { try { navigator.clipboard.writeText(msg).then(() => showToast('Mensaje copiado'), () => showToast('No se pudo copiar el mensaje')); } catch { showToast('No se pudo copiar el mensaje'); } };
  return (
    <Sheet title="Preguntar a Claude" onClose={onClose}>
      <label className="field">¿Qué no entiendes? (opcional)<textarea id="ask-t" className="input" rows={3} value={doubt} onChange={(e) => setDoubt(e.target.value)} /></label>
      <span className="small muted">Claude recibe {new Intl.ListFormat('es').format(['la pregunta', 'la solución', ...(answer?.trim() ? ['tu respuesta'] : []), ...(missing?.length ? ['tus fallos'] : [])])}.</span>
      <a className="btn primary" href={chatLink(msg)} target="_blank" rel="noopener noreferrer" onClick={copy}><Icon name="chat" size={18} />Abrir chat con Claude</a>
      <span className="small muted">Si el chat se abre vacío, pega el mensaje: ya está copiado.</span>
      <button className="link" onClick={copy}>Copiar solo el mensaje</button>
      <h2>Después, la idea general</h2>
      <span className="small muted">Claude la pone al final, en un recuadro. Dale a copiar en ese recuadro, vuelve aquí y pulsa el botón.</span>
      {card.idea && <div className="postit"><Md>{card.idea}</Md></div>}
      <IdeaPaste card={card} />
    </Sheet>
  );
}

/** Los tres pasos: copiar el mensaje, compartir el PDF y pegar lo que devuelve. */
export function ClaudeSheet({ codes, onClose }: { codes: string[]; onClose: () => void }) {
  const { card, subjects, showToast } = useStore();
  const all = useOutbox();
  const [pdf, setPdf] = useState<File | null>(null);
  const [err, setErr] = useState('');
  const key = codes.join();
  // El PDF se prepara antes de pulsar: el iPhone solo deja compartir justo después de tocar.
  useEffect(() => {
    let off = false;
    const l = pendings().filter((p) => key.split(',').includes(p.code));
    makePdf(l, card, (c) => subjects.find((s) => s.id === c.subject)?.name ?? '').then((f) => { if (!off) setPdf(f); }, () => { if (!off) setErr('No se pudo preparar el PDF. Cierra y prueba otra vez.'); });
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const copy = async () => { try { await navigator.clipboard.writeText(MESSAGE); showToast('Mensaje copiado'); } catch { showToast('No se pudo copiar. Escribe: «Corrige este PDF»'); } };
  const share = async () => {
    if (!pdf) return;
    setErr('');
    try {
      if (navigator.canShare?.({ files: [pdf] }) && matchMedia('(pointer:coarse)').matches) await navigator.share({ files: [pdf] });
      else { const u = URL.createObjectURL(pdf), a = document.createElement('a'); a.href = u; a.download = pdf.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); showToast('PDF descargado: adjúntalo en Claude'); }
      const sent = new Date().toISOString();
      await save(all.filter((p) => codes.includes(p.code)).map((p): Pending => ({ ...p, sent })));
    } catch (e) { if ((e as Error).name !== 'AbortError') setErr('No se pudo compartir: ' + (e as Error).message); }
  };
  return (
    <Sheet title={codes.length === 1 ? 'Corregir con Claude' : `Corregir ${codes.length} con Claude`} onClose={onClose}>
      <div className="hint"><b>1</b><div className="grow stack tight"><span>Copia el mensaje para Claude.</span><button className="btn" onClick={() => void copy()}>Copiar mensaje</button></div></div>
      <div className="hint"><b>2</b><div className="grow stack tight"><span>Comparte el PDF, elige Claude, pega el mensaje y envíalo.</span><button className="btn primary" disabled={!pdf} onClick={() => void share()}><Icon name="upload" size={18} />{pdf ? 'Compartir PDF' : 'Preparando el PDF…'}</button></div></div>
      <div className="hint"><b>3</b><div className="grow stack tight"><span>Copia el recuadro de la corrección, al final de su respuesta, y vuelve aquí.</span><PasteReply onDone={onClose} /></div></div>
      <div className="hint"><b>4</b><div className="grow stack tight"><span>{codes.length === 1 ? 'Copia el otro recuadro, el de la idea general, y pégalo en la ficha, debajo de la nota.' : 'Copia el recuadro de la idea general de cada pregunta y pégalo en su ficha, debajo de la nota.'}</span></div></div>
      {err && <div className="note bad" role="alert">{err}</div>}
      <span className="small muted">Puedes cerrar esto: la respuesta queda guardada en este dispositivo, en «Para Claude», dentro de Hoy.</span>
    </Sheet>
  );
}
