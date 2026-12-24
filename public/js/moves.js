// Koreografi. Tiap gerakan = beberapa pose kunci dalam satuan ketukan.
//
// Koordinat pose (piksel, y ke bawah):
//   L/R   posisi tangan kiri/kanan (sisi layar) relatif ke bahu
//   l/r   posisi kaki kiri/kanan relatif ke titik berdiri
//   hip   geseran pinggul, lean = geseran bahu, head = geseran kepala, up = tinggi lompatan
//   face  -1 kiri, 0 depan, 1 kanan, 2 belakang

const BASE = {
  L: [-2, 8], R: [2, 8], l: [-3, 0], r: [3, 0], hip: [0, 0], lean: 0, head: [0, 0], up: 0, face: 0, eyes: 'o', mouth: '-', prop: null,
};

const P = (o) => ({ ...BASE, ...o });
const flipX = ([x, y]) => [-x, y];

export function mirror(p) {
  return {
    ...p, L: flipX(p.R), R: flipX(p.L), l: flipX(p.r), r: flipX(p.l), hip: flipX(p.hip), head: flipX(p.head),
    lean: -p.lean, face: Math.abs(p.face) === 1 ? -p.face : p.face,
  };
}

/** Langkah kaki ke satu arah: setengah kedua menukar kaki & tangan tanpa membalik badan. */
const stride = (len, keys) => ({
  len: len * 2,
  keys: [...keys, ...keys.map(([t, p]) => [t + len, { ...p, l: p.r, r: p.l, L: p.R, R: p.L }])],
});

/** Setengah pertama ditulis tangan, setengah kedua cerminannya. */
const both = (len, keys) => ({ len: len * 2, keys: [...keys, ...keys.map(([t, p]) => [t + len, mirror(p)])] });

