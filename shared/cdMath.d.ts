export const CD_KEY: string;
export const MAX_COPIES: number;
export const MAX_TITLE: number;
export const MAX_SONGS_TEXT: number;
export const COVER_MODES: string[];
export const CD_KINDS: string[];
export function isUuid(v: unknown): boolean;

export type CdSettings = {
  enabled: boolean; shop_enabled: boolean; custom_enabled: boolean;
  base_price: number; plain_cover_price: number; picture_cover_price: number; upload_cover_price: number;
  max_copies: number; note_en: string; note_km: string;
};
export type CdTier = { id: string; songs: number; label_en: string; label_km: string; price: number; enabled?: boolean; sort_order?: number };
export type CdCover = { id: string; name_en: string; name_km: string; image_url: string; extra_price: number; enabled?: boolean; sort_order?: number };
export type CdProduct = {
  id: string; title_en: string; title_km: string; artist: string; desc_en: string; desc_km: string; image_url: string;
  songs: number; tracklist: string; price: number; enabled?: boolean; sort_order?: number;
  /** The disc's own picture and where the admin dragged each picture to (album cover / disc). Optional: older CDs have none. */
  disc_image_url?: string; cover_frame?: CdFrame | null; disc_frame?: CdFrame | null;
};
export type CdFrame = { x: number; y: number; z: number };
export function cleanFrame(f: any): CdFrame | null;
export function cleanArtUrl(u: any): string;
export type CdSelection = {
  kind: 'ready' | 'custom'; product_id?: string; tier_id?: string;
  cover?: { mode: 'plain' | 'gallery' | 'upload'; cover_id?: string }; copies?: number;
};
export type CdQuote = {
  service_key: string; kind: 'ready' | 'custom'; price_id: string | null; price_label_en: string; price_label_km: string;
  unit_price: number; quantity: number; subtotal: number; fulfilment: 'pickup' | 'delivery';
  distance_km: number | null; delivery_fee: number; total: number; currency: 'USD';
  image: string; lines: { label_en: string; label_km: string; amount: number }[]; choices: any[]; cover_mode: 'plain' | 'gallery' | 'upload' | null;
};
export type CdQuoteResult = { ok: true; quote: CdQuote } | { ok: false; code: string; error: string };
export function tierLabel(t: { songs: number; label_en?: string; label_km?: string }, km?: boolean): string;
export function cleanSettings(s: any): CdSettings;
export function computeCdQuote(input: {
  settings: any; tiers: CdTier[]; covers: CdCover[]; products: CdProduct[]; selection: CdSelection;
  fulfilment?: string; deliveryCfg?: any; deliveryPoint?: { lat: number; lng: number } | null;
}): CdQuoteResult;
export function cleanAlbumText(b: any): { title: string; songs: string };
