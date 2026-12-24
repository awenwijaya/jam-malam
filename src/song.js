// Membersihkan data lagu yang dikirim klien. Server tidak percaya begitu saja isinya.
import { demoSong } from '../public/js/shared/demo-songs.js';

const SPOTIFY_URI = /^spotify:track:([A-Za-z0-9]{22})$/;
export const MAX_SEARCH_OFFSET = 990;
const COVER_HOST = /(^|\.)(scdn\.co|spotifycdn\.com)$/;

const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function coverUrl(v) {
  try {
    const url = new URL(v);
    return url.protocol === 'https:' && COVER_HOST.test(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
}

/** Hasil pencarian yang dititipkan lewat browser peserta lain: dibersihkan seperti kiriman biasa. */
export function cleanSearch(raw) {
  const songs = (Array.isArray(raw?.songs) ? raw.songs : []).slice(0, 10).map((item) => {
    const song = cleanSong({ ...item, source: 'spotify' });
    return song && { ...song, thumb: coverUrl(item.thumb) };
  });
  const next = Number.isInteger(raw?.next) && raw.next > 0 && raw.next <= MAX_SEARCH_OFFSET ? raw.next : null;
  return { songs: songs.filter(Boolean), next };
}

export function cleanSong(raw) {
  if (raw?.source === 'demo') {
    const demo = demoSong(raw.trackId);
    return demo && {
      source: 'demo', trackId: demo.id, uri: null, url: null, cover: null,
      title: demo.title, artists: [demo.artist], durationMs: demo.durationMs,
      vibe: { mood: demo.mood, bpm: demo.bpm, energy: demo.energy, offsetMs: 0, source: 'kaset' },
    };
  }
  const trackId = SPOTIFY_URI.exec(raw?.uri ?? '')?.[1];
  const title = text(raw?.title, 200);
  const durationMs = Number(raw?.durationMs);
  if (!trackId || !title || !(durationMs >= 5000 && durationMs <= 3 * 3600_000)) return null;
  // Versi karaoke dibawakan artis lain, jadi liriknya dicari memakai lagu aslinya.
  const original = { title: text(raw.original?.title, 200), artist: text(raw.original?.artist, 100) };
  const artists = (Array.isArray(raw.artists) ? raw.artists : []).slice(0, 6).map((a) => text(a, 100)).filter(Boolean);
  return {
    source: 'spotify', trackId, uri: raw.uri, url: `https://open.spotify.com/track/${trackId}`,
    cover: coverUrl(raw.cover), title, artists: artists.length ? artists : ['Tanpa nama'], durationMs: Math.round(durationMs),
    ...(original.title && original.artist && { original }),
  };
}
