export type PdfPage = { w: number; h: number };
export type PdfImage = { data: Uint8Array; w: number; h: number };
export const A4_PORTRAIT_PT: PdfPage;
export const A4_LANDSCAPE_PT: PdfPage;
export function buildPdf(images: PdfImage[], page?: PdfPage): Uint8Array[];
