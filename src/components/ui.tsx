import { useEffect, useMemo, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import katex from 'katex';

const PATHS: Record<string, string> = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z', cal: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4',
  cards: 'M4 8h12v13H4zM8 8V4h12v13h-4', chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2', plus: 'M12 5v14M5 12h14', bolt: 'M13 2 3 14h9l-1 8 10-12h-9z',
  check: 'M20 6 9 17l-5-5', left: 'm15 18-6-6 6-6', right: 'm9 18 6-6-6-6', pen: 'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4',
  cam: 'M3 8h4l2-3h6l2 3h4v12H3zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', head: 'M9 21v-3H6v-4H4l2-4a6.5 6.5 0 1 1 11 5v6',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2', book: 'M4 5a2 2 0 0 1 2-2h14v18H6a2 2 0 0 1-2-2zM4 18a2 2 0 0 1 2-2h14',
  chat: 'M4 4h16v12H10l-5 4v-4H4zM8 9h8M8 12h5', send: 'M12 20V5M5 12l7-7 7 7',
  kbd: 'M2 6h20v12H2zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10', up: 'm6 15 6-6 6 6', down: 'm6 9 6 6 6-6', undo: 'M4 11a8 8 0 1 1 2.3 6.3M4 4v7h7', marker: 'M4 20h7M6 16l-1 4 4-1L20 8l-4-4z', lasso: 'M8 16.5C5 15.5 3 13.3 3 10.5 3 6.5 7 4 12 4s9 2.5 9 6.5-4 6.5-9 6.5c-1 0-2-.1-3-.3M8 16.5a2 2 0 1 0-2 2 2 2 0 0 0 2-2zM7 18.3c.6 1.2.4 2.3-.8 3.2', eraser: 'M8 20h12M4 14 14 4l6 6-10 10H8z', page: 'M6 3h9l4 4v14H6zM9 12h7M9 16h5',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zm10 2-4.3-4.3', play: 'M7 4v16l13-8z', flag: 'M4 22V4h13l-2 4 2 4H4', x: 'M18 6 6 18M6 6l12 12',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1', upload: 'M4 16v4h16v-4M7 8l5-5 5 5M12 3v13',
  folder: 'M3 6h6l2 3h10v11H3z', off: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8',
  download: 'M4 16v4h16v-4M7 11l5 5 5-5M12 16V3', trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14', redo: 'M20 11a8 8 0 1 0-2.3 6.3M20 4v7h-7', out: 'M9 21H4V3h5M16 17l5-5-5-5M21 12H9',
};
export const Icon = ({ name, size = 20 }: { name: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}>
    <path d={PATHS[name] ?? ''} />
  </svg>
);

export const Star = ({ size = 15 }: { size?: number }) => (
  <svg className="star" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" role="img" aria-label="Imprescindible"><title>Imprescindible</title><path d="m12 2 3 6.6 7 .8-5.200 4.900 1.400 7.100L12 17.900l-6.200 3.500 1.400-7.100L2 9.400l7-.8z" /></svg>
);

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/_\((.+?)\)_/g, '<i>$1</i>');
const tex = (s: string, d: boolean) => { try { return katex.renderToString(s, { displayMode: d, throwOnError: false, strict: false }); } catch { return esc(s); } };

/** Texto con **negrita**, listas «- » y fórmulas $…$ o $$…$$. Todo lo demás se escapa. */
export function toHtml(src: string): string {
  const math: string[] = [], len: number[] = [];
  const s = src
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => { math.push(tex(m, true)); len.push(99); return `\u0001${math.length - 1}\u0002`; })
    .replace(/\$([^$\n]+?)\$/g, (_, m) => { math.push(tex(m, false)); len.push(m.length); return `\u0001${math.length - 1}\u0002`; });
  const out: string[] = [];
  let list: string[] = [];
  const flush = () => { if (list.length) { out.push(`<ul>${list.map((l) => `<li>${l}</li>`).join('')}</ul>`); list = []; } };
  for (const line of s.split('\n')) {
    const m = line.match(/^\s*[-•]\s+(.*)/);
    if (m) { list.push(inline(m[1])); continue; }
    flush();
    if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  flush();
  // Una fórmula corta no se separa del signo que la sigue.
  return out.join('').replace(/\u0001(\d+)\u0002([,.;:)?]*)/g, (_, i, p) => (p && len[Number(i)] < 25 ? `<span class="nw">${math[Number(i)]}${p}</span>` : math[Number(i)] + p));
}
export function Md({ children, className = '' }: { children: string; className?: string }) {
  const html = useMemo(() => toHtml(children), [children]);
  return <div className={'md ' + className} dangerouslySetInnerHTML={{ __html: html }} />;
}

export function Sheet({ title, onClose, children, chat }: { title: string; onClose: () => void; children: ReactNode; chat?: boolean }) {
  // Con el teclado del iPhone abierto, el chat ocupa solo lo que queda a la vista.
  const [box, setBox] = useState<{ height: number; top: number } | null>(null);
  useEffect(() => {
    const v = window.visualViewport;
    if (!chat || !v) return;
    const f = () => setBox(innerHeight - v.height > 80 ? { height: v.height, top: v.offsetTop } : null);
    f();
    v.addEventListener('resize', f); v.addEventListener('scroll', f);
    return () => { v.removeEventListener('resize', f); v.removeEventListener('scroll', f); };
  }, [chat]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);
  return createPortal(
    <div className="backdrop" style={box ? { ...box, bottom: 'auto' } : undefined} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'sheet' + (chat ? ' chat' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <div className="between"><h2>{title}</h2><button className="icon-btn" aria-label="Cerrar" onClick={onClose}><Icon name="x" /></button></div>
        {children}
      </div>
    </div>, document.body);
}

const SYMBOLS = ['∀', '∃', '∈', '⊂', '∪', '∩', '∅', '≤', '≥', '≠', '→', '⇒', '⇔', '∞', '∫', '∑', '‖·‖', '⟨·,·⟩', 'ε', 'δ', 'μ', 'λ', 'σ', '∎'];
/** Botones para meter símbolos donde está el cursor. */
export function Symbols({ area, value, onChange }: { area: RefObject<HTMLTextAreaElement | null>; value: string; onChange: (s: string) => void }) {
  const insert = (s: string) => {
    const el = area.current; if (!el) return;
    const a = el.selectionStart, b = el.selectionEnd;
    onChange(value.slice(0, a) + s + value.slice(b));
    const at = s.includes('·') ? a + 1 : a + s.length;
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(at, s.includes('·') ? a + s.length - 1 : at); });
  };
  return <div className="symbols">{SYMBOLS.map((s) => <button type="button" key={s} onClick={() => insert(s)}>{s}</button>)}</div>;
}

export const Badge = ({ icon, done }: { icon: string; done?: boolean }) => <div className={'badge' + (done ? ' done' : '')}><Icon name={done ? 'check' : icon} /></div>;
export const Bar = ({ v }: { v: number }) => <div className="bar"><i style={{ width: `${Math.min(100, Math.max(0, v * 100))}%` }} /></div>;
export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string, string?][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, l, i]) => <button type="button" key={v} aria-pressed={v === value} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>{i && <Icon name={i} size={17} />}{l}</button>)}
    </div>
  );
}
