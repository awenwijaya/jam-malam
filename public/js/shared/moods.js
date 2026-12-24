// Dipakai server dan browser: daftar vibes, batas tempo, dan cara genre + energi diterjemahkan.

export const MOODS = {
  santai: { label: 'Santai', moves: ['angguk', 'ayun', 'jentik'] },
  galau: { label: 'Galau', moves: ['senter', 'ayun', 'senter'] },
  pop: { label: 'Pop', moves: ['geser', 'lambai', 'tepuk', 'putar', 'poco'] },
  jedag: { label: 'Jedag-jedug', moves: ['loncat', 'tinju', 'lambai', 'lari', 'ombak'] },
  rock: { label: 'Rock', moves: ['headbang', 'gitar', 'tinju'] },
  hiphop: { label: 'Hip-hop', moves: ['bounce', 'lari', 'jentik', 'dab', 'robot'] },
  disko: { label: 'Disko', moves: ['malming', 'putar', 'geser', 'robot'] },
  koplo: { label: 'Koplo', moves: ['jempol', 'goyang', 'gergaji', 'poco'] },
};

export const MOOD_IDS = Object.keys(MOODS);
export const BPM_MIN = 45;
export const BPM_MAX = 200;
export const DEFAULT_VIBE = { mood: 'pop', bpm: 112, energy: 0.6, offsetMs: 0, source: 'tebakan' };

const GENRES = [
  [/dangdut|koplo|campursari/i, 'koplo'],
  [/metal|punk|hardcore|grunge|hard rock/i, 'rock'],
  [/hip.?hop|rap|trap|drill/i, 'hiphop'],
  [/disco|funk|soul|motown/i, 'disko'],
  [/dance|electronic|electro|house|techno|trance|edm|dubstep|jungle|drum/i, 'jedag'],
  [/lo.?fi|jazz|ambient|classical|new age|acoustic|easy listening|bossa/i, 'santai'],
  [/rock/i, 'rock'],
  [/r&b|reggae/i, 'santai'],
];

// Katalog publik sering melabeli musisi koplo sebagai "Pop", jadi dibantu nama & judul.
const KOPLO_HINT = /\b(koplo|dangdut|ndx a\.?k\.?a|denny caknan|via vallen|nella kharisma|happy asmara|guyon ?waton|ndarboy|didi kempot|rhoma irama|gilga sahid|yeni inka|niken salindry|farel prayoga|inul daratista|cita citata|ayu ting ting|elvy sukaesih|siti badriah|dewi persik|soimah|lagista|om adella|om sera|new pallapa|safira inema|shinta arsinta|esa risty|losskita|aftershine)\b/i;

const LIVELY_MOODS = new Set(['pop', 'jedag', 'hiphop', 'disko', 'rock']);

export function pickMood({ genre = '', artist = '', title = '', energy = null, bpm = null } = {}) {
  if (KOPLO_HINT.test(`${artist} ${title}`)) return 'koplo';
  const byGenre = GENRES.find(([re]) => re.test(genre))?.[1] ?? 'pop';
  if (energy === null) return byGenre;

  if (energy < 0.46 && LIVELY_MOODS.has(byGenre)) return byGenre === 'pop' || byGenre === 'rock' ? 'galau' : 'santai';
  if (byGenre === 'santai') return energy < 0.3 ? 'galau' : 'santai';
  if (byGenre === 'pop') {
    if (energy < 0.55) return 'santai';
    if (energy > 0.72 && bpm >= 122) return 'jedag';
  }
  return byGenre;
}

export const clampBpm = (bpm) => Math.min(BPM_MAX, Math.max(BPM_MIN, bpm));
