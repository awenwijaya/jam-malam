// Lagu lanjutan saat antrean habis. Spotify menutup API rekomendasinya untuk aplikasi baru (November 2024),
// jadi urutannya: yang sudah disiapkan Spotify di pemutar host, lalu lagu mirip dari Deezer yang dicari di Spotify.
import { DEMO_SONGS, demoSong } from '../public/js/shared/demo-songs.js';
import { bestMatch, getJson, normalize } from './vibe.js';

const WANTED = 3; // sekali mencari untuk beberapa lagu, supaya kuota Spotify awet
const MAX_LOOKUPS = 6;
const RECENT = 12;
const ODD_VERSION = /\b(instrumental|karaoke|remix|live|cover|sped up|slowed|acapella)\b/i;

const songKey = (song) => `${normalize(song.title)}|${normalize(song.artists[0])}`;

/**
 * Selera room menentukan arah: patokannya lagu terakhir yang dipilih orang atau disukai, bukan sekadar yang terakhir
 * diputar. Artis dari lagu yang ditolak dihindari, kecuali ada yang memilih atau menyukai artis itu.
 */
export function direction(history, taste = new Map()) {
  const score = (song) => {
    const votes = taste.get(song.trackId);
    return votes ? votes.up.size - votes.down.size : 0;
  };
  const rated = [...taste.values()].map((t) => t.song);
  const artistsOf = (songs) => new Set(songs.map((s) => normalize(s.artists[0])));
  const welcome = artistsOf([...rated.filter((s) => score(s) > 0), ...history.filter((s) => s.addedById)]);
  const disliked = rated.filter((s) => score(s) < 0);
  const tracks = new Set(disliked.flatMap((s) => [s.trackId, songKey(s)]));
  const artists = artistsOf(disliked.filter((s) => s.source === 'spotify')).difference(welcome);

  const recent = history.slice(-RECENT).reverse().filter((s) => s.source === 'spotify' && score(s) >= 0);
  const guide = recent.find((s) => s.addedById || score(s) > 0) ?? history.findLast((s) => s.addedById && s.source === 'spotify');
  return {
    seeds: [...new Set([guide, recent[0]])].filter(Boolean),
    refuses: (song) => tracks.has(song.trackId) || tracks.has(songKey(song)) || artists.has(normalize(song.artists[0])),
  };
}

/** Kaset yang paling lama tidak diputar; kalau seri, yang temponya paling dekat. */
export function nextDemo(history, taste) {
  const { refuses } = direction(history, taste);
  const last = demoSong(history.at(-1)?.trackId);
  const playedAt = (d) => history.findLastIndex((s) => s.trackId === d.id);
  const gap = (d) => Math.abs(d.bpm - (last?.bpm ?? d.bpm));
  const others = DEMO_SONGS.filter((d) => d !== last);
  const liked = others.filter((d) => !refuses({ trackId: d.id, title: d.title, artists: [d.artist] }));
  return (liked.length ? liked : others).sort((a, b) => playedAt(a) - playedAt(b) || gap(a) - gap(b))[0];
}

/** Radio artis dari Deezer: campuran lagu artis itu dan artis yang mirip. */
async function similarTo(song) {
  const { title, artist } = song.original ?? { title: song.title, artist: song.artists[0] };
  const found = await getJson(`https://api.deezer.com/search?limit=8&q=${encodeURIComponent(`${artist} ${title}`)}`);
  const match = bestMatch({ title, artists: [artist], durationMs: song.durationMs },
    (found.data ?? []).map((r) => ({ title: r.title, artist: r.artist?.name ?? '', durationMs: r.duration * 1000, artistId: r.artist?.id })));
  if (!Number.isInteger(match?.artistId)) return [];
  const radio = await getJson(`https://api.deezer.com/artist/${match.artistId}/radio?limit=25`);
  return (radio.data ?? []).filter((r) => r.title && r.artist?.name && !ODD_VERSION.test(r.title)).map((r) => ({ title: r.title, artists: [r.artist.name], durationMs: r.duration * 1000 }));
}

/**
 * @param lineup (lagu) => lagu-lagu yang disiapkan Spotify sesudahnya
 * @param search (kata kunci) => hasil pencarian Spotify
 */
export async function findNext(history, { lineup, search }, taste) {
  const { seeds, refuses } = direction(history, taste);
  const seen = new Set(history.flatMap((s) => [s.trackId, songKey(s)]));
  const picks = [];
  const take = (song, reason) => {
    if (!song || picks.length >= WANTED || seen.has(song.trackId) || seen.has(songKey(song)) || refuses(song)) return;
    seen.add(song.trackId).add(songKey(song));
    picks.push({ ...song, reason });
  };

  for (const song of await lineup(history.at(-1))) take(song, 'dari Autoplay Spotify');
  if (picks.length) return picks;

  let lookups = 0;
  for (const seed of seeds) {
    const artists = new Set();
    for (const wish of await similarTo(seed).catch(() => [])) {
      const artist = normalize(wish.artists[0]);
      if (artists.has(artist) || seen.has(songKey(wish)) || refuses(wish)) continue; // satu lagu per artis, supaya tidak monoton
      if (picks.length >= WANTED || lookups++ >= MAX_LOOKUPS) break;
      const results = await search(`${wish.artists[0]} ${wish.title.replace(/\s*[([].*$/, '')}`);
      take(bestMatch(wish, results.map((song) => ({ title: song.title, artist: song.artists.join(' '), durationMs: song.durationMs, song })))?.song, `mirip ${seed.artists[0]}`);
      artists.add(artist);
    }
    if (picks.length) return picks;
  }

  for (const seed of seeds) {
    for (const song of await search(`artist:"${seed.artists[0].replaceAll('"', '')}"`)) take(song, `lagu lain ${seed.artists[0]}`);
    if (picks.length) return picks;
  }
  return picks;
}
