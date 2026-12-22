import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useStore } from '../store/Store';
import { gradeText, Pages, short } from '../components/Sheets';
import { Icon, Sheet } from '../components/ui';
import { decode, toJpeg } from '../lib/ink';
import { longDay } from '../lib/dates';
import type { InkSheet } from '../types';

/** Una hoja guardada, con las otras veces que has hecho la misma ficha. */
export function SheetPage() {
  const { id } = useParams();
  const { sheets, card, attempts, loadInk, deleteSheet, showToast } = useStore();
  const nav = useNavigate();
  const [both, setBoth] = useState(false);
  const [del, setDel] = useState(false);
  const s = sheets.find((x) => x.id === id);
  if (!s) return <div className="page"><p>Esta hoja ya no existe.</p><button className="btn" onClick={() => nav('/hojas')}>Ver tus hojas</button></div>;
  const all = sheets.filter((x) => x.card === s.card).reverse(), i = all.indexOf(s), first = all[0];
  const a = attempts.find((x) => x.sheet === s.id);
  const to = (x: InkSheet) => nav('/hoja/' + x.id, { replace: true });
  const share = async () => {
    try {
      const pages = (await loadInk(s)).map(decode).filter((p) => p.length);
      const files = await Promise.all(pages.map(async (p, n) => new File([await (await fetch(toJpeg(p, s.paper, 1600, 0.9))).blob()], `hoja-${s.day}-${n + 1}.jpg`, { type: 'image/jpeg' })));
      if (navigator.canShare?.({ files }) && matchMedia('(pointer:coarse)').matches) await navigator.share({ files });
      else for (const f of files) { const u = URL.createObjectURL(f), l = document.createElement('a'); l.href = u; l.download = f.name; l.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); }
    } catch (e) { if ((e as Error).name !== 'AbortError') showToast((e as Error).message); }
  };
  const head = (x: InkSheet) => <div className="between"><b>{longDay(x.day)}</b><span className="small strong"><i className={'dot' + (x.grade !== undefined ? ' g' + x.grade : ' none')} /> {gradeText(x)}</span></div>;
  return (
    <div className="page wide">
      <header className="head"><button className="icon-btn" aria-label="Volver" onClick={() => nav(-1)}><Icon name="left" /></button><div className="row"><button className="icon-btn" aria-label="Guardar como imagen" onClick={() => void share()}><Icon name="download" /></button><button className="icon-btn" aria-label="Borrar" onClick={() => setDel(true)}><Icon name="trash" /></button></div></header>
      <div><span className="sub">{all.length > 1 ? `Intento ${i + 1} de ${all.length}` : 'Tu primer intento'}</span><h1 className="q">{s.title}</h1></div>
      {all.length > 1 && <div className="chips">
        {all.map((x) => <button key={x.id} className={'chip' + (x === s ? ' on' : '')} onClick={() => to(x)}><i className={'dot' + (x.grade !== undefined ? ' g' + x.grade : ' none')} /> {short(x.day)}</button>)}
        {s !== first && <button className="chip" aria-pressed={both} onClick={() => setBoth(!both)}>{both ? 'Ver solo esta' : 'Comparar con la primera'}</button>}
      </div>}
      <div className={both && s !== first ? 'compare' : 'stack'}>
        {both && s !== first && <section className="stack">{head(first)}<Pages s={first} /></section>}
        <section className="stack">{head(s)}<Pages s={s} /></section>
      </div>
      {a && a.missing.length > 0 && <section className="card stack"><h2>Lo que faltaba, según la IA</h2><ul className="small plain">{a.missing.map((m, k) => <li key={k}>{m.replace(/\$/g, '')}</li>)}</ul></section>}
      {card[s.card] && <Link to={'/ficha/' + s.card} className="btn">Ver la ficha</Link>}
      {del && <Sheet title="¿Borrar esta hoja?" onClose={() => setDel(false)}><p className="muted">La nota y los repasos se quedan. La hoja no se puede recuperar.</p><button className="btn danger" onClick={() => { deleteSheet(s); nav(-1); }}>Borrar</button></Sheet>}
    </div>
  );
}
