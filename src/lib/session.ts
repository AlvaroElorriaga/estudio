import type { NavigateFunction } from 'react-router-dom';

/** La sesión en marcha se guarda en el dispositivo: si se recarga la app, sigues donde estabas. */
export interface Running { title: string; cards: string[]; i: number; back: string; results: Record<string, number>; /** Simulacro que se está corrigiendo. */ mock?: string }
const KEY = 'estudio:sesion';
export const load = (): Running | null => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { return null; } };
/** «done»: ya no quedan fichas. Además de la sesión en marcha, apunta por dónde vas para seguir otro día. */
export const store = (r: Running | null, done = false) => {
  try { if (r) sessionStorage.setItem(KEY, JSON.stringify(r)); else sessionStorage.removeItem(KEY); } catch { /* sin espacio: se sigue sin guardar */ }
  if (r) write(keep(paused(), r, done, Date.now()));
};

/** Una sesión a medias. Se guarda en el dispositivo aunque se cierre la app. */
export interface Paused extends Running { at: number }
const LATER = 'estudio:a-medias';
export const paused = (): Paused[] => { try { return JSON.parse(localStorage.getItem(LATER) || '[]'); } catch { return []; } };
const write = (l: Paused[]) => { try { localStorage.setItem(LATER, JSON.stringify(l)); } catch { /* sin espacio: se sigue sin guardar */ } };
const same = (a: Running, b: Running) => a.title === b.title && a.back === b.back;
/** Las de más de 30 días se olvidan. Las fichas sueltas, los simulacros y lo de Claude ya tienen su propia forma de seguir. */
export function keep(l: Paused[], r: Running, done: boolean, now: number): Paused[] {
  if (r.cards.length < 2 || r.mock || r.back === '/claude') return l;
  const rest = l.filter((p) => !same(p, r) && now - p.at < 30 * 86400_000).slice(0, 5);
  if (done) return rest;
  // Recién empezada no hay nada que recordar, y podría pisar la que tenías a medias.
  if (!r.i && !Object.keys(r.results).length) return l;
  return [{ ...r, at: now }, ...rest];
}
export const forget = (r: Running) => write(paused().filter((p) => !same(p, r)));
export function resume(nav: NavigateFunction, { at: _, ...r }: Paused) { store(r); nav('/estudiar'); }

export function start(nav: NavigateFunction, title: string, cards: string[], back = '/', mock?: string) {
  store({ title, cards, i: 0, back, results: {}, mock });
  nav('/estudiar');
}
