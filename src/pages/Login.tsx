import { useState } from 'react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../firebase';

export function Login() {
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await signInWithEmailAndPassword(auth!, email.trim(), pass); }
    catch (x) {
      const c = (x as { code?: string }).code ?? '';
      setErr(/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c) ? 'Email o contraseña incorrectos.'
        : /network/.test(c) ? 'No hay conexión. La primera vez necesitas internet para entrar.'
        : /too-many/.test(c) ? 'Demasiados intentos. Espera unos minutos.'
        : 'Firebase no deja entrar (' + c + '). Revisa el firebaseConfig y que el acceso con email esté activado.');
    }
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="page" style={{ maxWidth: 420, justifyContent: 'center', minHeight: '100%' }}>
      <img src={import.meta.env.BASE_URL + 'icons/icon-192.png'} alt="" width={84} height={84} style={{ borderRadius: 20, alignSelf: 'center' }} />
      <h1 style={{ textAlign: 'center' }}>Estudio</h1>
      <p className="muted" style={{ textAlign: 'center', margin: 0 }}>Tus asignaturas, repasos y calendario</p>
      <label className="field">Email<input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
      <label className="field">Contraseña<input className="input" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} required /></label>
      {err && <div className="note bad" role="alert">{err}</div>}
      <button className="btn primary" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
    </form>
  );
}
