import type { NavigateFunction } from 'react-router-dom';

/** La sesión en marcha se guarda en el dispositivo: si se recarga la app, sigues donde estabas. */
export interface Running { title: string; cards: string[]; i: number; back: string; results: Record<string, number>; /** Simulacro que se está corrigiendo. */ mock?: string }
const KEY = 'estudio:sesion';
export const load = (): Running | null => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { return null; } };
export const store = (r: Running | null) => { try { if (r) sessionStorage.setItem(KEY, JSON.stringify(r)); else sessionStorage.removeItem(KEY); } catch { /* sin espacio: se sigue sin guardar */ } };

export function start(nav: NavigateFunction, title: string, cards: string[], back = '/', mock?: string) {
  store({ title, cards, i: 0, back, results: {}, mock });
  nav('/estudiar');
}
