// Fechas como texto AAAA-MM-DD en hora local (nunca toISOString, que cambia de día por la noche).
const p = (n: number) => String(n).padStart(2, '0');
export const iso = (d: Date) => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
export const today = () => iso(new Date());
export const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (s: string, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
export const diff = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);
/** 0 = lunes … 6 = domingo */
export const weekday = (s: string) => (parse(s).getDay() + 6) % 7;
export const monday = (s: string) => addDays(s, -weekday(s));

export const DAY1 = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
export const DAYN = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
export const MONTH = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const dayNum = (s: string) => Number(s.slice(8));
export const monthName = (s: string) => MONTH[Number(s.slice(5, 7)) - 1];
export const dayLabel = (s: string) => `${cap(DAYN[weekday(s)])} ${dayNum(s)}`;
export const longDay = (s: string) => `${cap(DAYN[weekday(s)])}, ${dayNum(s)} de ${monthName(s)}`;

export const fmtMin = (m: number) => {
  const r = Math.round(m);
  if (r < 60) return `${r} min`;
  return r % 60 ? `${Math.floor(r / 60)} h ${r % 60} min` : `${r / 60} h`;
};
export const addTime = (t: string, min: number) => {
  const [h, m] = t.split(':').map(Number);
  const x = Math.min(23 * 60 + 59, h * 60 + m + Math.round(min));
  return `${p(Math.floor(x / 60))}:${p(x % 60)}`;
};
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
