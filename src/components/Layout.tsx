import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { useStore } from '../store/Store';
import { Icon } from './ui';

const TABS = [['/', 'home', 'Hoy'], ['/semana', 'cal', 'Semana'], ['/temas', 'cards', 'Temas'], ['/progreso', 'chart', 'Progreso']] as const;

export function Layout({ children, onAdd }: { children: ReactNode; onAdd: () => void }) {
  const { toast, error } = useStore();
  const tab = ([to, icon, label]: readonly [string, string, string]) => <NavLink key={to} to={to} end={to === '/'} className="tab"><Icon name={icon} size={22} /><span>{label}</span></NavLink>;
  return (
    <div className="app">
      <nav className="nav" aria-label="Secciones">
        <div className="brand"><img src={import.meta.env.BASE_URL + 'icons/icon-192.png'} alt="" width={34} height={34} />Estudio</div>
        {tab(TABS[0])}{tab(TABS[1])}
        <button className="add" onClick={onAdd} aria-label="Añadir"><Icon name="plus" size={24} /><span>Añadir</span></button>
        {tab(TABS[2])}{tab(TABS[3])}
        <NavLink to="/ajustes" className="tab only-wide"><Icon name="gear" size={22} /><span>Ajustes</span></NavLink>
      </nav>
      <main id="main">{error && <div className="note bad">{error}</div>}{children}</main>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
