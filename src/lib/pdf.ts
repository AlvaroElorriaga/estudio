import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { PageSource } from './pages';

pdfjs.GlobalWorkerOptions.workerSrc = worker;

/** El iPad solo enseña la primera página de un PDF dentro de una app web, así que las páginas se dibujan aquí. */
export async function openPdf(data: Uint8Array): Promise<PageSource> {
  // Se pasa una copia: el lector se queda con los datos que recibe.
  const t = pdfjs.getDocument({ data: data.slice(), isEvalSupported: false });
  const pdf = await t.promise.catch((e: Error) => { throw new Error(e.name === 'PasswordException' ? 'Este PDF tiene contraseña. Ábrelo en otra app.' : 'No se puede enseñar este PDF aquí. Prueba a abrirlo en otra app.'); });
  return {
    count: pdf.numPages,
    ratio: async (i) => { const v = (await pdf.getPage(i + 1)).getViewport({ scale: 1 }); return v.height / v.width; },
    render: async (i, px) => {
      const p = await pdf.getPage(i + 1), v = p.getViewport({ scale: px / p.getViewport({ scale: 1 }).width });
      const c = document.createElement('canvas');
      c.width = Math.round(v.width); c.height = Math.round(v.height);
      await p.render({ canvasContext: c.getContext('2d')!, viewport: v }).promise;
      return c;
    },
    close: () => void t.destroy(),
  };
}
