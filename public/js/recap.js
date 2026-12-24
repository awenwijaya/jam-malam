// Rekap malam ini: DJ, penghargaan kecil, dan daftar lagu yang sudah diputar.
import { h, artwork } from './dom.js';

const minutes = (ms) => {
  const total = Math.round(ms / 60_000);
  return total < 60 ? `${total} menit` : `${Math.floor(total / 60)} jam ${total % 60} menit`;
};
const byline = (song) => (song.byId ? song.by : 'Lanjut otomatis');

const awards = ({ hit, busiest, loudest }) => [
  hit && ['Lagu paling rame', hit.title, `${hit.cheers} emote`],
  busiest && ['Paling rajin memilih', busiest.name, `${busiest.songs} lagu`],
  loudest && ['Paling heboh', loudest.name, `mengirim ${loudest.given} emote`],
].filter(Boolean);

export function recapView(recap, { me, head }) {
  const { songs, totalMs, dj } = recap;
  if (!songs.length) return [h('p.empty', {}, 'Belum ada lagu yang diputar cukup lama. Rekapnya terisi sendiri selama jam berjalan.')];
  return [
    dj
      ? h('div.recap-dj', {}, head(dj.look), h('div', {}, h('span', {}, 'DJ malam ini'), h('strong', {}, dj.id === me ? `${dj.name} (kamu!)` : dj.name),
        h('span', {}, `${dj.cheers} emote dari ${dj.songs} lagu pilihannya`)))
      : h('p.recap-none', {}, 'Belum ada DJ malam ini. Kirim emote saat lagu teman diputar, yang paling banyak dapat emote menang.'),
    h('ul.recap-awards', {}, awards(recap).map(([title, who, detail]) => h('li', {}, h('span', {}, title), h('strong', {}, who), h('span', {}, detail)))),
    h('h3', {}, `${songs.length} lagu, ${minutes(totalMs)}`),
    h('ol.recap-songs', {}, songs.map((song) => h('li', {}, artwork(song),
      h('span.song-text', {}, h('strong', { title: song.title }, song.title), h('span', {}, [song.artists.join(', '), byline(song), song.now && 'sedang diputar'].filter(Boolean).join(' · '))),
      song.cheers ? h('span.recap-cheers', { title: `${song.cheers} emote` }, String(song.cheers)) : null))),
  ];
}

export function recapText(recap) {
  const { songs, totalMs, dj } = recap;
  return [
    'Rekap Jam Malam',
    dj && `DJ malam ini: ${dj.name} (${dj.cheers} emote)`,
    ...awards(recap).map(([title, who, detail]) => `${title}: ${who} (${detail})`),
    '',
    `${songs.length} lagu, ${minutes(totalMs)}`,
    ...songs.map((song, i) => `${i + 1}. ${song.title} - ${song.artists.join(', ')} (${byline(song)})`),
  ].filter((line) => line !== null).join('\n');
}
