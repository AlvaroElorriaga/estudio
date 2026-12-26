import { useState } from 'react';
import { useStore } from '../store/Store';
import { ImportButton } from '../components/ImportButton';
import { Icon, Seg } from '../components/ui';
import { pickModel } from '../lib/ai';
import { cap, DAYN } from '../lib/dates';
import { download, sharePack } from '../lib/files';

export function SettingsPage() {
  const { settings, saveSettings, exportAll, now, demo, user, logout, subjects, cards, showToast } = useStore();
  const [key, setKey] = useState(settings.geminiKey ?? '');
  const [msg, setMsg] = useState('');
  const test = async () => {
    setMsg('Probando…');
    try { const m = await pickModel(key.trim()); await saveSettings({ geminiKey: key.trim(), geminiModel: m }); setMsg('Funciona. Clave guardada.'); } catch (e) { setMsg((e as Error).message); }
  };
  const backup = async () => {
    try { download(`estudio-copia-${now}.json`, JSON.stringify(await exportAll()), 'application/json'); void saveSettings({ lastBackup: now }); showToast('Copia descargada'); } catch (e) { showToast((e as Error).message); }
  };
  return (
    <div className="page">
      <header className="head"><h1>Ajustes</h1></header>
      <section className="card stack"><h2>Tu tiempo</h2><span className="small muted">Minutos que puedes estudiar cada día. Un día suelto se cambia desde Semana.</span>
        {DAYN.map((d, i) => <label className="between" key={d}>{cap(d)}<input id={'w' + i} className="input mini" type="number" inputMode="numeric" min={0} max={720} step={5} defaultValue={settings.week[i]} key={settings.week[i]} onBlur={(e) => { const v = Math.max(0, Number(e.target.value)); if (v !== settings.week[i]) void saveSettings({ week: settings.week.map((x, j) => (j === i ? v : x)) }); }} /></label>)}
        <label className="between">Empiezo a las<input id="st" className="input mini" type="time" value={settings.startTime} onChange={(e) => e.target.value && void saveSettings({ startTime: e.target.value })} /></label>
        <label className="between">Repasos mínimos antes del examen<input id="mr" className="input mini" type="number" min={1} max={8} value={settings.minReviews} onChange={(e) => void saveSettings({ minReviews: Math.min(8, Math.max(1, Number(e.target.value) || 1)) })} /></label>
      </section>
      <section className="card stack"><h2>Apariencia</h2><Seg label="Tema" value={settings.theme} onChange={(theme) => void saveSettings({ theme })} options={[['dark', 'Oscuro'], ['light', 'Claro'], ['system', 'Sistema']]} /></section>
      <section className="card stack"><h2>IA: corrección y secretaria</h2>
        <span className="small muted">Usa Gemini, de Google: es gratis y no pide tarjeta. Vale la misma clave que en Estantería. Tus respuestas, fotos y apuntes, y lo que le dices a la secretaria con tu calendario, se envían a Google para leerlos.</span>
        <label className="field">Clave de Gemini<input id="gk" className="input" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="AIza…" /></label>
        <button className="btn" disabled={!key.trim()} onClick={test}>Probar y guardar</button>
        {msg && <span className="small" role="status">{msg}</span>}
        <details><summary>Cómo consigo la clave</summary><ol className="small"><li>Entra en aistudio.google.com/apikey con tu cuenta de Google.</li><li>Pulsa «Crear clave de API».</li><li>Copia la clave y pégala aquí.</li></ol></details>
      </section>
      <section className="card stack"><h2>Fichas y copias</h2>
        <ImportButton />
        <button className="btn" onClick={backup}><Icon name="download" size={18} />Descargar copia de seguridad</button>
        <span className="small muted">La copia no incluye los archivos de Mis documentos.</span>
        {settings.lastBackup && <span className="small muted">Última copia: {settings.lastBackup.split('-').reverse().join('/')}</span>}
        {subjects.map((s) => <button key={s.id} className="btn" onClick={() => download(`estudio-${s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`, JSON.stringify(sharePack(s, cards)), 'application/json')}>Compartir fichas de {s.name}</button>)}
        {subjects.length > 0 && <span className="small muted">Para compartir salen solo las fichas, sin tus notas ni tu calendario. Si vienen de apuntes de un profesor, pídele permiso antes.</span>}
      </section>
      {demo ? <div className="note">Modo prueba: los datos se guardan solo en este dispositivo, hasta que conectes Firebase.</div>
        : <section className="card stack"><h2>Sesión</h2><span className="small muted">{user?.email}</span><button className="btn danger" onClick={() => void logout()}><Icon name="out" size={18} />Cerrar sesión</button></section>}
    </div>
  );
}
