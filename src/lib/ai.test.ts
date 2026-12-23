import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Card } from '../types';
import { correct } from './ai';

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
  google((_, n) => (n < 3 ? 503 : 200));
  expect(await run()).toBe(7);
  expect(asked).toEqual(Array(3).fill('gemini-3-flash'));
});
it('cambia de modelo si el primero sigue saturado', async () => {
  google((m) => (m === 'gemini-3-flash' ? 503 : 200));
  expect(await run()).toBe(7);
  expect(asked.at(-1)).toBe('gemini-2.5-flash');
});
it('si todos están saturados, lo dice', async () => {
  google(() => 503);
  expect(await run()).toMatch(/saturado/);
  expect(asked).toHaveLength(4);
});
it('no insiste si se ha acabado el límite gratis', async () => {
  google(() => 429);
  expect(await run()).toMatch(/límite gratis/);
  expect(asked).toHaveLength(1);
});
