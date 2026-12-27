import { useState } from 'react';
import { useStore } from '../store/Store';
import { uid } from '../lib/dates';
import type { Card } from '../types';
import { Icon, Sheet } from './ui';

/** Elegir en qué carpetas va una ficha. Se guarda al tocar. */
export function FolderSheet({ card, onClose }: { card: Card; onClose: () => void }) {
  const { settings, saveCard, saveSettings } = useStore();
  const [name, setName] = useState('');
  const mine = (card.folders ?? []).filter((id) => settings.folders.some((f) => f.id === id));
  const put = (folders: string[]) => void saveCard({ ...card, folders });
  const add = () => {
    const n = name.trim();
    if (!n) return;
    const old = settings.folders.find((f) => f.name.toLowerCase() === n.toLowerCase()), id = old?.id ?? uid();
    if (!old) void saveSettings({ folders: [...settings.folders, { id, name: n }] });
    put([...mine.filter((x) => x !== id), id]);
    setName('');
  };
  return (
    <Sheet title="Guardar en una carpeta" onClose={onClose}>
      <div className="list">{settings.folders.map((f) => <label key={f.id} className="key"><input type="checkbox" checked={mine.includes(f.id)} onChange={(e) => put(e.target.checked ? [...mine, f.id] : mine.filter((x) => x !== f.id))} /><span className="grow">{f.name}</span></label>)}</div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input id="fo-n" className="input" placeholder="Carpeta nueva" aria-label="Nombre de la carpeta nueva" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="icon-btn" aria-label="Crear la carpeta y guardar la ficha en ella" disabled={!name.trim()}><Icon name="plus" /></button>
      </form>
      <button className="btn primary" onClick={onClose}>Listo</button>
    </Sheet>
  );
}
