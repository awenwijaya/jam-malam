import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../public/js/beat.js';
import { pickMood } from '../public/js/shared/moods.js';
import { bestMatch, buildVibe, normalize } from '../src/vibe.js';
import { cleanSong } from '../src/song.js';
import { cleanLook } from '../public/js/shared/look.js';
import { MOVES, poseAt, stepsIn, choreograph } from '../public/js/moves.js';
import { MOODS } from '../public/js/shared/moods.js';

const RATE = 22050;
/** Lagu tiruan. `full` = ada bas, akor, dan hi-hat; tanpa itu hanya ketukan sepi. */
function song(bpm, { full }) {
  const out = new Float32Array(RATE * 20);
  const beat = (60 / bpm) * RATE;
  let seed = 1;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const hit = (at, len, wave) => {
    for (let i = 0; i < len && at + i < out.length; i++) out[at + i] += Math.exp((-4 * i) / len) * wave(i);
  };
  for (let b = 0; b * beat < out.length; b++) {
    const at = Math.floor(b * beat);
    hit(at, 2600, (i) => 0.7 * Math.sin(i * 0.02));
    if (!full) continue;
    if (b % 2) hit(at, 3000, () => 0.5 * noise());
    for (const half of [0, 0.5]) hit(at + Math.floor(half * beat), 900, () => 0.25 * noise());
  }
  if (full) {
    for (let i = 0; i < out.length; i++) {
      for (const f of [110, 220, 277, 330, 440, 660, 880, 1320]) out[i] += 0.03 * Math.sin((2 * Math.PI * f * i) / RATE);
      out[i] += 0.03 * noise();
    }
  }
  return out;
}

for (const bpm of [92, 120, 138]) {
  test(`tempo ${bpm} BPM terdeteksi`, () => {
    const got = analyze(song(bpm, { full: true }), RATE);
    assert.ok(Math.abs(got.bpm - bpm) < 1.5, `dapat ${JSON.stringify(got)}`);
  });
}

test('lagu sepi yang terbaca cepat dianggap balada setengah tempo', () => {
  const got = analyze(song(134, { full: false }), RATE);
  assert.ok(Math.abs(got.bpm - 67) < 1, `dapat ${JSON.stringify(got)}`);
  assert.ok(got.energy < 0.46);
});

test('audio terlalu pendek ditolak dengan aman', () => assert.equal(analyze(new Float32Array(1000), RATE), null));

test('mood dari genre, energi, dan petunjuk nama', () => {
  assert.equal(pickMood({ genre: 'Dangdut' }), 'koplo');
  assert.equal(pickMood({ genre: 'Pop', artist: 'Denny Caknan', energy: 0.7, bpm: 128 }), 'koplo');
  assert.equal(pickMood({ genre: 'Metal', energy: 0.8, bpm: 124 }), 'rock');
  assert.equal(pickMood({ genre: 'Hip-Hop/Rap', energy: 0.9, bpm: 150 }), 'hiphop');
  assert.equal(pickMood({ genre: 'Pop', energy: 0.2, bpm: 67 }), 'galau');
  assert.equal(pickMood({ genre: 'Indie Pop', energy: 0.5, bpm: 91 }), 'santai');
  assert.equal(pickMood({ genre: 'Pop', energy: 0.85, bpm: 103 }), 'pop');
  assert.equal(pickMood({ genre: 'Dance', energy: 0.7, bpm: 126 }), 'jedag');
});

test('pencocokan katalog menolak lagu berjudul sama dari artis lain', () => {
  const song = { title: 'Feather', artists: ['Nujabes'], durationMs: 176_000 };
  assert.equal(bestMatch(song, [{ title: 'Feather', artist: 'Sabrina Carpenter', durationMs: 185_000 }]), undefined);
  const hit = bestMatch(song, [
    { title: 'Feather (Live)', artist: 'Nujabes', durationMs: 300_000 },
    { title: 'Feather (feat. Cise Starr)', artist: 'Nujabes', durationMs: 175_000 },
  ]);
  assert.equal(hit.durationMs, 175_000);
  assert.equal(normalize('Señorita - Remastered 2011 (feat. X)'), 'senorita');
});

test('tanpa hasil ukur vibes tetap ada', () => {
  const vibe = buildVibe({ title: 'X', artists: ['Y'] }, { genre: 'Rock' });
  assert.equal(vibe.mood, 'rock');
  assert.ok(vibe.bpm > 0);
});

test('data lagu dari klien dibersihkan', () => {
  const uri = 'spotify:track:4uLU6hMCjMI75M1A2tKUQC';
  const ok = cleanSong({ uri, title: ' <b>Hai</b> ', artists: ['A'], durationMs: 200_000, cover: 'https://i.scdn.co/image/x', url: 'javascript:alert(1)' });
  assert.equal(ok.url, 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC');
  assert.equal(ok.cover, 'https://i.scdn.co/image/x');
  assert.equal(cleanSong({ uri, title: 'A', artists: [], durationMs: 200_000, cover: 'https://jahat.example/x.png' }).cover, null);
  assert.equal(cleanSong({ uri: 'spotify:episode:4uLU6hMCjMI75M1A2tKUQC', title: 'A', durationMs: 200_000 }), null);
  assert.equal(cleanSong({ uri, title: 'A', durationMs: Infinity }), null);
  assert.equal(cleanSong({ source: 'demo', trackId: 'demo:tidak-ada' }), undefined);
  assert.equal(cleanSong(null), null);
  assert.deepEqual(cleanLook({ hair: 999, skin: -1, top: 'x' }), cleanLook({}));
});

test('semua gerakan punya pose yang sah, dan joget sama di semua browser', () => {
  for (const id of new Set(Object.values(MOODS).flatMap((m) => m.moves))) {
    assert.ok(MOVES[id], id);
    for (let s = 0; s < stepsIn(id); s++) {
      const p = poseAt(id, s);
      assert.ok([...p.L, ...p.R, ...p.l, ...p.r, ...p.hip, ...p.head, p.up, p.lean].every(Number.isFinite), `${id}@${s}`);
    }
  }
  const { moves } = MOODS.koplo;
  assert.equal(choreograph(moves, 'ani', 'lagu', 25), choreograph(moves, 'budi', 'lagu', 25)); // blok kompak
});
