// Pemutar kaset demo: synth 8-bit kecil di atas Web Audio. Semua lagu orisinal.
// Nada ditulis per seperdelapan ketukan: 8 token per birama, "." = diam, "-" = ditahan.
import { demoSong } from './shared/demo-songs.js';

const SCORES = {
  'demo:bianglala': {
    A: { chords: 'C G Am F', lead: 'E5 G5 C6 - G5 E5 G5 - | D5 G5 B5 - A5 G5 D5 - | C5 E5 A5 - G5 E5 C5 - | F5 A5 C6 - A5 G5 F5 D5' },
    B: { chords: 'F G Em Am', lead: 'A5 - C6 A5 F5 - A5 - | B5 - D6 B5 G5 - B5 - | G5 - B5 G5 E5 - G5 - | A5 - - C6 B5 A5 G5 -' },
    form: 'aABABAAa', bass: 'loncat', drums: 'pop', arp: 0.05,
  },
  'demo:koplo-kilobyte': {
    A: { chords: 'Am Dm E Am', lead: 'A4 - C5 E5 - E5 F5 E5 | D5 - F5 A5 - A5 G5 F5 | E5 - G#5 B5 - B5 A5 G#5 | A5 - E5 C5 A4 - - .' },
    B: { chords: 'F G C E', lead: 'C6 - A5 - F5 A5 C6 - | B5 - G5 - D5 G5 B5 - | C6 B5 G5 E5 G5 - C6 - | B5 - G#5 - E5 F5 E5 -' },
    form: 'aAABAABAa', bass: 'dangdut', drums: 'koplo', arp: 0.035,
  },
  'demo:jedag-8bit': {
    A: { chords: 'Fm C# G# D#', lead: 'F5 . F5 G#5 . F5 C6 . | C#6 . C6 . G#5 . F5 . | G#5 . G#5 C6 . G#5 D#6 . | D#6 . C#6 . C6 . A#5 .' },
    B: { chords: 'Fm Fm C# D#', lead: 'F5 C6 F6 C6 F5 C6 G#5 C6 | F5 C6 F6 C6 G#6 F6 C6 G#5 | C#6 G#5 F5 G#5 C#6 G#5 F6 G#5 | D#6 A#5 G5 A#5 D#6 G6 A#6 -' },
    form: 'aABAABABa', bass: 'offbeat', drums: 'jedag', arp: 0.045,
  },
  'demo:palu-godam': {
    A: { chords: 'Em G D C', lead: 'E5 - G5 - A5 - G5 E5 | G5 - - D5 - - B4 - | A5 - F#5 - D5 - F#5 A5 | G5 - E5 - C5 D5 D#5 -' },
    B: { chords: 'C D Em Em', lead: 'G5 G5 . G5 E5 - C5 - | A5 A5 . A5 F#5 - D5 - | B5 - A5 - G5 - F#5 - | E5 - - - B5 - E6 -' },
    form: 'aAABAABABa', bass: 'gas', drums: 'rock', arp: 0, power: 0.06,
  },
  'demo:sepatu-roda': {
    A: { chords: 'Dm7 G Dm7 G', lead: 'D5 . F5 . A5 - G5 F5 | . G5 . F5 D5 - . . | D5 . F5 . A5 - C6 A5 | . G5 . A5 G5 F5 D5 -' },
    B: { chords: 'A# C Am7 Dm7', lead: 'F5 - D5 F5 A#5 - A5 - | G5 - E5 G5 C6 - A#5 - | A5 - G5 E5 C5 - E5 - | D5 - F5 A5 D6 - - .' },
    form: 'aABAABAa', bass: 'oktaf', drums: 'disko', arp: 0.05,
  },
  'demo:kopi-jam-dua': {
    A: { chords: 'Fmaj7 Em7 Dm7 Cmaj7', lead: 'A4 - - C5 E5 - - - | G4 - - B4 D5 - - - | F4 - A4 - C5 - A4 - | E4 - G4 - B4 - - -' },
    B: { chords: 'Am7 Dm7 G7 Cmaj7', lead: 'C5 - E5 - G5 - E5 - | D5 - - F5 A5 - - . | B4 - D5 - F5 - D5 B4 | C5 - - - - - . .' },
    form: 'aABAAa', bass: 'pelan', drums: 'lofi', arp: 0.045,
  },
  'demo:hujan-di-loket': {
    A: { chords: 'Am F C G', lead: 'E5 - - - C5 - D5 - | C5 - - - A4 - - - | G4 - C5 - E5 - D5 - | D5 - - - B4 - - -' },
    B: { chords: 'F G Em Am', lead: 'A5 - G5 - F5 - E5 - | D5 - - - G5 - - - | E5 - D5 - B4 - G4 - | A4 - - - - - . .' },
    form: 'aABAa', bass: 'pelan', drums: 'rintik', arp: 0.05,
  },
};

