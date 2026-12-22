import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import { StoreProvider } from './store/Store';
import { App } from './App';
import 'katex/dist/katex.min.css';
import './styles.css';

registerSW({ immediate: true });

/** Si algo falla, enseñamos el error en vez de una pantalla vacía. */
class Boundary extends Component<{ children: ReactNode }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: Error) { return { err: e.message || String(e) }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="page" style={{ justifyContent: 'center', minHeight: '100%' }}>
        <h1>Algo ha fallado</h1>
        <p className="muted">Mándale una captura de esta pantalla a Claude:</p>
        <pre style={{ whiteSpace: 'pre-wrap', color: 'var(--danger)' }}>{this.state.err}</pre>
        <button className="btn primary" onClick={() => location.reload()}>Volver a cargar</button>
      </div>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Boundary>
    <HashRouter>
      <StoreProvider>
        <App />
      </StoreProvider>
    </HashRouter>
    </Boundary>
  </StrictMode>,
);
