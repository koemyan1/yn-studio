// node --test tests/manga.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { volumePrice, volFromName, sortVolumes, MANGA_SEED } from '../shared/mangaMath.js';

test('186 pages = 9000 + 3000 cover = 12000', () => assert.equal(volumePrice(186), 12000));
test('more prices', () => {
  assert.equal(volumePrice(200), 10000 + 3000);
  assert.equal(volumePrice(192), 10000 + 3000);   // 9600 -> 10000
  assert.equal(volumePrice(1), 1000 + 3000);      // never less than 1000 + cover
});
test('bad page counts have no price', () => { for (const p of [0, -5, NaN, undefined, 'x']) assert.equal(volumePrice(p), 0); });
test('volume number from file name', () => {
  assert.equal(volFromName('One Piece vol 12.pdf'), 12);
  assert.equal(volFromName('Naruto_Vol.07.pdf'), 7);
  assert.equal(volFromName('Bleach v003.PDF'), 3);
  assert.equal(volFromName('Death Note - 5.pdf'), 5);
  assert.equal(volFromName('12.pdf'), 12);
  assert.equal(volFromName('cover.pdf'), null);
});
test('volumes sort by number', () => assert.deepEqual(sortVolumes([{ vol_no: 3 }, { vol_no: 1 }]).map(v => v.vol_no), [1, 3]));
test('seed is sane', () => {
  assert.equal(new Set(MANGA_SEED.map(s => s.title)).size, MANGA_SEED.length);
  assert.ok(MANGA_SEED.every(s => s.volumes >= 1 && s.title));
});