export const MOVES = {
  diam: {
    name: 'Diam', len: 4, keys: [
      [0, P({})],
      [2, P({ hip: [0, 1], head: [0, 1] })],
    ],
  },
  jalan: {
    name: 'Jalan', ...stride(1, [
      [0, P({ l: [-5, 0], r: [4, 0], L: [4, 6], R: [-3, 7], hip: [0, 1], face: 1 })],
      [0.5, P({ l: [0, 0], r: [0, -3], L: [1, 8], R: [0, 8], face: 1 })],
    ]),
  },

  // Santai
  angguk: {
    name: 'Angguk-angguk', ...both(2, [
      [0, P({ L: [-1, 6], R: [1, 6], hip: [0, 1], head: [1, 2], lean: 1 })],
      [0.5, P({ L: [-1, 6], R: [1, 6], lean: 1 })],
      [1, P({ L: [-1, 6], R: [1, 6], hip: [0, 1], head: [1, 2], lean: 1, eyes: '-' })],
      [1.5, P({ L: [-1, 6], R: [1, 6] })],
    ]),
  },
  ayun: {
    name: 'Ayun badan', ...both(2, [
      [0, P({ hip: [-3, 1], lean: -2, head: [-1, 0], L: [-5, 6], R: [-1, 7], l: [-5, 0], r: [4, 0], eyes: '-', mouth: 'u' })],
      [1, P({ hip: [0, 0], L: [-4, 7], R: [3, 7], l: [-4, 0], r: [4, 0], eyes: '-', mouth: 'u' })],
    ]),
  },
  jentik: {
    name: 'Jentik jari', ...both(1, [
      [0, P({ R: [6, -3], L: [-4, 5], hip: [2, 1], lean: 1, head: [0, 1], face: 1, mouth: 'u' })],
      [0.5, P({ R: [4, 0], L: [-4, 4], hip: [0, 0] })],
    ]),
  },

  // Galau
  senter: {
    name: 'Lambai senter', len: 4, keys: [
      [0, P({ R: [-1, -15], lean: -2, hip: [-1, 0], head: [-1, 0], eyes: '-', prop: 'senter' })],
      [1, P({ R: [4, -15], hip: [0, 1], eyes: '-', prop: 'senter' })],
      [2, P({ R: [9, -13], lean: 2, hip: [1, 0], head: [1, 0], eyes: '-', mouth: 'o', prop: 'senter' })],
      [3, P({ R: [4, -15], hip: [0, 1], eyes: '-', prop: 'senter' })],
    ],
  },

  // Pop
  geser: {
    name: 'Geser tepuk', ...both(1, [
      [0, P({ hip: [-4, 1], l: [-8, 0], r: [1, 0], L: [-7, 0], R: [6, 1], lean: -1, eyes: '^', mouth: 'u' })],
      [0.5, P({ hip: [-4, 0], l: [-7, 0], r: [-3, -2], L: [3, 2], R: [-3, 2], eyes: '^', mouth: 'u' })],
    ]),
  },
  lambai: {
    name: 'Tangan di atas', ...both(1, [
      [0, P({ L: [-9, -11], R: [2, -15], lean: -2, hip: [2, 1], head: [-1, 0], eyes: '^', mouth: 'o' })],
      [0.5, P({ L: [-6, -14], R: [6, -14], up: 1, eyes: '^', mouth: 'o' })],
    ]),
  },
  tepuk: {
    name: 'Tepuk tangan', ...both(1, [
      [0, P({ L: [3, 1], R: [-3, 1], hip: [1, 2], l: [-4, 0], r: [4, 0], eyes: '^', mouth: 'o' })],
      [0.5, P({ L: [-7, -5], R: [7, -5], hip: [0, 0], l: [-4, 0], r: [4, 0], eyes: '^', mouth: 'u' })],
    ]),
  },

  // Jedag-jedug
  loncat: {
    name: 'Loncat-loncat', len: 1, keys: [
      [0, P({ hip: [0, 3], head: [0, 1], L: [-6, 1], R: [6, 1], l: [-4, 0], r: [4, 0], eyes: '^', mouth: 'o' })],
      [0.25, P({ up: 5, L: [-8, -10], R: [8, -10], l: [-3, 0], r: [3, 0], eyes: '^', mouth: 'o' })],
      [0.5, P({ up: 8, L: [-7, -14], R: [7, -14], l: [-4, -3], r: [4, -3], eyes: '^', mouth: 'o' })],
      [0.75, P({ up: 3, L: [-9, -7], R: [9, -7], l: [-3, 0], r: [3, 0], eyes: '^', mouth: 'o' })],
    ],
  },
  tinju: {
    name: 'Tinju langit', ...both(4, [0, 1, 2, 3].flatMap((b) => [
      [b, P({ R: [6, -15], L: [-5, 3], hip: [1, 0], up: 1, lean: 1, head: [0, -1], l: [-5, 0], r: [4, 0], mouth: 'o' })],
      [b + 0.5, P({ R: [7, -5], L: [-5, 4], hip: [0, 2], l: [-5, 0], r: [4, 0], mouth: '-' })],
    ])),
  },
  lari: {
    name: 'Running man', ...stride(1, [
      [0, P({ l: [-6, -5], r: [3, 0], L: [5, 1], R: [-3, 5], hip: [0, 2], lean: 1, face: 1, mouth: 'u' })],
      [0.5, P({ l: [-2, 0], r: [-3, 0], L: [-3, 5], R: [4, 1], hip: [0, 0], face: 1, mouth: 'u' })],
    ]),
  },

  // Rock
  headbang: {
    name: 'Headbang', len: 1, keys: [
      [0, P({ head: [0, 5], lean: 0, hip: [0, 2], L: [-5, 5], R: [5, 5], l: [-6, 0], r: [6, 0], eyes: '-', mouth: 'o' })],
      [0.5, P({ head: [0, -2], hip: [0, 1], L: [-6, 3], R: [6, 3], l: [-6, 0], r: [6, 0], eyes: '-', mouth: 'o' })],
    ],
  },
  gitar: {
    name: 'Gitar angin', len: 4, keys: [
      [0, P({ L: [-6, 1], R: [-3, 6], lean: -2, hip: [1, 2], l: [-6, 0], r: [5, 0], head: [-1, 2], eyes: '-', mouth: 'o', prop: 'gitar' })],
      [0.5, P({ L: [-7, 0], R: [-2, 3], lean: -2, hip: [1, 1], l: [-6, 0], r: [5, 0], head: [-1, 0], eyes: '-', mouth: 'o', prop: 'gitar' })],
      [1, P({ L: [-6, 1], R: [-3, 6], lean: -2, hip: [1, 2], l: [-6, 0], r: [5, 0], head: [-1, 2], eyes: '-', mouth: 'o', prop: 'gitar' })],
      [1.5, P({ L: [-7, 0], R: [-2, 3], lean: -2, hip: [1, 1], l: [-6, 0], r: [5, 0], head: [-1, 0], eyes: '-', mouth: 'o', prop: 'gitar' })],
      [2, P({ L: [-7, -3], R: [-3, 6], lean: 2, hip: [-1, 1], l: [-4, 0], r: [8, -4], head: [2, -1], eyes: '^', mouth: 'o', prop: 'gitar' })],
      [2.5, P({ L: [-7, -4], R: [-2, 3], lean: 2, hip: [-1, 0], l: [-4, 0], r: [9, -6], head: [2, -1], eyes: '^', mouth: 'o', prop: 'gitar' })],
      [3, P({ L: [-7, -3], R: [-3, 6], lean: 2, hip: [-1, 1], l: [-4, 0], r: [6, 0], head: [1, 1], eyes: '^', mouth: 'o', prop: 'gitar' })],
      [3.5, P({ L: [-7, 0], R: [-2, 3], lean: 0, hip: [0, 1], l: [-5, 0], r: [5, 0], eyes: '-', mouth: 'o', prop: 'gitar' })],
    ],
  },

  // Hip-hop
  bounce: {
    name: 'Bounce', ...both(2, [
      [0, P({ R: [5, 5], L: [-3, 6], hip: [1, 3], lean: 2, head: [1, 1], l: [-5, 0], r: [5, 0], face: 1 })],
      [0.5, P({ R: [6, 0], L: [-4, 5], hip: [0, 1], lean: 1, l: [-5, 0], r: [5, 0], face: 1 })],
      [1, P({ R: [5, 5], L: [-3, 6], hip: [1, 3], lean: 2, head: [1, 1], l: [-5, 0], r: [5, 0], face: 1, mouth: 'u' })],
      [1.5, P({ R: [6, 0], L: [-4, 4], hip: [0, 0], l: [-5, 0], r: [5, 0] })],
    ]),
  },

  // Disko
  malming: {
    name: 'Malam minggu', ...both(4, [0, 2].flatMap((b) => [
      [b, P({ R: [11, -11], L: [-3, 4], hip: [-3, 1], lean: 0, l: [-6, 0], r: [5, 0], face: 1, head: [0, -1], mouth: 'u' })],
      [b + 0.75, P({ R: [11, -11], L: [-3, 4], hip: [-2, 0], l: [-6, 0], r: [5, 0], face: 1, mouth: 'u' })],
      [b + 1, P({ R: [-7, 6], L: [-3, 4], hip: [2, 2], lean: -1, l: [-6, 0], r: [5, 0], face: -1 })],
      [b + 1.75, P({ R: [-6, 6], L: [-3, 4], hip: [2, 1], l: [-6, 0], r: [5, 0], face: -1 })],
    ])),
  },
  putar: {
    name: 'Muter', len: 4, keys: [
      [0, P({ L: [-8, 1], R: [8, 1], hip: [0, 1], face: 0, eyes: '^', mouth: 'o' })],
      [0.5, P({ L: [-4, 1], R: [3, 2], l: [-1, 0], r: [1, 0], up: 1, face: 1, eyes: '^', mouth: 'o' })],
      [1, P({ L: [-8, 0], R: [8, 0], l: [-2, 0], r: [2, 0], up: 1, face: 2 })],
      [1.5, P({ L: [-3, 2], R: [4, 1], l: [-1, 0], r: [1, 0], up: 1, face: -1, eyes: '^', mouth: 'o' })],
      [2, P({ L: [-9, -11], R: [9, -11], l: [-5, 0], r: [5, 0], hip: [0, 2], face: 0, eyes: '^', mouth: 'o' })],
      [2.5, P({ L: [-9, -11], R: [9, -11], l: [-5, 0], r: [5, 0], face: 0, eyes: '^', mouth: 'u' })],
      [3, P({ L: [-4, 3], R: [4, 3], hip: [2, 2], l: [-5, 0], r: [5, 0], face: 0, eyes: '^', mouth: 'u' })],
      [3.5, P({ L: [-5, 3], R: [5, 3], hip: [-1, 1], l: [-4, 0], r: [4, 0], face: 0 })],
    ],
  },

  // Koplo
  jempol: {
    name: 'Goyang jempol', ...both(1, [
      [0, P({ L: [-4, 1], R: [4, -3], hip: [-3, 2], lean: 1, head: [1, 0], l: [-4, 0], r: [4, 0], eyes: '^', mouth: 'u', prop: 'jempol' })],
      [0.5, P({ L: [-4, -1], R: [4, -1], hip: [0, 1], l: [-4, 0], r: [4, 0], eyes: '^', mouth: 'u', prop: 'jempol' })],
    ]),
  },
  goyang: {
    name: 'Goyang pinggul', ...both(4, [0, 2].flatMap((b) => [
      [b, P({ R: [6, -14], L: [-3, 5], hip: [-4, 1], lean: 1, head: [1, 0], l: [-4, 0], r: [4, 0], eyes: '-', mouth: 'u' })],
      [b + 0.5, P({ R: [9, -11], L: [-3, 5], hip: [0, 3], head: [0, 0], l: [-4, 0], r: [4, 0], eyes: '-', mouth: 'u' })],
      [b + 1, P({ R: [6, -14], L: [-3, 5], hip: [4, 1], lean: -1, head: [-1, 0], l: [-4, 0], r: [4, 0], eyes: '^', mouth: 'u' })],
      [b + 1.5, P({ R: [5, -14], L: [-3, 5], hip: [0, 0], head: [0, 0], l: [-4, 0], r: [4, 0], eyes: '^', mouth: 'u' })],
    ])),
  },
  gergaji: {
    name: 'Goyang gergaji', ...both(1, [
      [0, P({ L: [-1, 5], R: [-6, 5], hip: [3, 3], lean: -3, head: [-1, 1], l: [-5, 0], r: [5, 0], eyes: '^', mouth: 'o' })],
      [0.5, P({ L: [2, 3], R: [-2, 3], hip: [0, 1], l: [-5, 0], r: [5, 0], eyes: '^', mouth: 'o' })],
    ]),
  },

  // Joget rame-rame
  poco: {
    name: 'Poco-poco', ...both(4, [
      [0, P({ l: [-1, 0], r: [8, 0], hip: [4, 1], L: [-3, 3], R: [6, 2], face: 1, eyes: '^', mouth: 'u' })],
      [0.5, P({ l: [3, -2], r: [7, 0], hip: [5, 0], L: [-1, 1], R: [3, 0], face: 1, eyes: '^', mouth: 'u' })],
      [1, P({ l: [4, 0], r: [8, 0], hip: [5, 2], L: [-4, 4], R: [4, 4], eyes: '^', mouth: 'o' })],
      [2, P({ l: [-2, 0], r: [3, 0], hip: [0, 1], L: [-6, 2], R: [3, 3], face: -1, eyes: '^', mouth: 'u' })],
      [3, P({ l: [-3, 0], r: [6, -5], hip: [-2, 0], lean: -1, L: [-7, -4], R: [6, -1], eyes: '^', mouth: 'o' })],
      [3.5, P({ l: [-3, 0], r: [3, 0], hip: [0, 1], L: [-3, 1], R: [3, 1], eyes: '^', mouth: 'u' })],
    ]),
  },
  ombak: {
    name: 'Ombak', len: 4, keys: [
      [0, P({ L: [-4, 6], R: [4, 6], hip: [0, 3], head: [0, 1], l: [-4, 0], r: [4, 0], mouth: 'u' })],
      [1, P({ L: [-7, -9], R: [7, -9], hip: [0, 0], up: 1, eyes: '^', mouth: 'o' })],
      [1.5, P({ L: [-5, -15], R: [5, -15], up: 4, l: [-3, 0], r: [3, 0], eyes: '^', mouth: 'o' })],
      [2.5, P({ L: [-9, -4], R: [9, -4], hip: [0, 1], eyes: '^', mouth: 'u' })],
    ],
  },
  // Pose ditahan lalu berpindah cepat, supaya kakunya terasa
  robot: {
    name: 'Robot', ...both(2, [
      [0, P({ L: [-7, 1], R: [6, -7], hip: [0, 0], head: [0, 0], face: 1, l: [-4, 0], r: [4, 0] })],
      [0.75, P({ L: [-7, 1], R: [6, -7], hip: [0, 0], head: [0, 0], face: 1, l: [-4, 0], r: [4, 0] })],
      [1, P({ L: [-7, 1], R: [7, 1], hip: [0, 2], lean: 2, head: [1, 0], l: [-4, 0], r: [4, 0] })],
      [1.75, P({ L: [-7, 1], R: [7, 1], hip: [0, 2], lean: 2, head: [1, 0], l: [-4, 0], r: [4, 0] })],
    ]),
  },
  dab: {
    name: 'Dab', ...both(4, [
      [0, P({ L: [-4, 5], R: [4, 5], hip: [0, 3], head: [0, 1], l: [-5, 0], r: [5, 0], mouth: 'u' })],
      [0.5, P({ L: [-5, 3], R: [5, 3], hip: [0, 0], l: [-5, 0], r: [5, 0], mouth: 'u' })],
      [1, P({ L: [-4, 5], R: [4, 5], hip: [0, 3], head: [0, 1], l: [-5, 0], r: [5, 0], mouth: 'u' })],
      [1.75, P({ L: [-5, 2], R: [5, 2], hip: [0, 0], l: [-5, 0], r: [5, 0] })],
      [2, P({ L: [7, -6], R: [11, -10], hip: [-2, 2], lean: 2, head: [2, 4], l: [-6, 0], r: [5, 0], eyes: '-' })],
      [3.5, P({ L: [7, -6], R: [11, -10], hip: [-2, 2], lean: 2, head: [2, 4], l: [-6, 0], r: [5, 0], eyes: '-' })],
    ]),
  },

  // Khusus yang lagunya sedang diputar: naik panggung dan nyanyi
  nyanyi: {
    name: 'Nyanyi', len: 4, keys: [
      [0, P({ R: [-2, -1], L: [-9, -8], hip: [-2, 1], lean: -1, l: [-5, 0], r: [4, 0], eyes: '-', mouth: 'o', prop: 'mic' })],
      [1, P({ R: [-2, -1], L: [-8, -1], hip: [1, 0], l: [-5, 0], r: [4, 0], eyes: '^', mouth: 'u', prop: 'mic' })],
      [2, P({ R: [-2, -1], L: [-8, -13], hip: [2, 1], lean: 1, l: [-4, 0], r: [5, 0], eyes: '^', mouth: 'o', prop: 'mic' })],
      [3, P({ R: [-2, -1], L: [-8, -3], hip: [-1, 0], l: [-4, 0], r: [5, 0], eyes: 'o', mouth: 'u', prop: 'mic' })],
    ],
  },
};

