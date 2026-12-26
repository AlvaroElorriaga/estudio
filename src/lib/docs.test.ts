import { describe, expect, it } from 'vitest';
import { CHUNK, cleanName, join, size, split } from './docs';

describe('documentos', () => {
  it('parte y vuelve a unir un archivo sin cambiar ni un byte', () => {
    const bytes = Uint8Array.from({ length: 2_000_001 }, (_, i) => (i * 31 + (i >> 8)) % 256);
    let bin = ''; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
    const parts = split(btoa(bin));
    expect(parts.length).toBe(3);
    expect(parts.every((p) => p.length <= CHUNK && p.length < 1_048_000)).toBe(true);
    const back = join(parts);
    expect(back.length).toBe(bytes.length);
    expect(back.every((b, i) => b === bytes[i])).toBe(true);
  });
  it('los trozos se pueden leer sueltos', () => expect(CHUNK % 4).toBe(0));
  it('nombre y tamaño legibles', () => {
    expect(cleanName('Mapa_mental  cap5.pdf')).toBe('Mapa mental cap5');
    expect(cleanName('Teorema 5.16 resumen')).toBe('Teorema 5.16 resumen');
    expect(cleanName('.pdf')).toBe('Documento');
    expect(size(1_250_000)).toBe('1,3 MB');
    expect(size(300)).toBe('1 KB');
  });
});
