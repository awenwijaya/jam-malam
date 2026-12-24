// Menggambar satu persona per piksel dari pose + penampilan. Hasilnya di-cache per gambar.
import { SKINS, HAIR_COLORS, CLOTHES } from './shared/look.js';
import { poseAt, stepsIn } from './moves.js';

export const W = 60;
export const H = 66;
export const OX = 30; // titik berdiri di dalam sprite
export const OY = 60;

const OUTLINE = '#1b1220';
const LEG = 11;
const TORSO = 9;
const ARM = 9;

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const pack = ([r, g, b]) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
const color = (h) => pack(hex(h));
const tint = (h, k) => pack(hex(h).map((v) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
const INK = color(OUTLINE);
const WHITE = color('#fff6e6');

class Pixels {
  constructor() {
    this.data = new Uint32Array(W * H);
  }
  set(x, y, c) {
    x = Math.round(x) + OX;
    y = Math.round(y) + OY;
    if (x >= 0 && x < W && y >= 0 && y < H) this.data[y * W + x] = c;
  }
  rect(x, y, w, h, c) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
  }
  /** Garis tebal: kuas w x h digeser dari a ke b. `shade` memberi sisi gelap di kanan. */
  limb(a, b, w, c, shade = c) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) * 1.5));
    for (let i = 0; i <= n; i++) {
      const x = Math.round(a[0] + ((b[0] - a[0]) * i) / n - w / 2);
      const y = Math.round(a[1] + ((b[1] - a[1]) * i) / n - w / 2);
      for (let j = 0; j < w; j++) for (let k = 0; k < w; k++) this.set(x + k, y + j, k === w - 1 && w > 2 ? shade : c);
    }
  }
  outline() {
    const src = this.data.slice();
    const filled = (x, y) => x >= 0 && x < W && y >= 0 && y < H && src[y * W + x] !== 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (src[y * W + x] === 0 && (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1))) {
          this.data[y * W + x] = INK;
        }
      }
    }
  }
}

/** Siku/lutut: titik tengah dua ruas sama panjang, ditekuk ke sisi `side` (-1 kiri, 1 kanan). */
function joint(a, b, length, side) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const d = Math.max(0.01, Math.hypot(dx, dy));
  const bend = Math.sqrt(Math.max(0, length ** 2 - Math.min(d, length) ** 2)) / 2;
  let nx = dy / d; // garis tegak lurus dari a ke b
  let ny = -dx / d;
  if (nx * side < 0 || (Math.abs(nx) < 0.2 && ny < 0)) {
    nx = -nx;
    ny = -ny;
  }
  return [(a[0] + b[0]) / 2 + nx * bend, (a[1] + b[1]) / 2 + ny * bend];
}

