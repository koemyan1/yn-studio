/* Reads a manga PDF in the browser: page count + the first page as the cover picture. Nothing is uploaded here. */
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export type PdfInfo = { pages: number; cover: Blob };

export async function readPdf(file: File): Promise<PdfInfo> {
  const pdfjs: any = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  try {
    const page = await doc.getPage(1);
    const v1 = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(3, 900 / v1.width) });   // cover about 900 px wide
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
    const g = canvas.getContext('2d'); if (!g) throw new Error('Could not draw the cover');
    g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: g, viewport, canvas }).promise;
    const cover: Blob | null = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.85));
    if (!cover) throw new Error('Could not make the cover picture');
    return { pages: doc.numPages, cover };
  } finally { doc.destroy(); }
}
