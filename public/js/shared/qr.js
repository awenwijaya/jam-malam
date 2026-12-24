// Kode QR untuk link undangan (mode byte, koreksi M, versi 1-9: cukup sampai 180 karakter).
// Dibuat di browser, jadi link room tidak dikirim ke layanan pembuat QR mana pun.

// Per versi: [codeword koreksi per blok, [jumlah blok, codeword data per blok], ...]
const BLOCKS = [
  [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]], [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]],
];
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];
const MASKS = [
  (x, y) => (x + y) % 2 === 0, (_x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

// ----- Reed-Solomon di GF(256) -------------------------------------------------
const EXP = new Uint8Array(510);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 0x80 ? 0x11d : 0);
}
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function parity(data, size) {
  let poly = [1];
  for (let i = 0; i < size; i++) poly = [...poly, 0].map((c, j) => c ^ mul(poly[j - 1] ?? 0, EXP[i]));
  const rest = [...data, ...Array(size).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i];
    for (let j = 1; lead && j <= size; j++) rest[i + j] ^= mul(poly[j], lead);
  }
  return rest.slice(data.length);
}

/** Bit pemeriksa BCH untuk info format dan versi. */
function withCheck(value, generator, bits) {
  let rest = value << bits;
  for (let i = 31 - Math.clz32(rest); i >= bits; i--) if ((rest >>> i) & 1) rest ^= generator << (i - bits);
  return (value << bits) | rest;
}

function codewords(bytes, version) {
  const [ecc, ...groups] = BLOCKS[version - 1];
  const capacity = groups.reduce((sum, [n, size]) => sum + n * size, 0);
  const bits = ['0100', bytes.length.toString(2).padStart(8, '0'), ...Array.from(bytes, (b) => b.toString(2).padStart(8, '0')), '0000'].join('').slice(0, capacity * 8);
  const data = (bits.padEnd(Math.ceil(bits.length / 8) * 8, '0').match(/.{8}/g)).map((b) => parseInt(b, 2));
  for (let pad = 0xec; data.length < capacity; pad ^= 0xec ^ 0x11) data.push(pad);

  const blocks = groups.flatMap(([n, size]) => Array.from({ length: n }, () => data.splice(0, size)));
  const checks = blocks.map((block) => parity(block, ecc));
  const weave = (lists) => Array.from({ length: Math.max(...lists.map((l) => l.length)) }, (_, i) => lists.map((l) => l[i]).filter((v) => v !== undefined)).flat();
  return [...weave(blocks), ...weave(checks)];
}

/** @returns baris-baris boolean, true = gelap */
export function qr(text) {
  const bytes = new TextEncoder().encode(text);
  const version = BLOCKS.findIndex(([, ...groups]) => groups.reduce((sum, [n, size]) => sum + n * size, 0) >= bytes.length + 2) + 1;
  if (!version) throw new Error('Link terlalu panjang untuk kode QR.');
  const size = 17 + version * 4;
  const cells = Array.from({ length: size }, () => Array(size).fill(null)); // null = tempat data
  const set = (x, y, dark) => { if (x >= 0 && y >= 0 && x < size && y < size) cells[y][x] = Boolean(dark); };

  // Garis waktu, tiga mata sudut, dan pola bantu
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 4); }
  }
  const spots = ALIGN[version - 1];
  for (const cx of spots) for (const cy of spots) {
    if ((cx === 6 && (cy === 6 || cy === size - 7)) || (cy === 6 && cx === size - 7)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  const format = (mask) => {
    const bits = withCheck(mask, 0x537, 10) ^ 0x5412; // koreksi M = 00, jadi datanya cukup nomor topeng
    for (let i = 0; i < 15; i++) {
      const dark = (bits >>> i) & 1;
      if (i < 6) set(8, i, dark); else if (i < 8) set(8, i + 1, dark); else if (i === 8) set(7, 8, dark); else set(14 - i, 8, dark);
      if (i < 8) set(size - 1 - i, 8, dark); else set(8, size - 15 + i, dark);
    }
    set(8, size - 8, true);
  };
  format(0);
  if (version >= 7) {
    const bits = withCheck(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const [a, b] = [size - 11 + (i % 3), Math.floor(i / 3)];
      set(a, b, (bits >>> i) & 1);
      set(b, a, (bits >>> i) & 1);
    }
  }

  // Data mengisi dua kolom sekaligus, naik-turun dari kanan bawah
  const stream = codewords(bytes, version).map((b) => b.toString(2).padStart(8, '0')).join('');
  const slots = [];
  for (let right = size - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let i = 0; i < size; i++) for (const x of [right, right - 1]) {
      const y = up ? size - 1 - i : i;
      if (cells[y][x] === null) slots.push([x, y]);
    }
  }
  let best = null;
  MASKS.forEach((mask, id) => {
    slots.forEach(([x, y], i) => { cells[y][x] = (stream[i] === '1') !== mask(x, y); });
    format(id);
    const score = penalty(cells);
    if (!best || score < best.score) best = { score, cells: cells.map((row) => [...row]) };
  });
  return best.cells;
}

/** Aturan baku untuk memilih topeng: hindari deretan panjang, kotak, pola mirip mata sudut, dan gelap-terang yang timpang. */
function penalty(cells) {
  const size = cells.length;
  let score = 0;
  for (const lines of [cells, cells.map((_, x) => cells.map((row) => row[x]))]) {
    for (const line of lines) {
      const text = line.map(Number).join('');
      for (const run of text.match(/0+|1+/g)) if (run.length >= 5) score += run.length - 2;
      for (let i = 0; i <= size - 11; i++) if (['10111010000', '00001011101'].includes(text.slice(i, i + 11))) score += 40;
    }
  }
  for (let y = 1; y < size; y++) for (let x = 1; x < size; x++) if (cells[y][x] === cells[y - 1][x] && cells[y][x] === cells[y][x - 1] && cells[y][x] === cells[y - 1][x - 1]) score += 3;
  const dark = cells.flat().filter(Boolean).length / size ** 2;
  return score + Math.floor(Math.abs(dark - 0.5) * 20) * 10;
}