// ---------------------------------------------------------------------------
// Kepala. Peta 19 kolom, tengahnya kolom ke-9. Baris pertama = 4 piksel di atas kepala.
//   h rambut  d gelap  l terang  c kain  k kain gelap  w putih
// `back` = lapisan di belakang badan (rambut panjang dsb.), ikut mengayun.
// ---------------------------------------------------------------------------
const HEADS = [
  { // Cepak
    front: [
      '',
      '      hhhhhhh',
      '    hhhllhhhhhh',
      '   hhllhhhhhhhhh',
      '  hhhlhhhhhhhhhhh',
      '  hhhhhhhhhhhhhhh',
      '  hhhhdhhhhdhhhdh',
      '  hhd  dhh   dhhh',
      '  hd           dh',
      '  h             h',
    ],
  },
  { // Bob
    front: [
      '',
      '      hhhhhhh',
      '    hhhlllhhhhh',
      '   hhhllhhhhhhhh',
      '  hhhllhhhhhhhhhh',
      '  hhhhhhhhhhhhhhh',
      '  hhhhhhhhhhhhhhh',
      '  hhhdhhhdhhhdhhh',
      '  hhh         hhh',
      '  hhh         hhh',
      '  hhh         hhh',
      '  hhh         hhh',
      '  hhh         hhh',
      '  hhdh       hdhh',
      '   hhd       dhh',
    ],
  },
  { // Panjang
    front: [
      '',
      '      hhhhhhh',
      '    hhhhhllhhhh',
      '   hhhhhllhhhhhh',
      '  hhhhhllhhhhhhhh',
      '  hhhhhhhhhhhhhhh',
      '  hhhhhhd dhhhhhh',
      '  hhhhd     dhhhh',
      '  hhh         hhh',
      '  hh           hh',
      '  hh           hh',
      '  hh           hh',
    ],
    back: [
      '', '', '', '', '', '', '', '', '', '',
      '  hhhhhhhhhhhhhhh',
      '  hhhhhhhhhhhhhhh',
      '  hdhhhhhhhhhhhdh',
      '  hdhhhhhhhhhhhdh',
      '  hdhhhhhhhhhhhdh',
      '  hdhhhhhhhhhhhdh',
      '  hdhhhhhhhhhhhdh',
      '  hhdhhhhhhhhhdhh',
      '  hhdhhhhhhhhhdhh',
      '   hdhhhhhhhhhdh',
      '   hhdhh   hhdhh',
      '    hh       hh',
    ],
  },
  { // Kribo
    front: [
      '     hhhhhhhhh',
      '   hhhlhhhhlhhhh',
      '  hhlhhhhhhhhhlhh',
      ' hhhhhhdhhhdhhhhhh',
      'hhlhhhhhhhhhhhhhlhh',
      'hhhhhdhhhhhhhdhhhhh',
      'hhhhhhhhhhhhhhhhhhh',
      'hhhhdhdhhhdhhdhhhhh',
      'hhhh           hhhh',
      'hhh             hhh',
      ' hh             hh',
      ' hhh           hhh',
      '  hh           hh',
    ],
  },
  { // Kuncir
    front: [
      '',
      '      hhhhhhh',
      '    hhhlllhhhhh',
      '   hhhllhhhhhhhh',
      '  hhhlhhhhhhhhhhh',
      '  hhhhhhhhhhhhhhh',
      '  hhhhhhhhdhhhhhh',
      '  hhhhhhd   dhhhh',
      '  hhd         dhh',
      '  hh           hh',
      '  h             h',
    ],
    back: [
      '', '', '',
      'cc               cc',
      'hhh             hhh',
      'hhhh           hhhh',
      'hhhh           hhhh',
      'hdhh           hhdh',
      'hdh             hdh',
      'hdh             hdh',
      'hdh             hdh',
      ' hh             hh',
      ' h               h',
    ],
  },
  { // Jilbab
    front: [
      '',
      '      ccccccc',
      '    cccllcccccc',
      '   ccllccccccccc',
      '  cclccccccccccck',
      '  ccccccccccccccc',
      '  ccckkkkkkkkkccc',
      '  cck         kcc',
      '  cck         kcc',
      '  cc           cc',
      '  cc           cc',
      '  cc           cc',
      '  cck         kcc',
      '  cccc       cccc',
      '   cccckkkkkcccc',
      '    cccccccccckk',
      '   cclcccccccccck',
      '   ccclccccccccck',
      '    cccllccccckk',
      '      cccccckk',
      '        cckk',
    ],
  },
  { // Mohawk
    front: [
      '       ccccc',
      '       cclcc',
      '       cclcc',
      '       cclcc',
      '       cclcc',
      '   ddd cclcc ddd',
      '  dd   kcckk   dd',
      '  d     kck     d',
      '  d             d',
    ],
  },
  { // Peci
    front: [
      '',
      '    kccccccccck',
      '   cllcccccccccc',
      '   clccccccccccc',
      '   ccccccccccccc',
      '  kkkkkkkkkkkkkkk',
      '  hhhhhhhhhhhhhhh',
      '  hh           hh',
      '  h             h',
    ],
    cloth: '#2a2438',
  },
  { // Topi
    front: [
      '',
      '      ccccccc',
      '    ccllccccccc',
      '   ccllccccccccc',
      '  ccccccwwwwccccc',
      '  ccccccwwwwccccc',
      '  kkkkkkkkkkkkkkkkk',
      '  cccccccccccccccccc',
      '  hd           dh',
      '  hh           hh',
      '  h             h',
    ],
  },
];

