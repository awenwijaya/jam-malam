import test from 'node:test';
import assert from 'node:assert/strict';
import { findLyrics, parseLrc, parseWords } from '../src/lyrics.js';

let n = 0;
const song = (extra = {}) => ({ trackId: `lagu${n++}`, title: 'Lagu Uji (feat. Teman) - Remastered', artists: ['Penyanyi Uji', 'Teman'], durationMs: 200_000, ...extra });
const record = (extra = {}) => ({ trackName: 'Lagu Uji', artistName: 'Penyanyi Uji', duration: 200, instrumental: false, plainLyrics: 'baris satu\nbaris dua', syncedLyrics: '[00:01.00] baris satu\n[00:05.50] baris dua', ...extra });
const api = (answers) => {
  const calls = [];
  return Object.assign(async (path, params) => { calls.push([path, params]); return answers[path] ?? null; }, { calls });
};

test('LRC: penanda ganda, offset, jeda, tag, dan urutan', () => {
  assert.deepEqual(parseLrc('[ar:Uji]\n[offset:+500]\n[00:10.5]dua\r\n[00:02.250][01:00.00] ulang \n[00:20.00]\n[00:30:75] <00:30.75> per <00:31.00> kata\ntanpa waktu'), [
    { at: 1750, text: 'ulang' },
    { at: 10_000, text: 'dua' },
    { at: 19_500, text: '' },
    { at: 30_250, text: 'per kata' },
    { at: 59_500, text: 'ulang' },
  ]);
  assert.deepEqual(parseLrc(null), []);
});

test('lirik: versi dengan durasi sama dipakai, judul dibersihkan', async () => {
  const get = api({ get: record() });
  const res = await findLyrics(song(), get);
  assert.equal(res.status, 'berwaktu');
  assert.deepEqual(res.lines[1], { at: 5500, text: 'baris dua' });
  assert.deepEqual(get.calls, [
    ['get', { track_name: 'Lagu Uji', artist_name: 'Penyanyi Uji', duration: 200 }],
    ['search', { track_name: 'Lagu Uji', artist_name: 'Penyanyi Uji' }], // mencari versi dengan waktu per kata
  ]);
});

test('lirik: versi yang beda durasi hanya dipakai teksnya', async () => {
  const live = await findLyrics(song(), api({ search: [record({ duration: 260 })] }));
  assert.equal(live.status, 'polos');
  assert.deepEqual(live.lines, [{ text: 'baris satu' }, { text: 'baris dua' }]);
  const pick = await findLyrics(song(), api({ search: [record({ duration: 260 }), record({ duration: 201 })] }));
  assert.equal(pick.status, 'berwaktu');
});

test('lirik: instrumental, tidak ada, dan lagu orang lain', async () => {
  assert.equal((await findLyrics(song(), api({ get: record({ instrumental: true, syncedLyrics: null, plainLyrics: null }) }))).status, 'instrumental');
  assert.deepEqual(await findLyrics(song(), api({})), { status: 'tidak-ada', lines: [] });
  assert.equal((await findLyrics(song(), api({ search: [record({ artistName: 'Orang Lain' })] }))).status, 'tidak-ada');
});

test('lirik: permintaan digabung, kegagalan tidak disimpan', async () => {
  const s = song();
  const get = api({ get: record() });
  await Promise.all([findLyrics(s, get), findLyrics(s, get)]);
  assert.equal(get.calls.filter(([path]) => path === 'get').length, 1);

  const f = song();
  await assert.rejects(findLyrics(f, async () => { throw new Error('putus'); }));
  assert.equal((await findLyrics(f, get)).status, 'berwaktu');
});

const FILE = `version: '1.0'
lines:
- text: 'it''s satu: dua'
  start_ms: 1000
  end_ms: 3000
  words:
  - text: 'it''s '
    start_ms: 1000
  - text: 'satu: '
    start_ms: 1500
  - text: dua
    start_ms: 2200
- text: rusak
  start_ms: 5000
  end_ms: 6000
  words:
  - text: beda
    start_ms: 5000
- text: tanpa kata
  start_ms: 7000
  end_ms: 8000
plain: |-
  - text: bukan data
`;

test('waktu per kata: kutipan dibaca, jeda ditandai, potongan yang tidak cocok diabaikan', () => {
  assert.deepEqual(parseWords(FILE), [
    { text: "it's satu: dua", at: 1000, end: 3000, words: [[1000, "it's "], [1500, 'satu: '], [2200, 'dua']] },
    { text: '', at: 3000 },
    { text: 'rusak', at: 5000 },
    { text: 'tanpa kata', at: 7000 },
    { text: '', at: 8000 },
  ]);
  assert.deepEqual(parseWords(null), []);
});

test('lirik: versi dengan waktu per kata didahulukan kalau durasinya cocok', async () => {
  const worded = record({ hasWordSync: true, lyricsfile: FILE });
  const res = await findLyrics(song(), api({ get: record(), search: [worded] }));
  assert.equal(res.lines[0].words.length, 3);
  const far = await findLyrics(song(), api({ get: record(), search: [{ ...worded, duration: 202 }] }));
  assert.equal(far.lines[0].text, 'baris satu');
});

test('lirik: versi karaoke memakai lirik lagu aslinya, asal judulnya sama', async () => {
  const cover = { title: 'Lagu Uji (Karaoke Version)', artists: ['Band Karaoke'], original: { title: 'Lagu Uji', artist: 'Penyanyi Uji' } };
  const res = await findLyrics(song({ ...cover, durationMs: 208_000 }), api({ search: [record()] }));
  assert.equal(res.status, 'berwaktu');
  const other = await findLyrics(song({ ...cover, title: 'Lagu Lain' }), api({ search: [record()] }));
  assert.equal(other.status, 'tidak-ada');
});
