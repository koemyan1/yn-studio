// Manga copy service: price rules + the starter list. Used by the admin, the shop and the tests (no imports, runs anywhere).
export const PRICE_PER_PAGE = 50;     // riel per page
export const COVER_FEE = 3000;        // riel, added once per volume
export const ROUND_TO = 1000;         // the page part is rounded to the nearest 1000 riel (186 pages = 9300 -> 9000)
export const MAX_PDF_MB = 50;         // Supabase free plan limit for one file

/** Price of one volume in riel. 186 pages -> 9000 + 3000 = 12000. Returns 0 when the page count is not usable. */
export function volumePrice(pages) {
  const n = Math.floor(Number(pages));
  if (!Number.isFinite(n) || n < 1) return 0;
  const body = Math.max(ROUND_TO, Math.round((n * PRICE_PER_PAGE) / ROUND_TO) * ROUND_TO);
  return body + COVER_FEE;
}

/** Volume number from a file name: "One Piece vol 12.pdf", "v03.pdf", "Naruto_Vol.7.pdf", "12.pdf". null when there is none. */
export function volFromName(name) {
  const base = String(name || '').replace(/\.pdf$/i, '');
  const m = base.match(/(?:vol(?:ume)?|v)[\s._-]*0*(\d{1,4})/i) || base.match(/(?:^|[\s._-])0*(\d{1,4})(?!.*\d)/);
  const n = m ? Number(m[1]) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}

export const cleanTitle = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 80);

export const sortVolumes = list => [...list].sort((a, b) => a.vol_no - b.vol_no);

/** Finished series with a fixed number of volumes. Ongoing ones (One Piece, Conan...) are added by the admin with "Add volume". */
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
  { title: 'Hell\'s Paradise', author: 'Yuji Kaku', volumes: 13 },
];
