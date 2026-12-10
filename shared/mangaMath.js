// Manga catalogue constants and filename ordering. Page counts remain in the DB only for compatibility.
export const DEFAULT_PAGES = 180;
export const DEFAULT_VOLUME_PRICE = 12000;
export const MAX_PAGES = 2000; // legacy compatibility constant; no longer exposed in the admin UI.

/** Every manga volume has one fixed price, independent of its legacy page-count field. */
export function volumePrice(_pages) { return DEFAULT_VOLUME_PRICE; }

/** Legacy page sanitizer retained for older imports; page counts are no longer admin-editable. */
export function cleanPages(v) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= 1 ? Math.min(MAX_PAGES, n) : 0;
}

/** Volume number from a picture file name: "One Piece vol 12.jpg", "v03.png", "Naruto_Vol.7.webp", "12.jpg". */
export function volFromName(name) {
  const base = String(name || '').replace(/\.(pdf|jpe?g|png|webp|avif|gif|heic)$/i, '');
  const m = base.match(/(?:vol(?:ume)?|v)[\s._-]*0*(\d{1,4})/i) || base.match(/(?:^|[\s._-])0*(\d{1,4})(?!.*\d)/);
  const n = m ? Number(m[1]) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}

export const cleanTitle = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 80);
export const sortVolumes = list => [...list].sort((a, b) => a.vol_no - b.vol_no);

/** Finished series with a fixed number of volumes. Ongoing ones are added by the admin with "Add volume". */
export const MANGA_SEED = [
  { title: 'Death Note', author: 'Tsugumi Ohba / Takeshi Obata', volumes: 12 },
  { title: 'Naruto', author: 'Masashi Kishimoto', volumes: 72 },
  { title: 'Bleach', author: 'Tite Kubo', volumes: 74 },
  { title: 'Fullmetal Alchemist', author: 'Hiromu Arakawa', volumes: 27 },
  { title: 'Attack on Titan', author: 'Hajime Isayama', volumes: 34 },
  { title: 'Dragon Ball', author: 'Akira Toriyama', volumes: 42 },
  { title: 'Demon Slayer', author: 'Koyoharu Gotouge', volumes: 23 },
  { title: 'Slam Dunk', author: 'Takehiko Inoue', volumes: 31 },
  { title: 'Tokyo Ghoul', author: 'Sui Ishida', volumes: 14 },
  { title: 'Fairy Tail', author: 'Hiro Mashima', volumes: 63 },
  { title: 'My Hero Academia', author: 'Kohei Horikoshi', volumes: 42 },
  { title: 'Dr. Stone', author: 'Riichiro Inagaki / Boichi', volumes: 26 },
  { title: 'Haikyu!!', author: 'Haruichi Furudate', volumes: 45 },
  { title: 'Assassination Classroom', author: 'Yusei Matsui', volumes: 21 },
  { title: 'Soul Eater', author: 'Atsushi Ohkubo', volumes: 25 },
  { title: 'Fruits Basket', author: 'Natsuki Takaya', volumes: 23 },
  { title: 'Jujutsu Kaisen', author: 'Gege Akutami', volumes: 30 },
  { title: 'Yu Yu Hakusho', author: 'Yoshihiro Togashi', volumes: 19 },
  { title: 'Rurouni Kenshin', author: 'Nobuhiro Watsuki', volumes: 28 },
  { title: "Hell's Paradise", author: 'Yuji Kaku', volumes: 13 },
];
