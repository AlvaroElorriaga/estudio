import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Card } from '../types';
import { correct, PACE, resetTime } from './ai';

const card = { title: 't', front: 'f', back: 'b', keys: [] } as unknown as Card;
const good = { candidates: [{ content: { parts: [{ text: JSON.stringify({ score: 7, good: [], missing: [], english: [], comment: '' }) }] } }] };
const list = { models: ['gemini-3-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'].map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) };
let asked: string[];

/** Simula a Google: `status` decide qué contesta cada modelo en cada intento. */
const google = (status: (model: string, n: number) => number) => vi.stubGlobal('fetch', async (url: string) => {
  const m = url.match(/models\/(.+):generateContent/)?.[1];
  if (!m) return new Response(JSON.stringify(list));
  asked.push(m);
  const s = status(m, asked.length);
  return new Response(JSON.stringify(s === 200 ? good : {}), { status: s });
});
const run = async () => {
  const p = correct('k', 'gemini-3-flash', card, []).then((r) => r.score, (e: Error) => e.message);
  await vi.runAllTimersAsync();
  return p;
};

beforeEach(() => { asked = []; vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('repite si Gemini responde 503 y luego se recupera', async () => {
  google((_, n) => (n < 2 ? 503 : 200));
  expect(await run()).toBe(7);
  expect(asked).toEqual(Array(2).fill('gemini-3-flash'));
});
it('cambia de modelo si el primero sigue saturado', async () => {
  google((m) => (m === 'gemini-3-flash' ? 503 : 200));
  expect(await run()).toBe(7);
  expect(asked.at(-1)).toBe('gemini-2.5-flash');
});
/** Una petición que Google deja colgada: solo termina si la app la corta. */
const hang = (signal: AbortSignal) => new Promise<Response>((_, no) => signal.addEventListener('abort', () => no(new Error('abort'))));
it('si el modelo no contesta, corta y prueba con otro', async () => {
  vi.stubGlobal('fetch', async (url: string, o: RequestInit) => (!url.includes(':generate') ? new Response(JSON.stringify(list)) : url.includes('gemini-3-flash') ? hang(o.signal!) : new Response(JSON.stringify(good))));
  expect(await run()).toBe(7);
});
it('si nada contesta, nunca pasa del límite', async () => {
  vi.stubGlobal('fetch', (_: string, o: RequestInit) => hang(o.signal!));
  const t = Date.now();
  expect(await run()).toMatch(/tardando demasiado/);
  expect(Date.now() - t).toBeLessThanOrEqual(PACE.correct.total);
});
it('corta también si la respuesta se queda a medias', async () => {
  vi.stubGlobal('fetch', async (url: string, o: RequestInit) => (!url.includes(':generate') ? new Response(JSON.stringify(list)) : url.includes('gemini-3-flash') ? { ok: true, status: 200, json: () => hang(o.signal!) } : new Response(JSON.stringify(good))));
  expect(await run()).toBe(7);
});
it('si todos están saturados, lo dice', async () => {
  google(() => 503);
  expect(await run()).toMatch(/saturado/);
  expect(asked).toHaveLength(4); // dos veces el principal y una cada reserva
});
it('si se acaba el límite gratis de un modelo, prueba los demás una vez', async () => {
  google(() => 429);
  expect(await run()).toMatch(/límite gratis.*3-flash: 429, 2.5-flash: 429/);
  expect(asked).toHaveLength(3);
});
const limited = (body: unknown) => vi.stubGlobal('fetch', async (url: string) => (url.includes(':generate') ? new Response(JSON.stringify(body), { status: 429 }) : new Response(JSON.stringify(list))));
it('distingue el límite del día del de cada minuto', async () => {
  limited({ error: { details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }, { retryDelay: '30s' }] } });
  expect(await run()).toMatch(/de hoy. Se renueva a las \d/);
  limited({ error: { details: [{ violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier' }] }, { retryDelay: '30.4s' }] } });
  expect(await run()).toMatch(/Espera 31 segundos/);
});
it('si un modelo está sin límite pero otro solo saturado, dice que pruebes pronto', async () => {
  google((m) => (m === 'gemini-3-flash' ? 429 : 503));
  expect(await run()).toMatch(/saturado/);
});
it('el límite diario se renueva a medianoche de California', () => {
  const want = new Date('2026-12-24T08:00:00Z').toLocaleTimeString('es-ES', { hour: 'numeric', minute: '2-digit' });
  expect(resetTime(new Date('2026-12-23T12:30:00Z'))).toBe(want);
  expect(resetTime(new Date('2026-12-23T08:05:00Z'))).toBe(want);
});
it('no insiste si la clave está mal', async () => {
  google(() => 403);
  expect(await run()).toMatch(/clave/);
  expect(asked).toHaveLength(1);
});
/** Cada modelo contesta a los `after` ms, o nunca. */
const slow = (after: Record<string, number>) => {
  const bodies: Record<string, { generationConfig: { thinkingConfig?: unknown } }> = {};
  vi.stubGlobal('fetch', (url: string, o: RequestInit) => {
    const m = url.match(/models\/(.+):generateContent/)?.[1];
    if (!m) return Promise.resolve(new Response(JSON.stringify(list)));
    asked.push(m); bodies[m] = JSON.parse(String(o.body));
    return Promise.race([hang(o.signal!), ...(m in after ? [new Promise<Response>((ok) => setTimeout(() => ok(new Response(JSON.stringify(good))), after[m]))] : [])]);
  });
  return bodies;
};
it('pide pensar poco, pero solo a los modelos que lo admiten', async () => {
  const b = slow({ 'gemini-2.5-flash': 1000 });
  expect(await run()).toBe(7);
  expect(b['gemini-3-flash'].generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'LOW' });
  expect(b['gemini-2.5-flash'].generationConfig.thinkingConfig).toBeUndefined();
});
it('no tira la respuesta del primero aunque tarde más de un minuto', async () => {
  slow({ 'gemini-3-flash': 80_000 });
  expect(await run()).toBe(7);
  expect(asked).toEqual(['gemini-3-flash', 'gemini-2.5-flash']);
});
it('avisa si ha corregido el modelo sencillo', async () => {
  slow({ 'gemini-2.5-flash-lite': 1000 });
  const p = correct('k', 'gemini-3-flash', card, []);
  await vi.runAllTimersAsync();
  expect((await p).comment).toMatch(/más sencillo/);
});