const FACE = [
  '     sssssssss',
  '    sssssssssss',
  '   sssssssssssss',
  '   sssssssssssss',
  '   sssssssssssss',
  '   sssssssssssss',
  '  sssssssssssssss',
  '  sssssssssssssss',
  '   sssssssssssss',
  '   ssssssssssssS',
  '    sssssssssSS',
  '      SSSSSSS',
];

function stamp(px, map, x0, y0, palette, sway = 0) {
  map.forEach((row, j) => {
    const dx = sway ? Math.round((sway * j) / map.length) : 0;
    for (let i = 0; i < row.length; i++) {
      const c = palette[row[i]];
      if (c !== undefined) px.set(x0 + i - 9 + dx, y0 + j, c);
    }
  });
}

function palettes(look) {
  const hair = HAIR_COLORS[look.hair === 7 ? 0 : look.hairColor];
  const top = CLOTHES[look.topColor];
  const bottom = CLOTHES[look.bottomColor];
  const skin = SKINS[look.skin];
  // Kain kepala diberi warna yang serasi tapi tidak sama persis dengan baju.
  const cloth = HEADS[look.hair].cloth ?? (look.hair === 6 ? HAIR_COLORS[look.hairColor] : bottom);
  return {
    skin: color(skin), skinDark: tint(skin, -0.18), blush: tint('#f0786a', 0.1),
    top: color(top), topDark: tint(top, -0.26), topLight: tint(top, 0.35), topHex: top,
    bottom: color(bottom), bottomDark: tint(bottom, -0.28), bottomLight: tint(bottom, 0.3),
    shoe: look.bottomColor === 6 ? color('#e8dcc8') : color('#3a2f45'),
    head: {
      h: color(hair), d: tint(hair, -0.3), l: tint(hair, 0.25), c: color(cloth), k: tint(cloth, -0.25), w: WHITE,
      ...(look.hair === 5 || look.hair === 8 || look.hair === 7 || look.hair === 6 ? { l: tint(cloth, 0.25) } : {}),
    },
    face: { s: color(skin), S: tint(skin, -0.12) },
  };
}

