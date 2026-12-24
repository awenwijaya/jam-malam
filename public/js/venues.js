// Pemandangan tiap lokasi joget. Warna langit, lantai, dan efeknya tetap dari vibes lagu;
// yang ada di sini hanya bentuk di belakang panggung.
//   soil     [warna, kadar] tanah di sekitar lantai joget
//   sky      mengubah tiga warna langit dari vibes
//   stars, moon, bulbs   langit berbintang, bulan sabit, dan untaian lampu
//   swap     efek vibes yang tidak masuk akal di lokasi ini diganti
//   paint    bagian diam, digambar sekali: ({ px, line, disc, tent, w, h, ground, moon, scene, stops })
//   animate  bagian bergerak, tiap gambar: (stage, { t, beat, pulse, playing, scene })
import { hash } from './moves.js';

const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const css = (c) => `rgb(${c.map(Math.round)})`;
const INK = '#1b1220';
const WARM = '#ffc83d';

/** Deretan bangunan; tiap kotak lebarnya acak tapi selalu sama di semua browser. */
function skyline({ px, w, ground }, { seed, low, high, wide, color, windows }) {
  for (let x = -6, i = 0; x < w; i++) {
    const r = hash(`${seed}${i}`);
    const bw = wide + (r % wide);
    const bh = low + ((r >>> 5) % (high - low));
    px(x, ground - bh, bw, bh + 12, color);
    if (r % 4 === 0) px(x + Math.floor(bw / 2), ground - bh - 6, 1, 6, color);
    for (let wy = 3; wy < bh - 2; wy += 4) for (let wx = 2; wx < bw - 2; wx += 4) {
      if (hash(`${seed}${i}:${wx}:${wy}`) % 100 < windows) px(x + wx, ground - bh + wy, 2, 2, (r + wx + wy) % 5 ? WARM : '#fff1d6');
    }
    x += bw + ((r >>> 12) % 3);
  }
}

function pine(px, x, base, tall, color) {
  for (let y = 0; y < tall; y++) {
    const half = Math.floor(((y % 6) / 6) * 2 + (y / tall) * tall * 0.26);
    px(x - half, base - tall + y, half * 2 + 1, 1, color);
  }
  px(x, base, 1, 3, INK);
}

function palm({ px, line }, x, base, tall, lean) {
  let top = null;
  for (let y = 0; y <= tall; y++) {
    const cx = x + Math.round(lean * (y / tall) ** 1.8);
    px(cx - 1, base - y, y < tall * 0.4 ? 4 : 3, 1, y % 4 ? '#6b4326' : '#8a5a32');
    top = [cx, base - y];
  }
  const leaves = [[-20, 3], [-17, -6], [-9, -11], [2, -13], [12, -10], [19, -4], [20, 5], [-14, 10], [13, 12]];
  leaves.forEach(([dx, dy], i) => {
    const color = i % 2 ? '#2f7d4a' : '#4fa35a';
    let prev = top;
    for (let k = 1; k <= 8; k++) {
      const t = k / 8;
      const at = [top[0] + dx * t, top[1] + dy * t + t * t * 7];
      line(prev[0], prev[1], at[0], at[1], color);
      px(at[0], at[1] + 1, 1, 2 + (k % 2), color);
      prev = at;
    }
  });
  for (const [dx, dy] of [[-2, 1], [2, 2], [0, 3]]) px(top[0] + dx, top[1] + dy, 2, 2, '#4a2a1a');
}

const horizonOf = (stage) => stage.ground - 18;

