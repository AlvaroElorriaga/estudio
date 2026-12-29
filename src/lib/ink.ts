/**
 * Tinta de las hojas: trazos, guardado compacto y dibujo.
 * La hoja mide siempre 2000 × 2828 (un A4), se vea en el tamaño que se vea.
 */
export const W = 2000, H = 2828;
/** Tope por página, para no pasar del límite de Firestore (1 MB por documento). */
export const MAX_POINTS = 150000;
export const INKS = ['#16181d', '#1f5fd6', '#cf2b32', '#0c7a45'];
export const INK_NAMES = ['Negro', 'Azul', 'Rojo', 'Verde'];
export const PAPERS = ['Blanca', 'Rayas', 'Cuadros'];

/** marker: subrayador. pts: x, y, presión (0 a 63), seguidos. */
export interface Stroke { marker: boolean; color: number; width: number; pts: number[] }

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const CODE = new Map([...ABC].map((c, i) => [c, i]));
const put = (n: number) => { let v = n < 0 ? -n * 2 - 1 : n * 2, s = ''; do { const b = v & 31; v = Math.floor(v / 32); s += ABC[v ? b + 32 : b]; } while (v); return s; };

/** Cada trazo guarda solo lo que cambia entre un punto y el siguiente: ocupa muy poco. */
export function encode(strokes: Stroke[]): string {
  return strokes.map((s) => {
    let out = put(s.marker ? 1 : 0) + put(s.color) + put(s.width), a = 0, b = 0, c = 0;
    for (let i = 0; i < s.pts.length; i += 3) { const [x, y, p] = [s.pts[i], s.pts[i + 1], s.pts[i + 2]]; out += put(x - a) + put(y - b) + put(p - c); a = x; b = y; c = p; }
    return out;
  }).join('.');
}
export function decode(src: string): Stroke[] {
  if (!src) return [];
  return src.split('.').map((s) => {
    const n: number[] = [];
    let v = 0, m = 1;
    for (const ch of s) { const d = CODE.get(ch); if (d === undefined) throw new Error('La hoja está dañada.'); v += (d & 31) * m; if (d & 32) m *= 32; else { n.push(v % 2 ? -(v + 1) / 2 : v / 2); v = 0; m = 1; } }
    const pts: number[] = [];
    let a = 0, b = 0, c = 0;
    for (let i = 3; i + 2 < n.length; i += 3) { a += n[i]; b += n[i + 1]; c += n[i + 2]; pts.push(a, b, c); }
    return { marker: n[0] === 1, color: n[1], width: n[2], pts };
  }).filter((s) => s.pts.length);
}

/** Distancia de un punto a un segmento. */
function dist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
/** Trazos que quedan al pasar la goma por un punto. Borra trazos enteros. */
export function erase(strokes: Stroke[], x: number, y: number, r: number): Stroke[] {
  const left = strokes.filter((s) => {
    const lim = r + s.width / 2, p = s.pts;
    for (let i = 0; i < p.length; i += 3) { const j = Math.min(i + 3, p.length - 3); if (dist(x, y, p[i], p[i + 1], p[j], p[j + 1]) <= lim) return false; }
    return true;
  });
  return left.length === strokes.length ? strokes : left;
}
/** Trazos rodeados por el lazo (x, y seguidos): los que tienen dentro al menos la mitad de sus puntos. */
export function enclosed(strokes: Stroke[], loop: number[]): Stroke[] {
  const n = loop.length;
  if (n < 6) return [];
  const inside = (x: number, y: number) => {
    let r = false;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const ay = loop[i + 1], by = loop[j + 1];
      if (ay > y !== by > y && x < ((loop[j] - loop[i]) * (y - ay)) / (by - ay) + loop[i]) r = !r;
    }
    return r;
  };
  return strokes.filter(({ pts }) => {
    let k = 0;
    for (let i = 0; i < pts.length; i += 3) if (inside(pts[i], pts[i + 1])) k++;
    return k > 0 && k * 6 >= pts.length;
  });
}
/** Rectángulo que ocupan los puntos: izquierda, arriba, derecha, abajo. */
export function bounds(strokes: Stroke[]): [number, number, number, number] {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const { pts } of strokes) for (let i = 0; i < pts.length; i += 3) { a = Math.min(a, pts[i]); b = Math.min(b, pts[i + 1]); c = Math.max(c, pts[i]); d = Math.max(d, pts[i + 1]); }
  return [a, b, c, d];
}
export const shift = (s: Stroke, dx: number, dy: number): Stroke => ({ ...s, pts: s.pts.map((v, i) => (i % 3 === 0 ? v + dx : i % 3 === 1 ? v + dy : v)) });
export const points = (s: Stroke[]) => s.reduce((a, x) => a + x.pts.length / 3, 0);