// ---------------------------------------------------------------------------
function drawHead(px, look, pal, cx, top, pose, back) {
  const style = HEADS[look.hair];
  const behind = pose.face === 2;
  if (!behind) stamp(px, FACE, cx, top, pal.face);

  if (behind) {
    // Dari belakang yang terlihat hanya rambut/kain penuh.
    stamp(px, FACE.map((r) => r.replace(/s/g, look.hair === 5 ? 'c' : 'h').replace(/S/g, look.hair === 5 ? 'k' : 'd')), cx, top, pal.head);
    if (back) stamp(px, back, cx, top - 4, pal.head);
  } else {
    const turn = pose.face * 2;
    const eyeY = top + 6;
    const mouthX = cx + turn;
    for (const side of [-1, 1]) {
      // Saat menoleh, mata di sisi jauh merapat ke tengah supaya tidak keluar dari wajah.
      const ex = cx + turn + side * (side === pose.face ? 2 : 3) - (side < 0 ? 1 : 0);
      if (pose.eyes === '-') px.rect(ex, eyeY + 1, 2, 1, INK);
      else if (pose.eyes === '^') {
        px.set(ex - (side < 0 ? 1 : 0), eyeY + 1, INK);
        px.rect(ex, eyeY, side < 0 ? 1 : 2, 1, INK);
        px.set(ex + (side < 0 ? 1 : 2), eyeY + 1, INK);
      } else {
        px.rect(ex, eyeY - 1, 2, 3, INK);
        px.set(ex, eyeY - 1, WHITE);
      }
      if (look.acc !== 4) px.rect(ex + side, eyeY + 2, 2, 1, pal.blush);
    }
    if (pose.mouth === 'o') {
      px.rect(mouthX - 1, top + 9, 3, 2, color('#7a1f2b'));
      px.set(mouthX, top + 10, color('#f0786a'));
    } else if (pose.mouth === 'u') {
      px.set(mouthX - 2, top + 8, INK);
      px.rect(mouthX - 1, top + 9, 3, 1, INK);
      px.set(mouthX + 2, top + 8, INK);
    } else px.rect(mouthX - 1, top + 9, 2, 1, INK);

    if (look.acc === 1) {
      const frame = color('#d8553f');
      for (const side of [-1, 1]) {
        const x = cx + turn + side * (side === pose.face ? 2 : 3) - (side < 0 ? 2 : 1);
        px.rect(x, eyeY - 2, 4, 1, frame);
        px.rect(x, eyeY + 2, 4, 1, frame);
        px.rect(x - 1, eyeY - 1, 1, 3, frame);
        px.rect(x + 4, eyeY - 1, 1, 3, frame);
      }
    }
    if (look.acc === 2) {
      const bridge = cx + Math.sign(turn);
      for (const x of [bridge - 6, bridge + 2]) {
        px.rect(x, eyeY - 2, 5, 4, INK);
        px.rect(x + 1, eyeY + 2, 3, 1, INK);
        px.rect(x + 1, eyeY - 1, 2, 1, color('#7f86c9'));
      }
      px.rect(bridge - 1, eyeY - 1, 3, 1, INK);
    }
    if (look.acc === 4) {
      px.rect(mouthX - 3, top + 8, 7, 1, INK);
      px.set(mouthX, top + 8, pal.skinDark);
    }
  }
  const map = behind ? style.front.slice(0, 7) : style.front;
  stamp(px, map, cx, top - 4, pal.head);

  if (look.acc === 5 && !behind) {
    // Bunga di samping kepala; pada rambut kribo digeser ke luar supaya tidak tenggelam.
    const x = cx + (look.hair === 3 ? 7 : 6);
    const petal = color('#ff7fb0');
    px.rect(x - 1, top - 1, 3, 1, petal);
    px.rect(x - 2, top, 5, 1, petal);
    px.rect(x - 2, top + 1, 5, 1, petal);
    px.rect(x - 1, top + 2, 3, 1, petal);
    px.rect(x, top, 1, 2, color('#ffe14a'));
  }
  if (look.acc === 6) {
    const wool = color('#1fb8a6');
    const stripe = color('#fff1d6');
    for (let i = -5; i <= 5; i++) px.rect(cx + i, top + 12, 1, 3, (i + 5) % 4 === 3 ? stripe : wool);
    if (!behind) for (let j = 0; j < 7; j++) px.rect(cx + 2, top + 15 + j, 3, 1, j % 3 === 1 ? stripe : wool);
  }
  if (look.acc === 7) {
    const gold = color('#ffc83d');
    const y = top - (look.hair === 3 ? 6 : look.hair === 6 ? 5 : 4);
    px.rect(cx - 5, y, 11, 2, gold);
    px.rect(cx - 5, y + 2, 11, 1, tint('#ffc83d', -0.28));
    for (const i of [-5, 0, 5]) px.rect(cx + i, y - 3, 1, 3, gold);
    for (const i of [-4, -1, 1, 4]) px.rect(cx + i, y - 1, 1, 1, gold);
    for (const i of [-3, 0, 3]) px.set(cx + i, y + 1, color(i ? '#1fb8a6' : '#e8403a'));
  }
  if (look.acc === 3) {
    const cup = color('#ffc83d');
    const band = color('#2c2f4a');
    const wide = look.hair === 3 ? 10 : 8;
    for (let i = -wide + 1; i < wide; i++) px.set(cx + i, top - 4 - Math.round(Math.sqrt(Math.max(0, 1 - (i / wide) ** 2)) * 2) + 1, band);
    for (const x of [cx - wide, cx + wide - 1]) {
      px.rect(x, top - 2, 2, 5, band);
      px.rect(x - (x < cx ? 1 : 0), top + 3, 3, 6, cup);
      px.rect(x - (x < cx ? 1 : -2), top + 4, 1, 4, tint('#ffc83d', -0.25));
    }
  }
}

