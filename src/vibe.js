// Mencari genre + cuplikan 30 detik dari katalog publik, karena Spotify sudah menutup
// data tempo/energi (audio-features) dan genre untuk aplikasi pribadi.
import { pickMood, clampBpm, DEFAULT_VIBE } from '../public/js/shared/moods.js';

const TIMEOUT_MS = 5000;
const CACHE_MAX = 500;
const cache = new Map();

const PREVIEW_HOSTS = /^https:\/\/(audio-ssl\.itunes\.apple\.com|[a-z0-9-]+\.dzcdn\.net)\//;

export const normalize = (s) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/\s-\s.*$/, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Cocok kalau judul & artisnya sama; durasi dipakai memilih versi yang paling dekat. */
export function bestMatch(song, candidates) {
  const title = normalize(song.title) || song.title.toLowerCase();
  const artists = song.artists.map((a) => normalize(a) || a.toLowerCase());
  return candidates
    .filter((c) => {
      const t = normalize(c.title) || c.title.toLowerCase();
      const a = normalize(c.artist) || c.artist.toLowerCase();
      return (t === title || t.startsWith(title) || title.startsWith(t)) && artists.some((x) => a.includes(x) || x.includes(a));
    })
    .sort((x, y) => Math.abs(x.durationMs - song.durationMs) - Math.abs(y.durationMs - song.durationMs))[0];
}

export async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return res.json();
}

async function fromItunes(song) {
  const term = encodeURIComponent(`${song.artists[0]} ${song.title}`);
  const data = await getJson(`https://itunes.apple.com/search?media=music&entity=song&limit=8&country=ID&term=${term}`);
  return bestMatch(song, (data.results ?? []).filter((r) => r.trackName).map((r) => ({
    title: r.trackName, artist: r.artistName, durationMs: r.trackTimeMillis ?? 0, genre: r.primaryGenreName, preview: r.previewUrl,
  })));
}

async function fromDeezer(song) {
  const q = encodeURIComponent(`${song.artists[0]} ${song.title}`);
  const data = await getJson(`https://api.deezer.com/search?limit=8&q=${q}`);
  return bestMatch(song, (data.data ?? []).map((r) => ({
    title: r.title, artist: r.artist?.name ?? '', durationMs: r.duration * 1000, preview: r.preview,
  })));
}

/** Data mentah lagu: { genre, preview }. Gagal jaringan bukan masalah: vibes jatuh ke tebakan. */
export async function lookup(song) {
  const hit = cache.get(song.trackId);
  if (hit) return hit;
  const itunes = await fromItunes(song).catch(() => null);
  const deezer = itunes?.preview ? null : await fromDeezer(song).catch(() => null);
  const preview = [itunes?.preview, deezer?.preview].find((u) => PREVIEW_HOSTS.test(u ?? '')) ?? null;
  const info = { genre: itunes?.genre ?? '', preview, vibe: null };
  remember(song.trackId, info);
  return info;
}

function remember(id, info) {
  cache.set(id, info);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
}

export function buildVibe(song, { genre = '', measured = null } = {}) {
  const base = { artist: song.artists.join(' '), title: song.title, genre };
  if (!measured) return { ...DEFAULT_VIBE, mood: pickMood(base), genre, source: genre ? 'genre' : 'tebakan' };
  return {
    mood: pickMood({ ...base, energy: measured.energy, bpm: measured.bpm }),
    bpm: clampBpm(measured.bpm),
    energy: measured.energy,
    offsetMs: 0,
    genre,
    source: 'diukur',
  };
}

export function rememberVibe(trackId, vibe) {
  const info = cache.get(trackId) ?? { genre: '', preview: null };
  remember(trackId, { ...info, vibe });
}