const DRUMS = { // 16 langkah per birama: k kick, s snare, h hat, o hat terbuka, d dung, t tak
  pop: ['k...k...k...k...', '....s.......s...', 'h.h.h.h.h.h.h.o.'],
  jedag: ['k...k...k...k...', '....s.......s..s', '..o...o...o...o.'],
  rock: ['k.....k.k.......', '....s.......s...', 'h.h.h.h.h.h.h.h.'],
  disko: ['k...k...k...k...', '....s.......s...', 'h.o.h.o.h.o.h.o.'],
  lofi: ['k......k..k.....', '....s.......s...', 'h.h.h.h.h.h.h.h.'],
  rintik: ['k.......k.......', '............s...', 'h...h...h...h...'],
  koplo: ['k.......k.....k.', 'd..td.t.d..td.tt', 'h.h.h.h.h.h.h.h.'],
};

const BASS = { // langkah: [interval semiton dari akar, panjang dalam langkah]
  loncat: { 0: [0, 3], 4: [12, 2], 6: [0, 2], 8: [0, 3], 12: [7, 2], 14: [12, 2] },
  dangdut: { 0: [0, 3], 3: [0, 2], 6: [7, 2], 8: [12, 3], 11: [7, 2], 14: [0, 2] },
  offbeat: { 2: [0, 2], 6: [0, 2], 10: [0, 2], 14: [12, 2] },
  gas: { 0: [0, 2], 2: [0, 2], 4: [0, 2], 6: [0, 2], 8: [0, 2], 10: [0, 2], 12: [0, 2], 14: [0, 2] },
  oktaf: { 0: [0, 2], 2: [12, 2], 4: [0, 2], 6: [12, 2], 8: [0, 2], 10: [12, 2], 12: [7, 2], 14: [12, 2] },
  pelan: { 0: [0, 7], 8: [7, 4], 12: [12, 4] },
};

const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHAPES = { '': [0, 4, 7], m: [0, 3, 7], m7: [0, 3, 7, 10], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11] };
const freq = (midi) => 440 * 2 ** ((midi - 69) / 12);

