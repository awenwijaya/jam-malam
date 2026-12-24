import test from 'node:test';
import assert from 'node:assert/strict';
import { direction, findNext, nextDemo } from '../src/autoplay.js';
import { DEMO_SONGS } from '../public/js/shared/demo-songs.js';

const song = (title, artist, id = title) => ({ trackId: id, title, artists: [artist], durationMs: 200_000, source: 'spotify' });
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
  const picks = await findNext([seed], { lineup, search: () => assert.fail('tidak perlu mencari') });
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
  const picks = await findNext([seed], { lineup: none, search });
  assert.deepEqual(picks.map((p) => p.title), ['Satu', 'Tiga', 'Empat']);
  assert.equal(picks[0].reason, 'mirip Band Uji');
  assert.deepEqual(asked, ['A Satu', 'B Tidak Ada', 'C Tiga', 'D Empat']);
});

test('Deezer mati: jatuh ke lagu lain dari artis yang sama', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('putus'); });
  const picks = await findNext([seed], { lineup: none, search: async (q) => (q === 'artist:"Band Uji"' ? [seed, song('Lagu Kedua', 'Band Uji')] : []) });
  assert.deepEqual(picks.map((p) => p.title), ['Lagu Kedua']);
});

test('kaset demo berputar semua sebelum ada yang terulang', () => {
  const history = [{ trackId: 'demo:bianglala' }];
  for (let i = 0; i < 6; i++) history.push({ trackId: nextDemo(history).id });
  assert.equal(new Set(history.map((h) => h.trackId)).size, 7);
  assert.equal(nextDemo(history).id, 'demo:bianglala');
});

const votes = (...pairs) => new Map(pairs.map(([s, up, down]) => [s.trackId, { song: s, up: new Set(Array(up).keys()), down: new Set(Array(down).keys()) }]));

test('selera: patokannya pilihan orang atau lagu yang disukai, bukan sekadar yang terakhir', () => {
  const picked = { ...song('Pilihan', 'Kawan'), addedById: 'ani' };
  const [r1, r2, r3] = [song('R1', 'Satu'), song('R2', 'Dua'), song('R3', 'Tiga')];
  const seeds = (...args) => direction(...args).seeds.map((s) => s.title);
  assert.deepEqual(seeds([picked, r1, r2, r3]), ['Pilihan', 'R3']);
  assert.deepEqual(seeds([picked, r1, r2, r3], votes([r2, 1, 0])), ['R2', 'R3']);
  assert.deepEqual(seeds([picked, r1, r2, r3], votes([r3, 0, 1])), ['Pilihan', 'R2']);
  assert.deepEqual(seeds([picked, r1], votes([r1, 1, 1])), ['Pilihan', 'R1'], 'suara seri dianggap netral');
});

test('selera: artis dari lagu yang ditolak dihindari, kecuali ada yang memilihnya', () => {
  const no = song('Tidak Suka', 'Artis X');
  const { refuses } = direction([seed, no], votes([no, 0, 1]));
  assert.ok(refuses(song('Lagu Lain', 'Artis X')));
  assert.ok(refuses(song('Tidak Suka (Remastered)', 'Artis X', 'versi-lain')));
  assert.ok(!refuses(song('Lagu', 'Artis Y')));
  const kept = direction([{ ...song('Favorit', 'Artis X'), addedById: 'ani' }, no], votes([no, 0, 1]));
  assert.ok(!kept.refuses(song('Lagu Lain', 'Artis X')));
  assert.ok(kept.refuses(no));
});

test('selera: yang ditolak tidak dipilih, termasuk dari Autoplay Spotify', async (t) => {
  deezer(t, [['Artis X', 'Lain'], ['A', 'Satu']]);
  const no = song('Tidak Suka', 'Artis X');
  const taste = votes([no, 0, 1]);
  const search = async (q) => [song(q.split(' ').slice(1).join(' '), q.split(' ')[0])];
  const picks = await findNext([seed, no], { lineup: async () => [song('Lain Lagi', 'Artis X')], search }, taste);
  assert.deepEqual(picks.map((p) => p.title), ['Satu']);
});

test('kaset demo yang ditolak dilewati, kecuali semuanya ditolak', () => {
  const history = [{ trackId: 'demo:bianglala' }];
  const first = nextDemo(history);
  const asSong = (d) => ({ trackId: d.id, title: d.title, artists: [d.artist], source: 'demo' });
  assert.notEqual(nextDemo(history, votes([asSong(first), 0, 1])).id, first.id);
  assert.ok(nextDemo(history, votes(...DEMO_SONGS.map((d) => [asSong(d), 0, 1]))));
});
