/** Un documento visto como páginas que se pueden dibujar, sea PDF o foto. */
export interface PageSource {
  count: number;
  /** Alto entre ancho. */
  ratio(i: number): Promise<number>;
  /** La página dibujada con «px» puntos de ancho. */
  render(i: number, px: number): Promise<HTMLCanvasElement>;
  close(): void;
}
/** Ancho en puntos, con un tope de tamaño: un iPad se queda sin memoria con lienzos enormes. */
export const fit = (w: number, ratio: number, max = 8e6) => Math.round(Math.min(w * Math.min(2, window.devicePixelRatio || 1), Math.sqrt(max / ratio)));

export async function openPages(data: Uint8Array<ArrayBuffer>, mime: string): Promise<PageSource> {
  if (mime === 'application/pdf') return (await import('./pdf')).openPdf(data);
  const url = URL.createObjectURL(new Blob([data], { type: mime })), img = new Image();
  img.src = url;
  await img.decode().catch(() => { URL.revokeObjectURL(url); throw new Error('No se puede abrir esta foto.'); });
  const r = img.naturalHeight / img.naturalWidth;
  return {
    count: 1, ratio: async () => r,
    render: async (_, px) => { const c = document.createElement('canvas'); c.width = px; c.height = Math.round(px * r); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); return c; },
    close: () => URL.revokeObjectURL(url),
  };
}
