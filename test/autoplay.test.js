import test from 'node:test';
import assert from 'node:assert/strict';
import { findNext, nextDemo } from '../src/autoplay.js';

const song = (title, artist, id = title) => ({ trackId: id, title, artists: [artist], durationMs: 200_000 });
const seed = song('Lagu Awal', 'Band Uji');
const none = async () => [];

/** Deezer tiruan: radio berisi pasangan [artis, judul]. */
function deezer(t, radio) {
  t.mock.method(globalThis, 'fetch', async (url) => {
    const row = ([name, title], i) => ({ title, duration: 200, artist: { id: 7 + i, name } });
    const body = String(url).includes('/search?') ? { data: [row(['Band Uji', 'Lagu Awal'], 0)] } : { data: radio.map(row) };
    return new Response(JSON.stringify(body));
  });
}

test('yang disiapkan Spotify dipakai lebih dulu, tanpa lagu yang sudah diputar', async () => {
  const lineup = async () => [seed, song('Lagu Awal (Remastered)', 'Band Uji', 'versi-lain'), song('Baru', 'Artis Lain')];
  const picks = await findNext(seed, [seed], { lineup, search: () => assert.fail('tidak perlu mencari') });
  assert.deepEqual(picks.map((p) => [p.title, p.reason]), [['Baru', 'dari Autoplay Spotify']]);
});

test('lagu mirip dicocokkan ke Spotify, satu lagu per artis', async (t) => {
  deezer(t, [['X', 'Nol (Instrumental)'], ['A', 'Satu (Album Version)'], ['A', 'Dua'], ['B', 'Tidak Ada'], ['C', 'Tiga'], ['Band Uji', 'Lagu Awal'], ['D', 'Empat'], ['E', 'Lima']]);
  const asked = [];
  const search = async (q) => {
    asked.push(q);
    const [artist, ...title] = q.split(' ');
    return artist === 'B' ? [song('Judul Lain Sama Sekali', 'Z')] : [song('Bukan Ini', artist), song(title.join(' '), artist)];
  };
  const picks = await findNext(seed, [seed], { lineup: none, search });
  assert.deepEqual(picks.map((p) => p.title), ['Satu', 'Tiga', 'Empat']);
  assert.equal(picks[0].reason, 'mirip Band Uji');
  assert.deepEqual(asked, ['A Satu', 'B Tidak Ada', 'C Tiga', 'D Empat']);
});

test('Deezer mati: jatuh ke lagu lain dari artis yang sama', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('putus'); });
  const picks = await findNext(seed, [seed], { lineup: none, search: async (q) => (q === 'artist:"Band Uji"' ? [seed, song('Lagu Kedua', 'Band Uji')] : []) });
  assert.deepEqual(picks.map((p) => p.title), ['Lagu Kedua']);
});

test('kaset demo berputar semua sebelum ada yang terulang', () => {
  const history = [{ trackId: 'demo:bianglala' }];
  for (let i = 0; i < 6; i++) history.push({ trackId: nextDemo(history).id });
  assert.equal(new Set(history.map((h) => h.trackId)).size, 7);
  assert.equal(nextDemo(history).id, 'demo:bianglala');
});
