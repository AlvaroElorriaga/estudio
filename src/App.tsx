import { useEffect, useState } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { useStore } from './store/Store';
import { Layout } from './components/Layout';
import { AddSheet } from './components/AddSheet';
import { Login } from './pages/Login';
import { Today } from './pages/Today';
import { Week } from './pages/Week';
import { Topics } from './pages/Topics';
import { TopicPage } from './pages/TopicPage';
import { FolderPage } from './pages/FolderPage';
import { CardPage } from './pages/CardPage';
import { Study } from './pages/Study';
import { Mock } from './pages/Mock';
import { Ideas } from './pages/Ideas';
import { Fails } from './pages/Fails';
import { Notes } from './pages/Notes';
import { Progress } from './pages/Progress';
import { SheetPage } from './pages/SheetPage';
import { Sheets } from './pages/Sheets';
import { Docs } from './pages/Docs';
import { DocPage } from './pages/DocPage';
import { ClaudePage } from './pages/ClaudePage';
import { SettingsPage } from './pages/SettingsPage';

/** Los avisos van fuera de las pantallas, para que salgan también al estudiar y en los simulacros. */
export function App() {
  const { toast } = useStore();
  return <><Screen />{toast && <div className="toast" role="status">{toast}</div>}</>;
}

function Screen() {
  const { ready, user, demo, error } = useStore();
  const { pathname } = useLocation();
  const [adding, setAdding] = useState(false);
  useEffect(() => { setAdding(false); document.getElementById('main')?.scrollTo(0, 0); }, [pathname]);
  if (!ready) return <div className="center"><img src={import.meta.env.BASE_URL + 'icons/icon-192.png'} alt="" width={72} height={72} style={{ borderRadius: 18 }} /><span className="muted">{error ?? 'Cargando…'}</span></div>;
  if (!demo && !user) return <Login />;
  if (pathname === '/estudiar') return <Study />;
  if (pathname === '/ideas') return <Ideas />;
  if (pathname.startsWith('/simulacro/')) return <Routes><Route path="/simulacro/:id" element={<Mock />} /></Routes>;
  return (
    <Layout onAdd={() => setAdding(true)}>
      <Routes>
        <Route path="/semana" element={<Week />} />
        <Route path="/temas" element={<Topics />} />
        <Route path="/temas/:subject/:topic" element={<TopicPage />} />
        <Route path="/carpeta/:id" element={<FolderPage />} />
        <Route path="/ficha/:id" element={<CardPage />} />
        <Route path="/apuntes" element={<Notes />} />
        <Route path="/progreso" element={<Progress />} />
        <Route path="/fallos" element={<Fails />} />
        <Route path="/hojas" element={<Sheets />} />
        <Route path="/hoja/:id" element={<SheetPage />} />
        <Route path="/documentos" element={<Docs />} />
        <Route path="/documento/:id" element={<DocPage />} />
        <Route path="/claude" element={<ClaudePage />} />
        <Route path="/ajustes" element={<SettingsPage />} />
        <Route path="*" element={<Today />} />
      </Routes>
      {adding && <AddSheet onClose={() => setAdding(false)} />}
    </Layout>
  );
}