function parseNote(s) {
  const [, name, sharp, octave] = /^([A-G])(#?)(\d)$/.exec(s);
  return NAMES[name] + (sharp ? 1 : 0) + (Number(octave) + 1) * 12;
}
function parseChord(s) {
  const [, name, sharp, shape] = /^([A-G])(#?)(.*)$/.exec(s);
  return { root: NAMES[name] + (sharp ? 1 : 0), notes: SHAPES[shape] };
}

/** Partitur -> daftar bunyi per langkah (1/16). Huruf kecil di `form` = tanpa melodi. */
export function compile(id) {
  const score = SCORES[id];
  const { bars } = demoSong(id);
  const steps = Array.from({ length: bars * 16 }, () => []);
  for (let bar = 0; bar < bars; bar++) {
    const mark = score.form[Math.floor(bar / 4) % score.form.length];
    const part = score[mark.toUpperCase()];
    const chord = parseChord(part.chords.split(' ')[bar % 4]);
    const at = bar * 16;

    if (mark !== mark.toLowerCase()) {
      const tokens = part.lead.split('|')[bar % 4].trim().split(/\s+/);
      tokens.forEach((tok, i) => {
        if (tok === '.' || tok === '-') return;
        let len = 1;
        while (tokens[i + len] === '-') len++;
        steps[at + i * 2].push({ v: 'lead', f: freq(parseNote(tok)), len: len * 2 });
      });
    }
    for (const [step, [interval, len]] of Object.entries(BASS[score.bass])) {
      steps[at + Number(step)].push({ v: 'bass', f: freq(36 + chord.root + interval), len });
      if (score.power) for (const n of [12, 19]) steps[at + Number(step)].push({ v: 'power', f: freq(36 + chord.root + n), len, gain: score.power });
    }
    if (score.arp) {
      for (let i = 0; i < 16; i += 2) {
        const n = chord.notes[(i / 2) % chord.notes.length] + (i >= 8 ? 12 : 0);
        steps[at + i].push({ v: 'arp', f: freq(60 + chord.root + n), len: 2, gain: score.arp });
      }
    }
    DRUMS[score.drums].forEach((row) => [...row].forEach((hit, i) => hit !== '.' && steps[at + i].push({ v: hit })));
    if (bar % 8 === 7) for (const i of [12, 13, 14, 15]) steps[at + i].push({ v: 's' }); // isian drum
  }
  return steps;
}

export class ChipPlayer {
  constructor() {
    this.ctx = null;
    this.volume = 0.7;
    this.playing = null;
    this.scores = new Map();
  }

  ensure() {
    if (this.ctx) return;
    this.ctx = new AudioContext();
    this.ctx.onstatechange = () => this.onstate?.();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    const squash = this.ctx.createDynamicsCompressor();
    this.master.connect(squash).connect(this.ctx.destination);
    const len = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, len, len);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    // Gelombang pulse 25%, warna suara khas konsol lama.
    const n = 24;
    const real = new Float32Array(n);
    const imag = new Float32Array(n);
    for (let k = 1; k < n; k++) real[k] = (2 / (k * Math.PI)) * Math.sin(Math.PI * k * 0.25);
    this.pulse = this.ctx.createPeriodicWave(real, imag);
  }

  async unlock() {
    this.ensure();
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  get blocked() {
    return !this.ctx || this.ctx.state !== 'running';
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  position() {
    return this.playing ? (this.ctx.currentTime - this.playing.zero) * 1000 : null;
  }

  play(id, positionMs) {
    this.ensure();
    // Masih selaras? Biarkan, supaya pembaruan state tidak membuat lagu tersendat.
    if (this.playing?.id === id && Math.abs(this.position() - positionMs) < 90) return;
    this.pause();
    if (!this.scores.has(id)) this.scores.set(id, compile(id));
    const bus = this.ctx.createGain();
    bus.connect(this.master);
    const stepSec = 60 / demoSong(id).bpm / 4;
    const zero = this.ctx.currentTime - positionMs / 1000;
    this.playing = { id, bus, zero, stepSec, next: Math.max(0, Math.ceil(positionMs / 1000 / stepSec)), steps: this.scores.get(id) };
    this.timer = setInterval(() => this.schedule(), 60);
    // Jadwalkan jauh ke depan tepat sebelum browser memperlambat halaman yang tersembunyi.
    document.onvisibilitychange = () => this.schedule();
    this.schedule();
  }

  pause() {
    clearInterval(this.timer);
    if (!this.playing) return;
    const { bus } = this.playing;
    bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015);
    setTimeout(() => bus.disconnect(), 150);
    this.playing = null;
  }

  schedule() {
    const p = this.playing;
    if (!p) return;
    // Halaman tersembunyi hanya dibangunkan sekali per detik, jadi bekal nadanya harus lebih panjang.
    const until = this.ctx.currentTime + (document.hidden ? 2.5 : 0.25);
    while (p.next < p.steps.length && p.zero + p.next * p.stepSec < until) {
      const when = p.zero + p.next * p.stepSec;
      if (when > this.ctx.currentTime - 0.02) for (const hit of p.steps[p.next]) this.voice(hit, Math.max(when, this.ctx.currentTime), p);
      p.next++;
    }
  }

  voice({ v, f, len = 1, gain }, t, { bus, stepSec }) {
    const dur = len * stepSec;
    if (v === 'lead') this.tone(bus, t, f, dur * 0.92, 0.13, 'pulse', dur > 0.3);
    else if (v === 'arp') this.tone(bus, t, f, dur * 0.6, gain, 'square');
    else if (v === 'power') this.tone(bus, t, f, dur * 0.85, gain, 'sawtooth');
    else if (v === 'bass') this.tone(bus, t, f, dur * 0.9, 0.3, 'triangle');
    else if (v === 'k') this.drop(bus, t, 150, 42, 0.16, 0.6);
    else if (v === 'd') this.drop(bus, t, 210, 95, 0.14, 0.34);
    else if (v === 't') this.drop(bus, t, 620, 480, 0.05, 0.22);
    else if (v === 's') this.hiss(bus, t, 1800, 0.13, 0.24, 'bandpass');
    else if (v === 'h') this.hiss(bus, t, 7000, 0.035, 0.09, 'highpass');
    else if (v === 'o') this.hiss(bus, t, 6500, 0.13, 0.1, 'highpass');
  }

  tone(bus, t, f, dur, level, wave, vibrato = false) {
    const osc = this.ctx.createOscillator();
    if (wave === 'pulse') osc.setPeriodicWave(this.pulse);
    else osc.type = wave;
    osc.frequency.value = f;
    if (vibrato) {
      const lfo = this.ctx.createOscillator();
      const depth = this.ctx.createGain();
      lfo.frequency.value = 5.5;
      depth.gain.setValueAtTime(0, t);
      depth.gain.linearRampToValueAtTime(f * 0.008, t + 0.25);
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.006);
    g.gain.setTargetAtTime(level * 0.6, t + 0.02, 0.09);
    g.gain.setTargetAtTime(0, t + dur, 0.02);
    osc.connect(g).connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.15);
  }

  drop(bus, t, from, to, dur, level) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + dur * 0.6);
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  hiss(bus, t, f, dur, level, type) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = f;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(g).connect(bus);
    src.start(t, Math.random() * 0.5, dur + 0.02);
  }
}
