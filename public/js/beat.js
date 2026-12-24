// Mengukur tempo & energi dari potongan audio (dipakai untuk cuplikan 30 detik).
// Fungsi murni: jalan di browser maupun di Node (untuk tes).

const FRAME = 1024;
const HOP = 256;
const TARGET_RATE = 22050;
const CALM_ENERGY = 0.46;

function resample(input, from) {
  if (from <= TARGET_RATE * 1.05) return { data: input, rate: from };
  const ratio = from / TARGET_RATE;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    out[i] = sum / Math.max(1, end - start);
  }
  return { data: out, rate: TARGET_RATE };
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}

function onsetEnvelope(data, rate) {
  const frames = Math.floor((data.length - FRAME) / HOP);
  const bins = FRAME / 2;
  const win = Float32Array.from({ length: FRAME }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FRAME));
  const env = new Float32Array(Math.max(0, frames));
  let prev = new Float32Array(bins);
  const re = new Float32Array(FRAME);
  const im = new Float32Array(FRAME);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < FRAME; i++) {
      re[i] = data[f * HOP + i] * win[i];
      im[i] = 0;
    }
    fft(re, im);
    const mag = new Float32Array(bins);
    let flux = 0;
    for (let b = 1; b < bins; b++) {
      const m = Math.hypot(re[b], im[b]);
      mag[b] = Math.log1p(20 * m);
      const diff = mag[b] - prev[b];
      // Nada rendah (kick & bass) lebih menentukan ketukan daripada hi-hat.
      if (diff > 0) flux += diff * (b < 12 ? 3 : b < 60 ? 1.2 : 0.8);
    }
    env[f] = flux;
    prev = mag;
  }
  // Buang tren pelan supaya yang tersisa hanya hentakan.
  const fps = rate / HOP;
  const half = Math.round(fps * 0.4);
  const out = new Float32Array(env.length);
  let sum = 0;
  let count = 0;
  for (let i = -half; i < env.length; i++) {
    if (i + half < env.length) { sum += env[i + half]; count++; }
    if (i - half - 1 >= 0) { sum -= env[i - half - 1]; count--; }
    if (i >= 0) out[i] = Math.max(0, env[i] - sum / count);
  }
  return { raw: env, env: out, fps };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const mean = (arr) => arr.reduce((sum, v) => sum + v, 0) / arr.length;

/** @returns {{bpm:number, energy:number}|null} energy 0 (balada sunyi) sampai 1 (pesta). */
export function analyze(samples, sampleRate) {
  const { data, rate } = resample(samples, sampleRate);
  if (data.length < rate * 5) return null;
  const { raw, env, fps } = onsetEnvelope(data, rate);

  // Autokorelasi: seberapa mirip pola hentakan dengan dirinya sendiri setelah digeser.
  const maxLag = Math.ceil((60 / 50) * fps * 4) + 2;
  const ac = new Float32Array(maxLag);
  for (let lag = 1; lag < maxLag; lag++) {
    let s = 0;
    for (let i = 0; i + lag < env.length; i++) s += env[i] * env[i + lag];
    ac[lag] = s / (env.length - lag);
  }
  const at = (lag) => {
    const i = Math.floor(lag);
    return i + 1 < maxLag ? ac[i] + (ac[i + 1] - ac[i]) * (lag - i) : 0;
  };

  let best = { score: 0, bpm: 0 };
  for (let bpm = 60; bpm <= 185; bpm += 0.25) {
    const lag = (60 / bpm) * fps;
    const comb = at(lag) + 0.8 * at(lag * 2) + 0.4 * at(lag * 3) + 0.6 * at(lag * 4);
    // Prior lembut di sekitar 118 BPM untuk memilih antara tempo asli vs setengah/dua kalinya.
    const prior = Math.exp(-0.5 * (Math.log2(bpm / 118) / 0.75) ** 2);
    const score = comb * prior;
    if (score > best.score) best = { score, bpm };
  }
  if (!best.bpm) return null;

  // Energi = seberapa keras hentakannya x seberapa padat aransemennya. Volume saja menipu:
  // balada modern di-master sekeras lagu dance. Ambangnya dikalibrasi dari 21 lagu nyata.
  const sorted = Array.from(env).sort((a, b) => b - a);
  const peak = sorted[Math.floor(sorted.length * 0.03)];
  const punch = (clamp((mean(env) - 10) / 12, 0, 1) + clamp((peak - 80) / 120, 0, 1)) / 2;
  const density = clamp((mean(raw) - 70) / 45, 0, 1);
  const db = 20 * Math.log10(Math.sqrt(mean(data.map((v) => v * v))) + 1e-9);
  const loud = clamp((db + 26) / 18, 0, 1);
  const energy = 0.9 * Math.sqrt(punch * density) + 0.1 * loud;

  // Lagu kalem yang terbaca cepat hampir selalu tempo-ganda dari petikan/arpeggio-nya.
  const bpm = energy < CALM_ENERGY && best.bpm > 100 ? best.bpm / 2 : best.bpm;
  return { bpm: Math.round(bpm * 10) / 10, energy: Math.round(energy * 100) / 100 };
}
