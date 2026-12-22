import { useRef, useState } from 'react';
import { useStore } from '../store/Store';
import { parsePack } from '../lib/files';
import { Icon } from './ui';

export function ImportButton({ primary }: { primary?: boolean }) {
  const { importPack } = useStore();
  const ref = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const on = async (f?: File) => {
    if (!f) return;
    setBusy(true); setMsg('Importando…');
    try { setMsg(await importPack(parsePack(await f.text()))); } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };
  return <>
    <input ref={ref} id="imp" type="file" accept=".json,application/json" hidden onChange={(e) => { void on(e.target.files?.[0]); e.target.value = ''; }} />
    <button className={'btn' + (primary ? ' primary' : '')} disabled={busy} onClick={() => ref.current?.click()}><Icon name="upload" size={18} />Importar fichas o copia</button>
    {msg && <span className="small muted" role="status">{msg}</span>}
  </>;
}
