// Metadata kaset demo. Nada-nadanya ada di chiptune.js; semuanya lagu orisinal untuk app ini.

export const DEMO_SONGS = [
  { id: 'demo:bianglala', title: 'Bianglala', bpm: 126, mood: 'pop', energy: 0.75, bars: 32 },
  { id: 'demo:koplo-kilobyte', title: 'Koplo Kilobyte', bpm: 138, mood: 'koplo', energy: 0.85, bars: 36 },
  { id: 'demo:jedag-8bit', title: 'Jedag 8-Bit', bpm: 132, mood: 'jedag', energy: 0.95, bars: 36 },
  { id: 'demo:palu-godam', title: 'Palu Godam', bpm: 152, mood: 'rock', energy: 0.9, bars: 40 },
  { id: 'demo:sepatu-roda', title: 'Sepatu Roda', bpm: 114, mood: 'disko', energy: 0.7, bars: 32 },
  { id: 'demo:kopi-jam-dua', title: 'Kopi Jam Dua', bpm: 82, mood: 'santai', energy: 0.4, bars: 24 },
  { id: 'demo:hujan-di-loket', title: 'Hujan di Loket', bpm: 68, mood: 'galau', energy: 0.2, bars: 20 },
].map((s) => ({ ...s, artist: 'Kaset demo', durationMs: Math.round((s.bars * 4 * 60000) / s.bpm) }));

export const demoSong = (id) => DEMO_SONGS.find((s) => s.id === id);