function drawTorso(px, look, pal, hip, chest, pose) {
  const rows = TORSO + 1;
  for (let j = 0; j < rows; j++) {
    const k = j / (rows - 1);
    const cx = Math.round(chest[0] + (hip[0] - chest[0]) * k);
    const y = Math.round(chest[1] + (hip[1] - chest[1]) * k);
    const half = j === 0 ? 3 : 4;
    for (let x = -half; x <= half; x++) {
      let c = x >= half - 1 ? pal.topDark : pal.top;
      const front = pose.face !== 2;
      if (look.top === 1 && j % 4 >= 2) c = x >= half - 1 ? tint('#fff1d6', -0.2) : color('#fff1d6');
      if (look.top === 2 && front && Math.abs(x) <= 1) c = color('#fff1d6');
      if (look.top === 2 && front && Math.abs(x) === 2) c = pal.topDark;
      if (look.top === 3 && (x + j * 2 + 40) % 5 === 0) c = pal.topLight;
      if (look.top === 3 && (x * 2 + j + 40) % 7 === 0) c = pal.topDark;
      if (look.top === 4 && Math.abs(x) === half) c = WHITE;
      if (look.top === 4 && front && j >= 3 && j <= 7 && (x === 0 || (j === 3 && x === -1))) c = WHITE;
      px.set(cx + x, y, c);
    }
  }
}

function drawLegs(px, look, pal, hip, feet) {
  const hips = [[hip[0] - 2, hip[1]], [hip[0] + 2, hip[1]]];
  const knees = feet.map((f, i) => joint(hips[i], f, LEG, i === 0 ? -1 : 1));
  const long = look.bottom === 0;
  feet.forEach((foot, i) => {
    const ankle = [foot[0], foot[1] - 1];
    px.limb(hips[i], knees[i], 4, look.bottom === 2 ? pal.skin : pal.bottom, look.bottom === 2 ? pal.skinDark : pal.bottomDark);
    px.limb(knees[i], ankle, 3, long ? pal.bottom : pal.skin, long ? pal.bottomDark : pal.skinDark);
    const out = i === 0 ? -3 : -1;
    px.rect(foot[0] + out, foot[1] - 2, 5, 2, pal.shoe);
    px.rect(foot[0] + out, foot[1], 5, 1, WHITE);
  });
  if (look.bottom >= 2) {
    // Rok/sarung: kain dari pinggul melebar mengikuti lutut (rok) atau betis (sarung).
    const t = look.bottom === 2 ? 0.95 : 1;
    const low = knees.map((k, i) => (look.bottom === 2 ? k : [(k[0] + feet[i][0]) / 2, (k[1] + feet[i][1]) / 2]));
    const y0 = hip[1] - 1;
    const y1 = Math.max(low[0][1], low[1][1]) * t + (1 - t) * y0;
    const x0 = Math.min(low[0][0], low[1][0]) - (look.bottom === 2 ? 4 : 2);
    const x1 = Math.max(low[0][0], low[1][0]) + (look.bottom === 2 ? 4 : 2);
    const n = Math.max(1, Math.round(y1 - y0));
    for (let j = 0; j <= n; j++) {
      const k = j / n;
      const a = Math.round(hip[0] - 4 + (x0 - hip[0] + 4) * k);
      const b = Math.round(hip[0] + 4 + (x1 - hip[0] - 4) * k);
      for (let x = a; x <= b; x++) {
        let c = x >= b - 1 ? pal.bottomDark : pal.bottom;
        if (look.bottom === 3 && ((x - a) % 4 === 1 || j % 4 === 2)) c = pal.bottomLight;
        if (look.bottom === 2 && j === n) c = pal.bottomDark;
        px.set(x, y0 + j, c);
      }
    }
  }
}

function drawArm(px, look, pal, shoulder, hand, side) {
  const elbow = joint(shoulder, hand, ARM, side);
  const sleeve = pal.topDark;
  const longSleeve = look.top === 2 || look.hair === 5;
  px.limb(shoulder, elbow, 3, sleeve);
  px.limb(elbow, hand, 2, longSleeve ? sleeve : pal.skin);
  px.rect(Math.round(hand[0]) - 1, Math.round(hand[1]) - 1, 3, 3, pal.skin);
  px.set(Math.round(hand[0]) + 1, Math.round(hand[1]) + 1, pal.skinDark);
}

