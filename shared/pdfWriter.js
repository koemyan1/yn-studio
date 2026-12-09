/* A tiny PDF writer (no library): one JPEG per page, each image fills its page.
   Used by the book cover service so the admin can download a whole order as ONE PDF.
   Pure JavaScript, so the same code runs in the browser and in the tests. */

export const A4_PORTRAIT_PT = { w: 595.28, h: 841.89 };    // A4 in points (1 pt = 1/72 inch)
export const A4_LANDSCAPE_PT = { w: 841.89, h: 595.28 };   // A4 turned sideways: two A5 covers side by side

/**
 * images: [{ data: Uint8Array (a baseline JPEG), w: pixel width, h: pixel height }]
 * Returns the PDF as a list of byte chunks (wrap them in a Blob, or join them).
 */
export function buildPdf(images, page = A4_PORTRAIT_PT) {
  if (!Array.isArray(images) || !images.length) throw new Error('Nothing to save');
  const enc = new TextEncoder();
  const chunks = [];
  const offs = [];
  let len = 0;
  const push = b => { const u = typeof b === 'string' ? enc.encode(b) : b; chunks.push(u); len += u.length; };
  const obj = (n, body) => { offs[n] = len; push(`${n} 0 obj\n`); body(); push('endobj\n'); };
  const N = images.length;
  // object numbers: 1 catalog, 2 pages, then for page i: 3+3i page, 4+3i image, 5+3i content
  push('%PDF-1.4\n');
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>\n'));
  obj(2, () => push(`<< /Type /Pages /Kids [${images.map((_, i) => `${3 + 3 * i} 0 R`).join(' ')}] /Count ${N} >>\n`));
  images.forEach((im, i) => {
    const content = `q ${page.w} 0 0 ${page.h} 0 0 cm /Im0 Do Q`;
    obj(3 + 3 * i, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.w} ${page.h}] /Resources << /XObject << /Im0 ${4 + 3 * i} 0 R >> >> /Contents ${5 + 3 * i} 0 R >>\n`));
    obj(4 + 3 * i, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.data.length} >>\nstream\n`);
      push(im.data); push('\nendstream\n');
    });
    obj(5 + 3 * i, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream\n`));
  });
  const total = 3 + 3 * N;
  const xref = len;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let n = 1; n < total; n++) push(String(offs[n]).padStart(10, '0') + ' 00000 n \n');
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return chunks;
}
