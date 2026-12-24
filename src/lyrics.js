// Lirik dari LRCLIB (katalog terbuka kiriman komunitas), karena Spotify tidak membukanya lewat API.
// Hanya disimpan sementara di memori.
import { bestMatch, normalize } from './vibe.js';

const API = 'https://lrclib.net/api';
const TIMEOUT_MS = 8000;
const CACHE_MAX = 200;
const MAX_LINES = 600;
const MAX_CHARS = 200;
// Versi lain dari lagu yang sama (live, remix) punya waktu berbeda, jadi penandanya tidak boleh dipakai.
const MAX_GAP_MS = 3000;
// Versi karaoke sering beda intro/outro; sisanya bisa digeser manual di room.
const MAX_GAP_KARAOKE_MS = 12_000;
const MAX_GAP_WORDS_MS = 1500;
const cache = new Map();

const NONE = { status: 'tidak-ada', lines: [] };

async function getJson(path, params) {
  const res = await fetch(`${API}/${path}?${new URLSearchParams(params)}`, {
    headers: { 'User-Agent': 'lyrics-client/1.0' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`lrclib ${res.status}`);
  return res.json();
}

const cleanText = (s) => s.replace(/<\d+:\d+(?:[.:]\d+)?>/g, '').replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_CHARS);

/** Format LRC -> [{ at, text }] urut waktu. Teks kosong berarti jeda musik. */
export function parseLrc(raw) {
  const text = String(raw ?? '');
  const shift = Number(/^\[offset:\s*([+-]?\d+)\s*\]/im.exec(text)?.[1] ?? 0);
  const lines = [];
  for (const row of text.split(/\r?\n/)) {
    const stamps = /^\s*((?:\[\d+:\d+(?:[.:]\d+)?\]\s*)+)(.*)$/.exec(row);
    if (!stamps) continue;
    const words = cleanText(stamps[2]);
    for (const [, min, sec, frac = ''] of stamps[1].matchAll(/\[(\d+):(\d+)(?:[.:](\d+))?\]/g)) {
      const at = min * 60_000 + sec * 1000 + Math.round(Number(`0.${frac || 0}`) * 1000) - shift;
      lines.push({ at: Math.max(0, at), text: words });
    }
  }
  return lines.sort((a, b) => a.at - b.at).slice(0, MAX_LINES);
}

// Teks YAML di lyricsfile hanya memakai dua bentuk: polos, atau kutip tunggal dengan '' sebagai escape.
const unquote = (s) => (/^'.*'$/.test(s) ? s.slice(1, -1).replaceAll("''", "'") : s);

const MIN_REST_MS = 1500; // sela sependek ini bukan jeda musik

/** lyricsfile LRCLIB (waktu per kata) -> [{ at, end, text, words: [[ms, teks]] }], jeda ditandai teks kosong. */
export function parseWords(raw) {
  const rows = [];
  let line = null;
  let word = null;
  for (const row of String(raw ?? '').split(/\r?\n/)) {
    if (/^plain:/.test(row)) break;
    const [, indent, key, value] = /^(\s*(?:- )?)(text|start_ms|end_ms): (.*)$/.exec(row) ?? [];
    if (indent === '- ' && key === 'text') {
      line = { text: unquote(value), words: [] };
      word = null;
      rows.push(line);
    } else if (!line) continue;
    else if (indent === '  ' && key === 'start_ms') line.at = Number(value);
    else if (indent === '  ' && key === 'end_ms') line.end = Number(value);
    else if (indent === '  - ' && key === 'text') line.words.push(word = [NaN, unquote(value)]);
    else if (indent === '    ' && key === 'start_ms' && word) word[0] = Number(value);
  }

  const lines = [];
  const timed = rows.filter((l) => l.text.trim() && Number.isFinite(l.at)).sort((x, y) => x.at - y.at).slice(0, MAX_LINES);
  timed.forEach((l, i) => {
    const next = timed[i + 1]?.at ?? Infinity;
    const end = l.end > l.at ? Math.min(l.end, next) : undefined;
    // Kalau potongan katanya tidak persis membentuk barisnya, lebih baik tidak dipakai.
    const whole = end && l.words.map(([, t]) => t).join('') === l.text && l.text.length <= MAX_CHARS
      && l.words.every(([at], k) => Number.isFinite(at) && at >= (l.words[k - 1]?.[0] ?? 0));
    lines.push(whole ? { at: l.at, end, text: l.text.trim(), words: l.words } : { at: l.at, text: cleanText(l.text) });
    if (end && next - end >= MIN_REST_MS) lines.push({ at: end, text: '' });
  });
  return lines;
}

function toLyrics(song, record, maxGap = MAX_GAP_MS) {
  if (!record) return null;
  if (record.instrumental) return { status: 'instrumental', lines: [] };
  const fits = Math.abs(record.duration * 1000 - song.durationMs) <= maxGap;
  // Berkas per kata punya pembagian baris dan waktunya sendiri, jadi dipakai utuh, tidak dicampur dengan LRC.
  const worded = fits && record.hasWordSync ? parseWords(record.lyricsfile) : [];
  if (worded.some((l) => l.words)) return { status: 'berwaktu', lines: worded };
  const timed = fits ? parseLrc(record.syncedLyrics) : [];
  if (timed.some((l) => l.text)) return { status: 'berwaktu', lines: timed };
  const plain = record.plainLyrics || parseLrc(record.syncedLyrics).map((l) => l.text).join('\n');
  const lines = String(plain ?? '').trim().split(/\r?\n/).slice(0, MAX_LINES).map((l) => ({ text: cleanText(l) }));
  return lines.some((l) => l.text) ? { status: 'polos', lines } : null;
}

/** Lagu yang liriknya dicari: untuk versi karaoke, lagu aslinya (asal judulnya memang sama). */
function wanted(song) {
  const { original } = song;
  const same = original && [normalize(song.title), song.title.toLowerCase()].some((t) => t.includes(normalize(original.title) || original.title.toLowerCase()));
  return same ? { ...song, title: original.title, artists: [original.artist], karaoke: true } : song;
}

async function search(item, get) {
  const song = wanted(item);
  const title = song.title.replace(/\s*[([].*?[)\]]/g, '').replace(/\s-\s.*$/, '').trim() || song.title;
  const query = { track_name: title, artist_name: song.artists[0] };
  const exact = toLyrics(song, await get('get', { ...query, duration: Math.round(song.durationMs / 1000) }));
  if (exact?.status === 'instrumental' || exact?.lines.some((l) => l.words)) return exact;

  const records = (await get('search', query) ?? []).map((r) => ({
    ...r, title: r.trackName ?? '', artist: r.artistName ?? '', durationMs: (r.duration ?? 0) * 1000,
  }));
  const words = toLyrics(song, bestMatch(song, records.filter((r) => r.hasWordSync && r.syncedLyrics)), MAX_GAP_WORDS_MS);
  if (words?.lines.some((l) => l.words)) return words;
  if (exact?.status === 'berwaktu') return exact;
  const timed = toLyrics(song, bestMatch(song, records.filter((r) => r.syncedLyrics)), song.karaoke ? MAX_GAP_KARAOKE_MS : MAX_GAP_MS);
  if (timed?.status === 'berwaktu') return timed;
  return exact ?? toLyrics(song, bestMatch(song, records.filter((r) => r.plainLyrics))) ?? timed ?? NONE;
}

/** Permintaan untuk lagu yang sama digabung; kegagalan jaringan tidak disimpan supaya bisa dicoba lagi. */
export function findLyrics(song, get = getJson) {
  const key = JSON.stringify([song.trackId, song.original]);
  const hit = cache.get(key);
  if (hit) return hit;
  const task = search(song, get);
  cache.set(key, task);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  task.catch(() => cache.delete(key));
  return task;
}
