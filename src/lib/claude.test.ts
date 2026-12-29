import { describe, expect, it } from 'vitest';
import { chatLink, instructions, newCode, parseReply, pdf, question, readIdea, unwrap, wrap } from './claude';
import type { Card } from '../types';

const one = (code: string, extra = '') => `@@@ ${code}
NOTA: 6,5
FALLOS:
- Falta la función que domina, $|f_n| \\le g$ con $\\nu(g)<\\infty$
  y no dices que es integrable
- El orden de $\\forall\\varepsilon$
BIEN:
- El planteamiento
INGLES:
- we have that exists -> there exists
COMENTARIO:
Casi está.
SOLUCION:
Let $f_n \\to f$.
NOTA: esto es parte de la solución
$$\\int f_n \\, d\\mu \\to \\int f \\, d\\mu$$
${extra}`;

describe('leer la corrección de Claude', () => {
  it('lee una pregunta sin estropear el LaTeX', () => {
    const { replies: [r], cut, bad } = parseReply('Aquí tienes:\n```\n' + one('K7CF') + '@@@ FIN\n```\nSuerte.');
    expect(r.code).toBe('K7CF'); expect(r.score).toBe(6.5);
    expect(r.missing).toEqual(['Falta la función que domina, $|f_n| \\le g$ con $\\nu(g)<\\infty$ y no dices que es integrable', 'El orden de $\\forall\\varepsilon$']);
    expect(r.good).toEqual(['El planteamiento']); expect(r.english).toHaveLength(1); expect(r.comment).toBe('Casi está.');
    expect(r.solution).toBe('Let $f_n \\to f$.\nNOTA: esto es parte de la solución\n$$\\int f_n \\, d\\mu \\to \\int f \\, d\\mu$$');
    expect(cut).toBe(false); expect(bad).toEqual([]);
  });
  it('lee varias seguidas', () => {
    expect(parseReply(one('K7CF') + one('AAAA') + '@@@ FIN').replies.map((r) => r.code)).toEqual(['K7CF', 'AAAA']);
  });
  it('si está cortada, no usa la última', () => {
    const x = parseReply(one('K7CF') + one('AAAA'));
    expect(x.cut).toBe(true); expect(x.replies.map((r) => r.code)).toEqual(['K7CF']);
  });
  it('avisa de las que no traen nota y no se inventa nada con otro texto', () => {
    expect(parseReply('@@@ K7CF\nFALLOS:\n- a\n@@@ FIN').bad).toEqual(['K7CF']);
    expect(parseReply('hola')).toEqual({ replies: [], cut: false, bad: [] });
  });
  it('la idea general que viene detrás no estorba, aunque esté a medias', () => {
    for (const end of ['@@@ FIN\n```', '']) {
      const r = parseReply('```\n' + one('K7CF') + '@@@ FIN\n```\nIdea:\n```\n@@@ IDEA\n- **Pista:** x\n' + end);
      expect(r.replies.map((x) => x.code)).toEqual(['K7CF']); expect(r.bad).toEqual([]); expect(r.cut).toBe(false);
      expect(r.replies[0].solution).not.toContain('Pista');
    }
  });
  it('se pide la corrección y la idea en bloques distintos', () => {
    for (const n of [1, 3]) { const t = instructions(n); expect(t.indexOf('@@@ IDEA')).toBeGreaterThan(t.indexOf('@@@ CÓDIGO')); expect(t).toContain('OTRO bloque'); }
  });
  it('acepta «ninguno», negritas en los títulos y otros estilos de fórmula', () => {
    const [r] = parseReply('@@@ k7cf\r\n**NOTA:** 10/10\r\n**FALLOS:**\r\n- Ninguno\r\nSOLUCIÓN:\r\n## Paso 1\r\nSea \\(x\\) y \\[y\\]\r\n@@@ FIN').replies;
    expect(r).toMatchObject({ code: 'K7CF', score: 10, missing: [], solution: '**Paso 1**\nSea $x$ y $$y$$' });
  });
});
it('los códigos no se repiten', () => { expect(newCode()).toMatch(/^[A-Z0-9]{4}$/); });
it('parte las líneas largas sin perder texto', () => {
  const l = wrap('hola que tal ' + 'x'.repeat(25), 10, (s) => s.length);
  expect(l.every((x) => x.length <= 10)).toBe(true); expect(l.join('').replace(/ /g, '')).toBe('holaquetal' + 'x'.repeat(25));
});
it('el índice del PDF apunta a cada objeto', () => {
  const s = new TextDecoder('latin1').decode(pdf([{ jpeg: new Uint8Array([1, 2]), w: 10, h: 20 }, { jpeg: new Uint8Array([200, 255, 3]), w: 10, h: 10 }]));
  const x = Number(s.match(/startxref\n(\d+)/)![1]);
  expect(s.slice(x, x + 4)).toBe('xref');
  [...s.matchAll(/^(\d{10}) 00000 n /gm)].forEach((m, i) => expect(s.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`)).toBe(true));
});

describe('preguntar dudas a Claude', () => {
  const c = { id: 'a', subject: 's', topic: 't', kind: 'def', title: 'Norma', front: 'Define $\\|x\\|$ & más', back: 'Es 100% así', keys: [], hints: [], minutes: 1, weight: 1, order: 1, source: 'me' } as Card;
  it('lleva la ficha y solo los apartados que tienen algo', () => {
    const m = question(c, 'Medida', { doubt: 'el paso 2', answer: ' ', missing: ['falta x'] });
    expect(m).toContain('de Medida'); expect(m).toContain(c.front); expect(m).toContain(c.back);
    expect(m).toContain('IDEA GENERAL'); expect(m).toContain('post-it');
    expect(m).toContain('LO QUE NO ENTIENDO\nel paso 2'); expect(m).toContain('- falta x'); expect(m).not.toContain('MI RESPUESTA');
  });
  it('el enlace conserva el mensaje y se queda sin él si es larguísimo', () => {
    const m = question(c, '');
    expect(new URL(chatLink(m)).searchParams.get('q')).toBe(m);
    expect(chatLink('á'.repeat(5000))).toBe('https://claude.ai/new');
  });
});

describe('la idea general para el post-it', () => {
  const idea = '- **Pista:** hay $f_n\\to f$\n- **Clave:** DCT\n- **Pasos:** acotar → límite';
  const block = '@@@ IDEA\n' + idea + '\n@@@ FIN';
  it('la saca del bloque, solo o con toda la respuesta', () => {
    expect(readIdea(block)).toBe(idea);
    expect(readIdea(block.replace(/\n/g, '\r\n'))).toBe(idea);
    expect(readIdea('Mucho texto.\n'.repeat(200) + '```\nx = 1\n```\n\n```text\n' + block + '\n```\nSuerte')).toBe(idea);
    expect(readIdea('@@@ IDEA\n' + idea)).toBe(idea);
    expect(readIdea('Hola\n```\n' + idea + '\n```')).toBe(idea);
    expect(readIdea(idea)).toBe(idea);
  });
  it('arregla las fórmulas y no confunde la pregunta ni un texto largo con la idea', () => {
    expect(readIdea('@@@ IDEA\n- \\(x\\)\n@@@ FIN')).toBe('- $x$');
    const c = { id: 'a', subject: 's', topic: 't', kind: 'def', title: 'N', front: 'f', back: 'b', keys: [], hints: [], minutes: 1, weight: 1, order: 1, source: 'me' } as Card;
    expect(question(c, '')).toContain('@@@ IDEA'); expect(question(c, '')).toContain('\\( \\)');
    expect(readIdea(question(c, 'Medida'))).toBeNull();
    expect(readIdea('largo '.repeat(300))).toBeNull(); expect(readIdea('  ')).toBeNull();
  });
  it('la saca de una corrección entera, pero no coge la corrección ni elige entre varias ideas', () => {
    const fix = '```\n' + one('K7CF') + '@@@ FIN\n```\n';
    expect(readIdea(fix + '```\n' + block + '\n```')).toBe(idea);
    expect(readIdea(fix)).toBeNull(); expect(readIdea('@@@ K7CF\nNOTA: 5\n@@@ FIN')).toBeNull();
    expect(readIdea(block + '\n' + block.replace('DCT', 'Fatou'))).toBeNull();
  });
  it('pegada a mano pierde las marcas y conserva lo demás', () => { expect(unwrap('- mía\n' + block)).toBe('- mía\n' + idea + '\n'); });
});
