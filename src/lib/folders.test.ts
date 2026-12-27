import { describe, expect, it } from 'vitest';
import type { Card, Review, Subject } from '../types';
import { keepMine, sharePack } from './files';
import { active, byNeed, quickPick } from './plan';

const card = (id: string, x: Partial<Card> = {}): Card => ({ id, subject: 's', topic: 't', kind: 'def', title: id, front: '', back: '', keys: [], hints: [], minutes: 2, weight: 2, order: 1, source: 'notes', ...x });
const s: Subject = { id: 's', name: 'S', topics: [{ id: 't', name: 'T' }], order: 0 };
const rev = (id: string, lastGrade: 0 | 1 | 2): Review => ({ id, n: 1, interval: 1, due: '2026-12-28', last: '2026-12-26', lastGrade, log: [] });

describe('carpetas y descartadas', () => {
  it('una descartada no sale en los ratos libres', () => {
    expect(quickPick([card('a'), card('b', { off: true })], {}, '2026-12-27')).toEqual(['a']);
    expect([card('a'), card('b', { off: true }), card('c', { draft: true })].filter(active).map((c) => c.id)).toEqual(['a']);
  });
  it('se practica primero lo fallado y luego lo no visto', () => {
    expect(byNeed([card('bien'), card('nueva'), card('mal')], { bien: rev('bien', 2), mal: rev('mal', 0) })).toEqual(['mal', 'nueva', 'bien']);
  });
  it('volver a importar no cambia tus carpetas ni lo descartado', () => {
    const got = keepMine(card('a', { title: 'nuevo' }), card('a', { folders: ['imp'], off: true, flagged: 'x' }));
    expect(got).toMatchObject({ title: 'nuevo', folders: ['imp'], off: true, flagged: 'x' });
    expect(keepMine(card('a', { off: true }), card('a')).off).toBeUndefined(); // la habías recuperado
    expect(keepMine(card('a', { folders: ['imp'], off: true }))).toMatchObject({ folders: ['imp'], off: true });
  });
  it('volver a importar no borra tu idea', () => {
    expect(keepMine(card('a'), card('a', { idea: 'usar Fubini' })).idea).toBe('usar Fubini');
    expect(keepMine(card('a', { idea: 'copia' }), card('a')).idea).toBe('copia');
  });
  it('al compartir no van tus carpetas ni tu idea', () => {
    expect(sharePack(s, [card('a', { folders: ['imp'], off: true, idea: 'x' })]).cards).toEqual([card('a')]);
  });
});