type Ctx = CanvasRenderingContext2D;
/** Grosor según la presión, en pocos escalones para pintar muchos puntos de una vez. */
const width = (s: Stroke, i: number) => s.width * (0.55 + (0.9 * Math.round(s.pts[i * 3 + 2] / 5) * 5) / 63);
const cache = new WeakMap<Stroke, { n: number; l: [number, Path2D][] }>();
function paths(s: Stroke) {
  const p = s.pts, n = p.length / 3, old = cache.get(s);
  if (old?.n === n) return old.l;
  const l: [number, Path2D][] = [];
  let x0 = p[0], y0 = p[1];
  for (let i = 1; i < n; i++) {
    const end = i === n - 1, x = end ? p[i * 3] : (p[i * 3] + p[i * 3 + 3]) / 2, y = end ? p[i * 3 + 1] : (p[i * 3 + 1] + p[i * 3 + 4]) / 2, w = width(s, i);
    if (l.at(-1)?.[0] !== w) { const q = new Path2D(); q.moveTo(x0, y0); l.push([w, q]); }
    l.at(-1)![1].quadraticCurveTo(p[i * 3], p[i * 3 + 1], x, y);
    x0 = x; y0 = y;
  }
  cache.set(s, { n, l });
  return l;
}
export function drawStroke(g: Ctx, s: Stroke) {
  const p = s.pts, n = p.length / 3;
  if (!n) return;
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  const mid = (i: number) => [(p[i * 3] + p[i * 3 + 3]) / 2, (p[i * 3 + 1] + p[i * 3 + 4]) / 2];
  if (s.marker) {
    g.globalCompositeOperation = 'multiply'; g.strokeStyle = '#ffe680'; g.lineWidth = s.width;
    g.beginPath(); g.moveTo(p[0], p[1]);
    if (n === 1) g.lineTo(p[0] + 0.1, p[1]);
    for (let i = 1; i < n - 1; i++) { const [x, y] = mid(i); g.quadraticCurveTo(p[i * 3], p[i * 3 + 1], x, y); }
    if (n > 1) g.lineTo(p[n * 3 - 3], p[n * 3 - 2]);
    g.stroke();
  } else {
    g.strokeStyle = g.fillStyle = INKS[s.color] ?? INKS[0];
    if (n === 1) { g.beginPath(); g.arc(p[0], p[1], width(s, 0) / 2, 0, 7); g.fill(); }
    for (const [w, path] of paths(s)) { g.lineWidth = w; g.stroke(path); }
  }
  g.restore();
}
/** Pinta la hoja entera en un lienzo de «px» puntos de ancho. Con «bg», encima de esa imagen y con su forma. */
export function drawPage(cv: HTMLCanvasElement, strokes: Stroke[], paper: number, px: number, bg?: HTMLCanvasElement) {
  const w = Math.round(px), h = Math.round(bg ? (px * bg.height) / bg.width : (px * H) / W);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const g = cv.getContext('2d')!;
  g.setTransform(w / W, 0, 0, w / W, 0, 0);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, (h * W) / w);
  if (bg) g.drawImage(bg, 0, 0, W, (h * W) / w);
  if (paper) {
    g.strokeStyle = '#d5deea'; g.lineWidth = 2; g.beginPath();
    const step = paper === 1 ? 96 : 64;
    for (let y = step * (paper === 1 ? 2 : 1); y < H; y += step) { g.moveTo(0, y); g.lineTo(W, y); }
    if (paper === 2) for (let x = step; x < W; x += step) { g.moveTo(x, 0); g.lineTo(x, H); }
    g.stroke();
  }
  for (const s of strokes) drawStroke(g, s);
}
export function toJpeg(strokes: Stroke[], paper: number, px: number, q: number): string {
  const cv = document.createElement('canvas');
  drawPage(cv, strokes, paper, px);
  return cv.toDataURL('image/jpeg', q);
}