export const STEPS_PER_BEAT = 4; // sengaja patah-patah: 4 gambar per ketukan, seperti sprite lama

const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const lerp2 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

export function poseAt(moveId, step) {
  const { len, keys } = MOVES[moveId];
  const t = (((step / STEPS_PER_BEAT) % len) + len) % len;
  let i = keys.length - 1;
  while (i > 0 && keys[i][0] > t) i--;
  const [t0, a] = keys[i];
  const [t1, b] = keys[i + 1] ?? [len + keys[0][0], keys[0][1]];
  const k = ease((t - t0) / (t1 - t0));
  const out = { face: a.face, eyes: a.eyes, mouth: a.mouth, prop: a.prop, lean: lerp(a.lean, b.lean, k), up: lerp(a.up, b.up, k) };
  for (const key of ['L', 'R', 'l', 'r', 'hip', 'head']) out[key] = lerp2(a[key], b[key], k);
  return out;
}

export const stepsIn = (moveId) => MOVES[moveId].len * STEPS_PER_BEAT;

/** Angka semi-acak yang sama di semua browser, supaya semua orang melihat joget yang sama. */
export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  return (h ^ (h >>> 13)) >>> 0;
}

/** Ganti gerakan tiap 8 ketukan; setiap blok ke-4 semua orang kompak satu gerakan. */
export function choreograph(moves, dancerId, songId, beat) {
  const block = Math.floor(beat / 8);
  const seed = block % 4 === 3 ? `${songId}:${block}` : `${dancerId}:${songId}:${block}`;
  return moves[hash(seed) % moves.length];
}