export const VENUE_ART = {
  pasar: {
    soil: [[20, 16, 24], 0.55], stars: 1, moon: true, bulbs: true,
    paint(art) {
      const { px, tent, w, ground, stops } = art;
      const far = css(mix(stops[1], [8, 10, 20], 0.55));
      for (let x = -4, i = 0; x < w; i++) {
        const r = hash(`rumah${i}`);
        const bw = 12 + (r % 14);
        const bh = 7 + ((r >>> 5) % 15);
        px(x, ground - bh, bw, bh + 12, far);
        if (r % 3 === 0) for (let k = 0; k < bw / 2; k++) px(x + k, ground - bh - k / 2, bw - k * 2, 1, far);
        for (let k = 0; k < 3; k++) if ((r >>> (8 + k)) % 3 === 0) px(x + 3 + k * 4, ground - bh + 4, 2, 2, WARM);
        x += bw + ((r >>> 12) % 4);
      }
      tent(w * 0.83, ground + 8, 46, 34, '#e8403a', '#fff1d6');
      tent(w * 0.985, ground + 8, 34, 25, '#1fb8a6', '#fff1d6');
      tent(w * 0.02, ground + 8, 30, 22, WARM, '#fff1d6');
    },
    animate: (stage, { t, beat, playing }) => stage.ferris(t, beat, playing),
  },

  pantai: {
    soil: [[222, 184, 124], 0.62], stars: 0.8, moon: true, bulbs: true,
    paint(art) {
      const { px, w, ground, stops, moon } = art;
      const top = ground - 18;
      const deep = mix(stops[1], [18, 84, 124], 0.6);
      const near = mix(stops[2], [40, 150, 160], 0.6);
      for (let y = top; y < ground + 9; y++) px(0, y, w, 1, css(mix(deep, near, Math.floor(((y - top) / 27) * 5) / 5)));
      px(0, top, w, 1, css(mix(near, [255, 246, 230], 0.35)));
      const isle = css(mix(stops[1], [8, 14, 24], 0.5));
      for (let x = -18; x <= 18; x++) px(w * 0.27 + x, top - Math.sqrt(324 - x * x) * 0.36, 1, 8, isle);
      for (let x = -11; x <= 11; x++) px(w * 0.7 + x, top - Math.sqrt(121 - x * x) * 0.4, 1, 6, isle);
      // Pantulan bulan
      for (let y = top + 2; y < ground + 4; y += 2) { const r = hash(`pantul${y}`) % 5; px(moon - 4 + r, y, 8 - r, 1, 'rgba(255,241,214,.55)'); }
      // Payung dan papan selancar
      const ux = Math.round(w * 0.88);
      px(ux, ground - 12, 1, 24, '#fff1d6');
      for (let x = -11; x <= 11; x++) { const y = Math.round(Math.sqrt(121 - x * x) * 0.62); px(ux + x, ground - 11 - y, 1, y + 1, Math.floor((x + 11) / 4) % 2 ? '#fff1d6' : '#e8403a'); }
      const sx = Math.round(w * 0.16);
      for (let y = 0; y < 26; y++) { const half = Math.round(Math.sin((y / 25) * Math.PI) * 3); px(sx - half, ground - 13 + y, half * 2 + 1, 1, y % 9 === 4 ? '#fff1d6' : '#1fb8a6'); }
      palm(art, Math.round(w * 0.05), ground + 12, 46, 9);
      palm(art, Math.round(w * 0.965), ground + 12, 38, -8);
    },
    animate(stage, { t, scene }) {
      const { w, ground } = stage;
      const top = horizonOf(stage);
      const drift = stage.calm.matches ? 0 : t / 1000;
      // Perahu layar jauh
      const bx = ((w * 0.36 + drift * 1.5) % (w + 30)) - 15;
      stage.rect(bx - 5, top - 1, 11, 2, INK);
      for (let y = 0; y < 8; y++) stage.rect(bx, top - 9 + y, 1 + y / 1.6, 1, '#fff1d6');
      for (let row = 0; row < 5; row++) {
        const y = top + 3 + row * 4;
        for (let i = 0; i < w / 26; i++) {
          const r = hash(`ombak${row}:${i}`);
          const x = ((r % w) + Math.sin(drift * 0.8 + row + i) * (3 + row) + drift * (row % 2 ? 2 : -2) + w * 8) % w;
          stage.ctx.globalAlpha = 0.25 + ((r >>> 8) % 4) * 0.1;
          stage.rect(x, y, 4 + (r >>> 12) % 6 + row, 1, scene.light);
        }
      }
      stage.ctx.globalAlpha = 0.75;
      const reach = Math.round(Math.sin(drift * 0.9) * 1.5);
      for (let x = 0; x < w; x += 3) stage.rect(x, ground + 6 + reach + Math.round(Math.sin(x * 0.12 + drift)), 3, 1, '#fff6e6');
      stage.ctx.globalAlpha = 1;
    },
  },

  atap: {
    soil: [[66, 68, 84], 0.7], stars: 0.6, moon: true, bulbs: true,
    paint(art) {
      const { px, line, w, ground, stops } = art;
      skyline(art, { seed: 'jauh', low: 24, high: 56, wide: 11, color: css(mix(stops[1], [10, 12, 26], 0.35)), windows: 14 });
      skyline(art, { seed: 'dekat', low: 10, high: 36, wide: 13, color: css(mix(stops[0], [10, 10, 20], 0.5)), windows: 34 });
      // Tangki air
      const tx = Math.round(w * 0.1);
      for (const dx of [-8, 0, 8]) px(tx + dx, ground - 10, 1, 20, INK);
      line(tx - 8, ground + 4, tx + 8, ground - 8, INK);
      px(tx - 11, ground - 29, 23, 19, '#7a4a2c');
      for (let x = -11; x < 12; x += 4) px(tx + x, ground - 29, 1, 19, '#5a3420');
      px(tx - 11, ground - 24, 23, 1, INK);
      px(tx - 11, ground - 15, 23, 1, INK);
      for (let y = 0; y < 7; y++) px(tx - 12 + y * 1.8, ground - 30 - y, 25 - y * 3.6, 1, '#3f3346');
      // Antena dan mesin AC
      const ax = Math.round(w * 0.92);
      line(ax, ground - 44, ax - 6, ground + 8, '#8f94a8');
      line(ax, ground - 44, ax + 6, ground + 8, '#8f94a8');
      for (let y = 6; y < 50; y += 8) px(ax - y * 0.12, ground - 44 + y, y * 0.24 + 1, 1, '#8f94a8');
      const cx = Math.round(w * 0.8);
      px(cx - 1, ground - 9, 22, 18, INK);
      px(cx, ground - 8, 20, 16, '#a9b0c6');
      for (let y = 0; y < 5; y++) px(cx + 2, ground - 5 + y * 2, 10, 1, '#6f7488');
      px(cx + 14, ground - 5, 4, 9, '#6f7488');
      // Pagar
      px(0, ground + 1, w, 1, '#c9ccd6');
      px(0, ground + 5, w, 1, '#8f94a8');
      for (let x = 2; x < w; x += 10) px(x, ground + 1, 1, 9, '#c9ccd6');
    },
    animate(stage, { t, beat }) {
      const { w, ground } = stage;
      const tick = stage.calm.matches ? 0 : t;
      if (Math.floor(tick / 700) % 2 === 0) {
        stage.rect(w * 0.92 - 1, ground - 46, 3, 3, '#ff4a4a');
        stage.ctx.globalAlpha = 0.25;
        stage.rect(w * 0.92 - 3, ground - 48, 7, 7, '#ff4a4a');
        stage.ctx.globalAlpha = 1;
      }
      // Pesawat lewat
      const x = w + 20 - ((tick / 90) % (w + 200));
      stage.rect(x, 15, 8, 1, '#c9ccd6');
      stage.rect(x + 6, 13, 2, 2, '#c9ccd6');
      stage.rect(x + (Math.floor(tick / 400) % 2 ? 0 : 4), 16, 1, 1, '#ff5a7a');
      // Jendela yang ikut menyala mengikuti ketukan
      const n = Math.floor(stage.calm.matches ? 0 : beat);
      for (let i = 0; i < 12; i++) { const r = hash(`jendela${n}:${i}`); stage.rect(r % w, ground - 4 - ((r >>> 9) % 18), 2, 2, i % 3 ? WARM : '#5ff2ff'); }
    },
  },

  gunung: {
    soil: [[44, 78, 46], 0.62], stars: 1.8, moon: true, bulbs: true,
    paint(art) {
      const { px, w, ground, stops } = art;
      const peak = (cx, tall, wide, color, snow) => {
        for (let y = 0; y < tall; y++) {
          const rough = (hash(`lereng${cx}:${y}`) % 3) - 1;
          const half = Math.round((y / tall) * wide) + rough;
          px(cx - half, ground - tall + y, half * 2 + 1, 1, color);
          px(cx + Math.round(half * 0.25), ground - tall + y, Math.max(1, Math.round(half * 0.75)), 1, 'rgba(0,0,0,.16)');
          // Tepi bawah salju bergerigi: tiap kolom berhenti di ketinggian yang berbeda
          if (snow) for (let x = -half; x <= half; x++) {
            if (y < tall * 0.17 + (hash(`salju${cx}:${Math.floor((x + 99) / 2)}`) % 7)) px(cx + x, ground - tall + y, 1, 1, x > half * 0.25 ? '#c9d6e8' : '#fff6e6');
          }
        }
      };
      peak(Math.round(w * 0.2), 62, 66, css(mix(stops[1], [70, 84, 120], 0.55)), true);
      peak(Math.round(w * 0.86), 50, 60, css(mix(stops[1], [58, 70, 104], 0.55)), true);
      peak(Math.round(w * 0.5), 40, 90, css(mix(stops[1], [40, 54, 78], 0.6)), false);
      px(0, ground - 2, w, 12, css(mix(stops[1], [18, 40, 34], 0.7)));
      const [back, front] = [css(mix(stops[1], [16, 44, 40], 0.65)), css(mix(stops[0], [18, 58, 40], 0.7))];
      for (let x = 2, i = 0; x < w; i++) { const r = hash(`cemara${i}`); pine(px, x, ground + 3, 13 + (r % 9), back); x += 7 + (r >>> 6) % 6; }
      for (let x = -2, i = 0; x < w; i++) { const r = hash(`pinus${i}`); if (x < w * 0.3 || x > w * 0.72) pine(px, x, ground + 8, 20 + (r % 13), front); x += 15 + (r >>> 6) % 12; }
      // Tenda segitiga
      const camp = (cx, tall, a, b) => {
        for (let y = 0; y < tall; y++) { px(cx - y * 0.85, ground + 10 - tall + y, y * 1.7 + 1, 1, a); px(cx, ground + 10 - tall + y, y * 0.85 + 1, 1, b); }
        for (let y = 0; y < tall * 0.6; y++) px(cx - y * 0.3, ground + 10 - tall * 0.6 + y, y * 0.6 + 1, 1, INK);
      };
      camp(Math.round(w * 0.84), 24, '#e87f2f', '#b85a1c');
      camp(Math.round(w * 0.965), 18, '#1fb8a6', '#148073');
    },
    animate(stage, { t, beat, playing }) {
      const { w, ground } = stage;
      const x = Math.round(w * 0.12);
      const n = stage.calm.matches ? 0 : Math.floor(playing ? beat * 4 : t / 140);
      stage.ctx.globalAlpha = 0.14;
      stage.rect(x - 15, ground - 6, 31, 18, '#ff9a2e');
      stage.ctx.globalAlpha = 1;
      stage.rect(x - 7, ground + 8, 15, 2, '#5a3420');
      stage.rect(x - 5, ground + 6, 11, 2, '#7a4a2c');
      for (let i = -5; i <= 5; i++) {
        const tall = Math.max(1, 13 - Math.abs(i) * 2 + (hash(`api${n}:${i}`) % 5));
        stage.rect(x + i, ground + 6 - tall, 1, tall, '#e8403a');
        stage.rect(x + i, ground + 6 - tall * 0.65, 1, tall * 0.65, '#ff9a2e');
        if (Math.abs(i) < 3) stage.rect(x + i, ground + 6 - tall * 0.35, 1, tall * 0.35, '#fff1a6');
      }
      for (let i = 0; i < 5; i++) { const k = ((stage.calm.matches ? 0 : t / 1600) + i / 5) % 1; if (k < 0.85) stage.rect(x + Math.sin(k * 9 + i * 2) * 5, ground - 4 - k * 34, 1, 1, '#ffb04a'); }
      // Bintang jatuh sesekali
      const k = (t % 9000) / 700;
      if (k < 1 && !stage.calm.matches) stage.line(w * 0.62 - k * 60, 6 + k * 22, w * 0.62 - k * 60 + 9, 3 + k * 22, '#fff6e6');
    },
  },

  kelab: {
    soil: [[18, 12, 26], 0.75], stars: 0, moon: false, bulbs: false, swap: { hujan: 'kunang', umbul: 'konfeti' },
    sky: (stops) => [mix(stops[0], [16, 10, 24], 0.5), mix(stops[0], [30, 18, 40], 0.5), mix(stops[1], [40, 24, 52], 0.5)],
    paint({ px, line, w, ground, stops }) {
      // Dinding bata
      const seam = css(mix(stops[0], [0, 0, 0], 0.45));
      for (let y = 12; y < ground + 8; y += 5) {
        px(0, y, w, 1, seam);
        for (let x = (y / 5) % 2 < 1 ? 0 : 5; x < w; x += 10) px(x, y, 1, 5, seam);
      }
      // Rangka lampu di langit-langit
      px(0, 0, w, 12, '#0d0912');
      px(0, 2, w, 1, '#6f7488');
      px(0, 9, w, 1, '#6f7488');
      for (let x = 0; x < w; x += 8) line(x, 9, x + 4, 2, '#4d465c'), line(x + 4, 2, x + 8, 9, '#4d465c');
      for (let x = 14; x < w; x += 34) { px(x - 2, 10, 5, 5, '#2f2a3a'); px(x - 1, 14, 3, 1, '#fff1d6'); }
      // Meja bar di kanan
      const bx = Math.round(w * 0.86);
      px(bx, ground - 9, w - bx, 3, '#b87a45');
      px(bx + 2, ground - 6, w - bx, 15, '#4a2a2a');
      for (let i = 0; i < 6; i++) px(bx + 5 + i * 6, ground - 15 + (i % 2), 2, 6 - (i % 2), ['#1fb8a6', '#e8403a', WARM, '#6fae3c'][i % 4]);
    },
    animate(stage, { t, beat, pulse, playing, scene }) {
      const { w, ground, cx, deck } = stage;
      const n = Math.floor(stage.calm.matches ? 0 : beat * 2);
      // Layar equalizer di kiri dan kanan panggung
      const from = Math.round(cx + deck.w / 2 + 30);
      const columns = Math.min(9, Math.floor((w - from - 6) / 6));
      for (const side of [-1, 1]) for (let i = 0; i < columns; i++) {
        const x = side > 0 ? from + i * 6 : w - from - i * 6 - 5;
        const level = playing ? 1 + Math.round((hash(`eq${n}:${i}`) % 9) * (0.45 + pulse * 0.55)) : 1;
        for (let k = 0; k < 10; k++) stage.rect(x, ground - 14 - k * 4, 5, 3, k < level ? (k > 7 ? '#ff5a7a' : k > 5 ? WARM : scene.tiles[i % 3]) : 'rgba(255,255,255,.05)');
      }
      // Neon not balok
      const lit = !playing || pulse > 0.4;
      const color = lit ? '#ff5ad0' : '#7a2f68';
      const x = Math.round(w * 0.06);
      const y = Math.round(ground * 0.3);
      if (lit) { stage.ctx.globalAlpha = 0.14; stage.rect(x - 6, y - 5, 26, 29, '#ff5ad0'); stage.ctx.globalAlpha = 1; }
      stage.rect(x + 3, y, 2, 15, color);
      stage.rect(x + 13, y - 2, 2, 15, color);
      stage.rect(x + 3, y - 1, 12, 3, color);
      stage.rect(x - 1, y + 13, 6, 4, color);
      stage.rect(x + 9, y + 11, 6, 4, color);
    },
  },

  angkasa: {
    soil: [[122, 118, 138], 0.72], stars: 4, moon: false, bulbs: false, swap: { hujan: 'kunang', kunang: 'kunang' },
    sky: (stops) => [mix(stops[0], [4, 4, 14], 0.75), mix(stops[1], [8, 8, 24], 0.65), mix(stops[2], [18, 14, 44], 0.6)],
    paint({ px, disc, w, ground }) {
      // Planet bercincin
      const [sx, sy] = [Math.round(w * 0.16), Math.round(ground * 0.4)];
      const ring = (front) => { for (let x = -27; x <= 27; x++) { const y = Math.sqrt(1 - (x / 27) ** 2) * 6; for (const s of [0, 2]) if (Math.abs(x) > 17 || front) px(sx + x, sy + (front ? y - s * 0.6 : -y + s * 0.6) - x * 0.16, 1, 1, s ? '#fff1d6' : '#c98a1b'); } };
      ring(false);
      disc(sx, sy, 15, (x, y) => (['#e8a04a', '#d9803a', '#f2c078', '#c86a34'][Math.floor((y + 15 + Math.sin(x / 4)) / 5) % 4]), 0.3);
      ring(true);
      // Bumi
      const [ex, ey] = [Math.round(w * 0.86), Math.round(ground * 0.27)];
      disc(ex, ey, 11, (x, y) => (hash(`benua${Math.floor((x + 20) / 4)}:${Math.floor((y + 20) / 3)}`) % 5 < 2 ? '#5fae5a' : '#3d7fd6'), 0.35);
      for (const [dx, dy, len] of [[-7, -4, 7], [0, 2, 8], [-5, 6, 6]]) px(ex + dx, ey + dy, len, 1, '#fff6e6');
      // Bukit kawah
      for (let x = 0; x < w; x++) { const y = 4 + Math.sin(x / 17) * 3 + Math.sin(x / 7 + 2) * 1.5; px(x, ground - y, 1, y + 10, '#5d5a70'); px(x, ground - y, 1, 1, '#a9a5bd'); }
      for (let i = 0; i < w / 40; i++) { const x = hash(`kawah${i}`) % w; px(x, ground + 2, 9, 2, '#403d52'); px(x + 1, ground + 4, 7, 1, '#8b87a0'); }
      // Kubah markas dan roket
      const kx = Math.round(w * 0.1);
      for (let x = -14; x <= 14; x++) { const y = Math.sqrt(196 - x * x) * 0.8; px(kx + x, ground + 6 - y, 1, y + 3, x < 3 ? '#c9d6e8' : '#8f9ab8'); }
      for (const dx of [-9, -2, 5]) px(kx + dx, ground - 1, 4, 3, WARM);
      const rx = Math.round(w * 0.93);
      for (let y = 0; y < 34; y++) { const half = y < 12 ? Math.sqrt(y / 12) * 5 : 5; px(rx - half, ground - 26 + y, half * 2 + 1, 1, y < 9 ? '#e8403a' : '#fff1d6'); px(rx + half * 0.4, ground - 26 + y, half * 0.6 + 1, 1, 'rgba(0,0,0,.18)'); }
      px(rx - 1, ground - 11, 3, 3, '#3d7fd6');
      for (let y = 0; y < 9; y++) { px(rx - 6 - y * 0.6, ground + y, 2 + y * 0.6, 1, '#e8403a'); px(rx + 6, ground + y, 1 + y * 0.6, 1, '#a3262a'); }
    },
    animate(stage, { t, playing, pulse }) {
      const { w, ground, ctx } = stage;
      const time = stage.calm.matches ? 0 : t;
      for (let i = 0; i < 14; i++) { const r = hash(`kelip${i}`); if ((Math.floor(time / 350) + i) % 7 === 0) { const [x, y] = [r % w, (r >>> 10) % Math.round(ground * 0.8)]; stage.rect(x - 1, y, 3, 1, '#fff6e6'); stage.rect(x, y - 1, 1, 3, '#fff6e6'); } }
      // Piring terbang yang ikut mengangguk
      const x = Math.round(w * 0.74 + Math.sin(time / 2600) * w * 0.05);
      const y = Math.round(ground * 0.5 + Math.sin(time / 900) * 3 + (playing ? pulse * 2 : 0));
      if (playing) { ctx.globalAlpha = 0.1 + pulse * 0.12; for (let k = 0; k < ground - y; k++) stage.rect(x - 4 - k * 0.3, y + 5 + k, 9 + k * 0.6, 1, '#6dff9c'); ctx.globalAlpha = 1; }
      stage.rect(x - 4, y - 5, 9, 4, '#5ff2ff');
      stage.rect(x - 10, y - 1, 21, 3, '#c9ccd6');
      stage.rect(x - 7, y + 2, 15, 2, '#6f7488');
      for (let i = 0; i < 4; i++) stage.rect(x - 8 + i * 5, y, 2, 1, (Math.floor(time / 200) + i) % 2 ? '#ff5a7a' : WARM);
    },
  },
};
