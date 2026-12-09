export const PRICE_PER_PAGE: number;
export const COVER_FEE: number;
export const ROUND_TO: number;
export const MAX_PDF_MB: number;
export function volumePrice(pages: number): number;
export function volFromName(name: string): number | null;
export function cleanTitle(s: string): string;
export function sortVolumes<T extends { vol_no: number }>(list: T[]): T[];
export const MANGA_SEED: { title: string; author: string; volumes: number }[];
