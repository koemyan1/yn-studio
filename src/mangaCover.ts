/* Prepares a manga cover picture in the browser: any phone/computer photo -> a JPEG about 900 px wide (small and fast to load). */

export async function prepareCover(file: File): Promise<Blob> {
  if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|avif|gif|heic)$/i.test(file.name)) throw new Error(`${file.name}: choose a picture (JPG, PNG or WebP).`);
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file); } catch { throw new Error(`${file.name}: this picture could not be opened.`); }
  try {
    const scale = Math.min(1, 900 / bmp.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * scale)); canvas.height = Math.max(1, Math.round(bmp.height * scale));
    const g = canvas.getContext('2d'); if (!g) throw new Error('Could not draw the cover');
    g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const out: Blob | null = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.85));
    if (!out) throw new Error('Could not make the cover picture');
    return out;
  } finally { bmp.close?.(); }
}