function drawProp(px, look, prop, hands, chest) {
  const [left, right] = hands;
  if (prop === 'senter') {
    px.rect(right[0] - 1, right[1] - 5, 3, 5, color('#2c2f4a'));
    px.rect(right[0] - 1, right[1] - 6, 3, 2, color('#fffbe0'));
  } else if (prop === 'mic') {
    px.rect(right[0], right[1] - 1, 1, 4, color('#2c2f4a'));
    px.rect(right[0] - 1, right[1] - 4, 3, 3, color('#c9ccd6'));
    px.set(right[0] - 1, right[1] - 4, WHITE);
  } else if (prop === 'jempol') {
    for (const h of [left, right]) px.rect(h[0], h[1] - 4, 1, 3, color('#ffdcb8'));
  } else if (prop === 'gitar') {
    const body = [chest[0] + 1, chest[1] + 8];
    px.limb(body, [left[0] - 1, left[1] - 1], 2, color('#8a4a24'));
    const wood = color(look.topColor === 0 || look.topColor === 9 ? '#ffc83d' : '#e8403a');
    px.rect(body[0] - 4, body[1] - 3, 8, 6, wood);
    px.rect(body[0] - 5, body[1] - 1, 10, 3, wood);
    px.rect(body[0] - 1, body[1] - 1, 3, 2, color('#fff1d6'));
  }
}

export function drawFrame(look, pose) {
  const px = new Pixels();
  const pal = palettes(look);
  const lift = -pose.up;
  const hip = [pose.hip[0], -LEG - 1 + pose.hip[1] + lift];
  const chest = [pose.hip[0] * 0.4 + pose.lean, hip[1] - TORSO + Math.max(0, pose.hip[1] * 0.2)];
  const headX = Math.round(chest[0] + pose.head[0]);
  const headTop = Math.round(chest[1] - 12 + pose.head[1]);
  const shoulders = [[chest[0] - 5, chest[1] + 2], [chest[0] + 5, chest[1] + 2]];
  const hands = [pose.L, pose.R].map((h, i) => [Math.round(shoulders[i][0] + h[0]), Math.round(shoulders[i][1] + h[1])]);
  const feet = [pose.l, pose.r].map((f) => [f[0], f[1] - 1 + lift]);
  const back = HEADS[look.hair].back;
  const behind = pose.face === 2;
  const arms = () => hands.forEach((h, i) => drawArm(px, look, pal, shoulders[i], h, i === 0 ? -1 : 1));

  if (back && !behind) stamp(px, back, headX, headTop - 4, pal.head, -pose.hip[0] * 0.8 - pose.head[0]);
  if (behind) arms();
  drawLegs(px, look, pal, hip, feet);
  drawTorso(px, look, pal, hip, chest, pose);
  drawHead(px, look, pal, headX, headTop, pose, back);
  if (pose.prop === 'gitar') drawProp(px, look, 'gitar', hands, chest);
  if (!behind) arms();
  if (pose.prop && pose.prop !== 'gitar') drawProp(px, look, pose.prop, hands, chest);
  px.outline();
  return px;
}

/** Kumpulan gambar satu persona; dibuat saat dibutuhkan dan dipakai ulang. */
export class Sprite {
  constructor(look) {
    this.look = look;
    this.frames = new Map();
  }
  frame(moveId, step) {
    const total = stepsIn(moveId);
    const n = ((step % total) + total) % total;
    const key = `${moveId}:${n}`;
    let canvas = this.frames.get(key);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const px = drawFrame(this.look, poseAt(moveId, n));
      canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.data.buffer), W, H), 0, 0);
      this.frames.set(key, canvas);
    }
    return canvas;
  }
}

const PORTRAIT = { x: 19, y: 21, w: 22, h: 22 };

/** Potret kepala untuk karcis antrean & daftar peserta. */
export function portrait(look) {
  const canvas = document.createElement('canvas');
  canvas.width = PORTRAIT.w;
  canvas.height = PORTRAIT.h;
  canvas.getContext('2d').drawImage(new Sprite(look).frame('diam', 0), -PORTRAIT.x, -PORTRAIT.y);
  return canvas;
}
