// Panggung: latar tiap lokasi, lampu, lantai joget, dan semua persona. Digambar di kanvas kecil
// lalu diperbesar bilangan bulat, jadi satu piksel selalu benar-benar kotak.
import { Sprite, W as SW, H as SH, OX, OY } from './dancer.js';
import { hash, choreograph, STEPS_PER_BEAT } from './moves.js';
import { MOODS } from './shared/moods.js';
import { emoteCanvas } from './emotes.js';
import { DEFAULT_VENUE } from './shared/venues.js';
import { VENUE_ART } from './venues.js';

const FRAME_MS = 1000 / 24;
const TARGET_HEIGHT = 178;
const WALK_SPEED = 46; // piksel per detik
const MOVE_BEATS = 16; // lama gerakan pilihan sendiri sebelum kembali otomatis
const BUBBLE_MS = 6500;
const EMOTE_MS = 1800;

const SCENES = {
  sepi: { sky: ['#0b1424', '#12263a', '#1f4152'], tiles: ['#17303f', '#1c3a4a', '#19343f', '#15293a'], light: '#8fb3c0', fx: null },
  santai: { sky: ['#0b1a2c', '#143247', '#2d5f63'], tiles: ['#1f5f63', '#2f8f83', '#f2b661', '#18424d'], light: '#ffd98a', fx: 'kunang' },
  galau: { sky: ['#0a1022', '#141e3c', '#2b3a62'], tiles: ['#20306a', '#3f5fa8', '#7fa5d8', '#16204a'], light: '#a9c8ff', fx: 'hujan' },
  pop: { sky: ['#16204a', '#3f3566', '#d0688a'], tiles: ['#f27fa5', '#ffc83d', '#1fb8a6', '#fff1d6'], light: '#ffd7e6', fx: 'konfeti' },
  jedag: { sky: ['#050c1a', '#0a2140', '#12507a'], tiles: ['#00c2d1', '#e8403a', '#ffe14a', '#1a2748'], light: '#5ff2ff', fx: 'laser' },
  rock: { sky: ['#12080d', '#3a1218', '#862a17'], tiles: ['#8f1f1c', '#e8403a', '#ff9a2e', '#32161a'], light: '#ff9a4a', fx: 'api' },
  hiphop: { sky: ['#0f1220', '#2b2438', '#7a4a26'], tiles: ['#c98a1b', '#ffc83d', '#4c5fb0', '#2b2740'], light: '#ffd35c', fx: 'sorot' },
  disko: { sky: ['#170f22', '#4a1f3a', '#bf5a2c'], tiles: ['#e87f2f', '#ffc83d', '#1fb8a6', '#e8403a'], light: '#ffe6a8', fx: 'bola' },
  koplo: { sky: ['#081c1b', '#114338', '#3a9150'], tiles: ['#6fae3c', '#ffc83d', '#e8403a', '#1fb8a6'], light: '#eaffb0', fx: 'umbul' },
};

const GLYPHS = {
  J: ['  ##', '   #', '   #', '   #', '#  #', '#  #', ' ## '],
  A: [' ## ', '#  #', '#  #', '####', '#  #', '#  #', '#  #'],
  M: ['#   #', '## ##', '# # #', '# # #', '#   #', '#   #', '#   #'],
  L: ['#   ', '#   ', '#   ', '#   ', '#   ', '#   ', '####'],
  ' ': ['  ', '  ', '  ', '  ', '  ', '  ', '  '],
};

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const frac = (v) => v - Math.floor(v);
/** Bulan duduk di antara tiang panggung dan pojok kanan, tempat pilihan lokasi dan kartu QR. */
const moonX = (w, mast) => Math.round(Math.max(w * 0.74, mast + 12));

export class Stage {
  /** @param position fungsi yang mengembalikan posisi lagu (ms) saat ini, sudah tersinkron */
  constructor(canvas, overlay, { position = () => 0 } = {}) {
    this.canvas = canvas;
    this.overlay = overlay;
    this.ctx = canvas.getContext('2d');
    this.position = position;
    this.people = new Map();
    this.song = null;
    this.setVenue(DEFAULT_VENUE);
    this.dance = null; // { leaderId, move } saat joget kompak
    this.particles = [];
    this.floats = [];
    this.calm = matchMedia('(prefers-reduced-motion: reduce)');
    this.last = 0;
    this.idleStart = performance.now();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas.parentElement);
    this.resize();
    const loop = (t) => {
      this.raf = requestAnimationFrame(loop);
      if (t - this.last < FRAME_MS - 2) return;
      const dt = Math.min(0.1, (t - this.last) / 1000);
      this.last = t;
      this.draw(t, dt);
    };
    this.raf = requestAnimationFrame(loop);
  }

  resize() {
    const box = this.canvas.parentElement.getBoundingClientRect();
    if (!box.width || !box.height) return;
    this.scale = Math.max(1, Math.round(box.height / TARGET_HEIGHT));
    this.w = Math.ceil(box.width / this.scale);
    this.h = Math.ceil(box.height / this.scale);
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    this.canvas.style.width = `${this.w * this.scale}px`;
    this.canvas.style.height = `${this.h * this.scale}px`;
    this.ctx.imageSmoothingEnabled = false;

    this.cx = Math.round(this.w / 2);
    this.ground = Math.round(this.h * 0.54);
    this.deck = { w: Math.round(clamp(this.w * 0.36, 84, 132)), y: this.ground - 2, h: 11 };
    this.buildFloor();
    this.backdrop = null;
    this.particles = [];
    this.seat(true);
  }

  // ----- Data dari luar ------------------------------------------------------
  setPeople(list) {
    const ids = new Set(list.map((p) => p.id));
    for (const [id, p] of this.people) {
      if (ids.has(id)) continue;
      p.el.remove();
      this.people.delete(id);
    }
    for (const info of list) {
      let p = this.people.get(info.id);
      if (!p) {
        const el = document.createElement('div');
        el.className = 'who';
        const name = document.createElement('span');
        name.className = 'who-name';
        el.append(name);
        this.overlay.append(el);
        p = { id: info.id, el, nameEl: name, x: null, y: null, lookKey: '' };
        this.people.set(info.id, p);
      }
      const lookKey = JSON.stringify(info.look);
      if (p.lookKey !== lookKey) {
        p.lookKey = lookKey;
        p.sprite = new Sprite(info.look);
      }
      p.online = info.online !== false;
      p.joinedAt = info.joinedAt ?? 0;
      p.nameEl.textContent = info.name;
      p.el.classList.toggle('is-you', Boolean(info.you));
      p.el.classList.toggle('is-away', !p.online);
      p.el.classList.toggle('is-loud', Boolean(info.loud));
    }
    this.seat();
  }

  /** @param song {id, mood, bpm, offsetMs, performerIds, karaoke, playing} atau null */
  setSong(song) {
    const scene = song ? song.mood : 'sepi';
    if (scene !== this.sceneId) {
      this.sceneId = scene;
      this.backdrop = null;
      this.particles = [];
    }
    if (this.song?.id !== song?.id) for (const p of this.people.values()) p.chosen = null;
    this.song = song;
    this.seat();
  }

  setVenue(id) {
    if (this.venueId === id) return;
    this.venueId = id;
    this.venue = VENUE_ART[id] ?? VENUE_ART[DEFAULT_VENUE];
    this.backdrop = null;
    this.particles = [];
  }

  /** Warna dan efek dari vibes, disesuaikan dengan lokasinya. */
  scene() {
    const scene = SCENES[this.sceneId ?? 'sepi'];
    return { ...scene, fx: this.venue.swap?.[scene.fx] ?? scene.fx };
  }

  soil(scene) {
    const [color, amount] = this.venue.soil;
    return mix(rgb(scene.sky[1]), color, amount);
  }

  setDance(dance) {
    this.dance = dance?.leaderId ? dance : null;
    for (const p of this.people.values()) {
      if (this.dance) p.chosen = null;
      p.el.classList.toggle('is-lead', p.id === this.dance?.leaderId);
    }
    this.seat();
  }

  say(id, text) {
    const p = this.people.get(id);
    if (!p) return;
    p.bubble?.remove();
    clearTimeout(p.bubbleTimer);
    p.bubble = document.createElement('p');
    p.bubble.className = 'bubble';
    p.bubble.textContent = text;
    p.el.append(p.bubble);
    p.bubbleTimer = setTimeout(() => {
      p.bubble?.remove();
      p.bubble = null;
    }, BUBBLE_MS + text.length * 30);
  }

  emote(id, emote) {
    const p = this.people.get(id);
    if (p) this.floats.push({ p, emote, born: performance.now(), dx: (this.floats.length % 3) * 8 - 8 });
  }

  move(id, move) {
    const p = this.people.get(id);
    if (p) p.chosen = move && { move, until: this.beat() + MOVE_BEATS };
  }

  // ----- Waktu ---------------------------------------------------------------
  beat() {
    if (!this.song) return (performance.now() - this.idleStart) / 1000;
    return ((this.position() - (this.song.offsetMs ?? 0)) / 60000) * this.song.bpm;
  }

  // ----- Tempat berdiri ------------------------------------------------------
  seat(jump = false) {
    if (!this.w) return;
    const everyone = [...this.people.values()].sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1));
    const stars = (this.song?.performerIds ?? []).map((id) => this.people.get(id)).filter(Boolean);
    this.stars = stars;
    const floor = everyone.filter((p) => !stars.includes(p));
    // Beberapa baris selang-seling, supaya yang di belakang tidak tertutup yang di depan.
    const maxPerRow = Math.max(2, Math.floor((this.w - 16) / (this.w < 260 ? 36 : 50)));
    const rows = Math.max(1, Math.ceil(floor.length / maxPerRow));
    const perRow = Math.ceil(floor.length / rows);
    const gap = Math.min(54, (this.w - 16) / (perRow + (rows > 1 ? 0.5 : 0)));
    // Pemimpin joget berdiri di tengah baris depan, supaya gerakannya terlihat semua.
    const lead = floor.findIndex((p) => p.id === this.dance?.leaderId);
    if (lead !== -1) {
      const middle = Math.floor((Math.min(perRow, floor.length) - 1) / 2);
      floor.splice(middle - (rows > 1 ? 0 : middle % 2), 0, ...floor.splice(lead, 1));
    }
    // Baris paling belakang tetap harus menginjak lantai, tidak naik ke panggung.
    const depth = rows > 1 ? Math.min(28, (this.h - 15 - this.floorTop - 10) / (rows - 1)) : 0;
    floor.forEach((p, i) => {
      const row = Math.floor(i / perRow);
      const inRow = rows > 1 ? perRow : floor.length;
      const col = i % perRow;
      p.col = col;
      const shift = rows > 1 ? (row % 2 ? -0.25 : 0.25) : 0;
      p.tx = Math.round(this.cx + (col - (inRow - 1) / 2 + shift) * gap);
      p.ty = Math.round(this.h - 15 - (rows > 1 ? row * depth : (col % 2) * 9));
    });
    const reach = stars.length > 1 ? Math.min(30, (this.deck.w - 30) / (stars.length - 1)) : 0;
    stars.forEach((p, i) => {
      p.tx = Math.round(this.cx + (i - (stars.length - 1) / 2) * reach);
      p.ty = this.deck.y + 4;
      // Papan nama selang-seling supaya tidak bertumpuk saat bernyanyi ramai-ramai.
      p.el.style.setProperty('--drop', i % 2 ? '22px' : '0px');
    });
    for (const p of floor) p.el.style.removeProperty('--drop');
    for (const p of everyone) {
      if (p.x === null) {
        // Pendatang baru berjalan masuk dari pinggir.
        p.x = jump || !this.entered ? p.tx : p.tx < this.cx ? -20 : this.w + 20;
        p.y = p.ty;
      } else if (jump) [p.x, p.y] = [p.tx, p.ty];
    }
    if (everyone.length) this.entered = true;
  }

  // ----- Lantai --------------------------------------------------------------
  buildFloor() {
    const { w, h, cx } = this;
    this.floorTop = this.deck.y + this.deck.h;
    const vanish = this.floorTop - 42;
    const rowsHigh = h - this.floorTop;
    const half = 5;
    const tile = Math.max(26, (w * 0.86) / (half * 2));
    this.floorMap = new Uint8Array(w * rowsHigh);
    for (let y = 0; y < rowsHigh; y++) {
      const z = (h - vanish) / (y + this.floorTop - vanish);
      const v = (z - 1) / 0.24;
      for (let x = 0; x < w; x++) {
        const u = ((x - cx) * z) / tile;
        const col = Math.floor(u);
        let id = 0; // 0 tanah, 1 garis ubin, 2..251 ubin
        if (Math.abs(u) < half) {
          const edge = Math.abs(u - Math.round(u)) < 0.022 * z || frac(v) < 0.07;
          id = edge ? 1 : 2 + ((Math.floor(v) * (half * 2) + col + half) % 250);
        } else if (Math.abs(u) < half + 0.12) id = 255; // bingkai lantai
        else if (hash(`${x}:${y}`) % 23 === 0) id = 254; // kerikil
        this.floorMap[y * w + x] = id;
      }
    }
    this.floorImage = this.ctx.createImageData(w, rowsHigh);
    this.floorPx = new Uint32Array(this.floorImage.data.buffer);
  }

  drawFloor(scene, beat, pulse) {
    const pack = ([r, g, b]) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
    const dark = rgb(scene.sky[0]);
    const tiles = scene.tiles.map(rgb);
    const table = new Uint32Array(256);
    const n = Math.floor(beat);
    for (let i = 2; i < 254; i++) {
      const pick = hash(`${i}:${this.calm.matches ? 0 : n}`);
      const lit = this.song?.playing ? (pick % 5 < 2 ? 0.45 + pulse * 0.55 : 0.38) : 0.5;
      table[i] = pack(mix(dark, tiles[(pick >>> 4) % tiles.length], lit));
    }
    const soil = this.soil(scene);
    table[0] = pack(soil);
    table[1] = pack(mix(dark, [0, 0, 0], 0.25));
    table[255] = pack(mix(dark, rgb(scene.light), 0.75));
    table[254] = pack(mix(soil, rgb(scene.light), 0.14));
    for (let i = 0; i < this.floorMap.length; i++) this.floorPx[i] = table[this.floorMap[i]];
    this.ctx.putImageData(this.floorImage, 0, this.floorTop);
  }

  // ----- Latar diam ------------------------------------------------------------
  buildBackdrop(scene) {
    const { w, ground } = this;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = this.h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, ground + 12);
    const { venue } = this;
    const stops = venue.sky ? venue.sky(scene.sky.map(rgb)) : scene.sky.map(rgb);
    const levels = 9;
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < w; x++) {
        const t = clamp(y / ground, 0, 1) ** 1.3 * levels;
        const q = Math.min(levels, Math.floor(t + BAYER[(y % 4) * 4 + (x % 4)] / 16)) / levels;
        const col = q < 0.5 ? mix(stops[0], stops[1], q * 2) : mix(stops[1], stops[2], q * 2 - 1);
        img.data.set([col[0], col[1], col[2], 255], (y * w + x) * 4);
      }
    }
    ctx.putImageData(img, 0, 0);
    const px = (x, y, pw, ph, color) => {
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(x), Math.round(y), pw, ph);
    };

    for (let i = 0; i < (w / 5) * venue.stars; i++) {
      const r = hash(`bintang${i}`);
      px(r % w, (r >>> 10) % Math.round(ground * 0.6), 1, 1, i % 6 ? 'rgba(255,246,230,.45)' : '#fff6e6');
    }
    // Bulan sabit
    const mx = moonX(w, this.cx + this.deck.w / 2);
    const my = Math.round(ground * 0.2);
    if (venue.moon) for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) {
      if (x * x + y * y <= 64 && (x + 4) ** 2 + (y + 2) ** 2 > 49) px(mx + x, my + y, 1, 1, '#fff1d6');
    }
    venue.paint({
      px, w, h: this.h, ground, scene, stops, moon: mx,
      tent: (...args) => this.tent(px, ...args),
      line: (x0, y0, x1, y1, color) => {
        const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
        for (let i = 0; i <= n; i++) px(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, 1, 1, color);
      },
      /** Bola per piksel: color(x, y) dari pusatnya, sisi kanan bawah lebih gelap. */
      disc: (cx, cy, radius, color, shade) => {
        for (let y = -radius; y <= radius; y++) for (let x = -radius; x <= radius; x++) {
          if (x * x + y * y > radius * radius) continue;
          px(cx + x, cy + y, 1, 1, color(x, y));
          if ((x + radius * 0.35) ** 2 + (y + radius * 0.35) ** 2 > (radius * 1.02) ** 2) px(cx + x, cy + y, 1, 1, `rgba(0,0,0,${shade})`);
        }
      },
    });
    px(0, ground + 8, w, this.h, `rgb(${this.soil(scene).map(Math.round)})`);
    return c;
  }

  tent(px, cx, base, w, h, a, b) {
    cx = Math.round(cx);
    const roof = Math.round(h * 0.55);
    for (let y = 0; y < h; y++) {
      const half = y < roof ? Math.max(1, Math.round((w / 2) * (y / roof) ** 1.25)) : Math.round(w / 2) - 2;
      for (let x = -half; x <= half; x++) {
        const band = Math.floor(((x / Math.max(1, half)) * 0.5 + 0.5) * 6.999);
        let color = band % 2 ? b : a;
        if (y >= roof && Math.abs(x) < 5 && y > roof + 3) color = '#1b1220';
        px(cx + x, base - h + y, 1, 1, color);
      }
      if (y >= roof - 1 && y <= roof + 1) for (let x = -half; x <= half; x += 1) if ((x + 100) % 6 < 4 || y < roof + 1) px(cx + x, base - h + y, 1, 1, Math.floor((x + 100) / 6) % 2 ? b : a);
    }
    px(cx, base - h - 5, 1, 6, '#1b1220');
    px(cx + 1, base - h - 5, 4, 3, a);
  }

  // ----- Satu gambar -----------------------------------------------------------
  draw(t, dt) {
    if (!this.w) return;
    const { ctx } = this;
    const scene = this.scene();
    const beat = this.beat();
    const playing = Boolean(this.song?.playing);
    const pulse = playing && !this.calm.matches ? Math.round((1 - frac(beat)) ** 1.6 * 4) / 4 : 0.35;

    this.backdrop ??= this.buildBackdrop(scene);
    ctx.drawImage(this.backdrop, 0, 0);
    this.venue.animate(this, { t, beat, pulse, playing, scene });
    if (this.venue.bulbs) this.bulbs(beat, playing);
    if (scene.fx === 'umbul') this.flags(beat);
    this.drawFloor(scene, beat, pulse);
    this.effectsBehind(scene, beat, pulse, playing);
    this.platform(scene, beat, pulse, playing);

    const order = [...this.people.values()].sort((a, b) => a.y - b.y);
    for (const p of order) this.walk(p, dt);
    for (const p of order) this.person(p, beat, playing, t);
    this.effectsFront(scene, beat, pulse, playing, dt, t);
    this.drawFloats(t);
  }

  rect(x, y, w, h, color) {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  line(x0, y0, x1, y1, color) {
    const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    this.ctx.fillStyle = color;
    for (let i = 0; i <= n; i++) this.ctx.fillRect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), 1, 1);
  }

  ferris(t, beat, playing) {
    const r = Math.round(clamp(this.ground * 0.4, 24, 44));
    const cx = Math.round(Math.max(this.w * 0.17, 20));
    const cy = this.ground - r - 8;
    const turn = playing ? beat * 0.06 : t / 9000;
    const steel = '#c9b48f';
    this.line(cx, cy, cx - r * 0.5, this.ground + 8, '#8d7a5e');
    this.line(cx, cy, cx + r * 0.5, this.ground + 8, '#8d7a5e');
    const spokes = 8;
    for (let i = 0; i < spokes; i++) {
      const a = turn + (i / spokes) * Math.PI * 2;
      this.line(cx, cy, cx + Math.cos(a) * r, cy + Math.sin(a) * r, 'rgba(201,180,143,.6)');
    }
    const dots = Math.round(r * 5.4);
    const chase = Math.floor(playing ? beat * 2 : t / 500);
    for (let i = 0; i < dots; i++) {
      const a = (i / dots) * Math.PI * 2;
      const lit = playing && (i + chase * 3) % 9 < 3;
      this.rect(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1, 1, lit ? '#ffe14a' : steel);
      if (i % 3 === 0) this.rect(cx + Math.cos(a) * r * 0.55, cy + Math.sin(a) * r * 0.55, 1, 1, steel);
    }
    const cabins = ['#e8403a', '#ffc83d', '#1fb8a6', '#f27fa5'];
    for (let i = 0; i < spokes; i++) {
      const a = turn + (i / spokes) * Math.PI * 2;
      const x = Math.round(cx + Math.cos(a) * r);
      const y = Math.round(cy + Math.sin(a) * r);
      this.rect(x - 3, y + 1, 7, 6, '#1b1220');
      this.rect(x - 2, y + 2, 5, 4, cabins[i % 4]);
      this.rect(x - 1, y + 2, 3, 2, '#fff1d6');
    }
    this.rect(cx - 1, cy - 1, 3, 3, '#ffc83d');
  }

  bulbs(beat, playing) {
    const colors = ['#ffc83d', '#e8403a', '#1fb8a6', '#fff1d6'];
    const mastL = this.cx - this.deck.w / 2;
    const mastR = this.cx + this.deck.w / 2;
    const top = this.deck.y - 58;
    const strings = [[-4, 6, mastL, top], [mastR, top, this.w + 4, 4], [-4, 26, mastL, top + 6], [mastR, top + 6, this.w + 4, 30]];
    const step = Math.floor(beat * (this.calm.matches ? 0.5 : 1));
    strings.forEach(([x0, y0, x1, y1], s) => {
      const n = Math.max(3, Math.round((x1 - x0) / 9));
      let prev = null;
      for (let i = 0; i <= n; i++) {
        const k = i / n;
        const x = x0 + (x1 - x0) * k;
        const y = y0 + (y1 - y0) * k + Math.sin(k * Math.PI) * 12;
        if (prev) this.line(prev[0], prev[1], x, y, '#1b1220');
        prev = [x, y];
        if (i > 0 && i < n) {
          const on = !playing ? true : (i + s + step) % 2 === 0;
          const color = colors[(i + s) % 4];
          this.rect(x - 1, y + 1, 2, 3, on ? color : '#4b4456');
          if (on) {
            this.ctx.globalAlpha = 0.18;
            this.rect(x - 3, y - 1, 6, 7, color);
            this.ctx.globalAlpha = 1;
          }
        }
      }
    });
  }

  flags(beat) {
    const colors = ['#e8403a', '#ffc83d', '#6fae3c', '#fff1d6'];
    for (let i = 0; i * 11 < this.w; i++) {
      const x = i * 11;
      const y = 46 + Math.sin((x / this.w) * Math.PI) * -10 + Math.sin(beat * Math.PI + i) * 1.2;
      for (let j = 0; j < 6; j++) this.rect(x + j / 2, y + j, 7 - j, 1, colors[i % 4]);
    }
  }

  platform(scene, beat, pulse, playing) {
    const { cx, deck } = this;
    const x0 = Math.round(cx - deck.w / 2);
    const top = deck.y - 60;
    // Layar belakang & tiang
    this.rect(x0 + 3, top + 10, deck.w - 6, deck.y - top - 8, '#2a1722');
    for (let x = x0 + 3; x < x0 + deck.w - 3; x += 8) this.rect(x, top + 10, 4, deck.y - top - 8, '#3b1e2a');
    this.rect(x0, top, 3, deck.y - top + 2, '#8d7a5e');
    this.rect(x0 + deck.w - 3, top, 3, deck.y - top + 2, '#8d7a5e');

    // Papan nama
    const text = 'JAM MALAM';
    const width = [...text].reduce((n, ch) => n + GLYPHS[ch][0].length + 1, -1);
    const sw = width + 14;
    const sx = Math.round(cx - sw / 2);
    this.rect(sx - 1, top - 5, sw + 2, 17, '#1b1220');
    this.rect(sx, top - 4, sw, 15, '#e8403a');
    this.rect(sx, top + 9, sw, 2, '#a3262a');
    let gx = sx + 7;
    for (const ch of text) {
      GLYPHS[ch].forEach((row, j) => [...row].forEach((v, i) => v === '#' && this.rect(gx + i, top + j, 1, 1, '#fff1d6')));
      gx += GLYPHS[ch][0].length + 1;
    }
    const step = Math.floor(beat * 2);
    for (let i = 0; i < sw; i += 4) {
      const on = !playing || (i / 4 + step) % 2 === 0;
      this.rect(sx + i, top - 5, 2, 1, on ? '#ffe14a' : '#7a5a2a');
      this.rect(sx + i, top + 11, 2, 1, on ? '#ffe14a' : '#7a5a2a');
    }

    // Sorotan untuk yang sedang di panggung
    this.ctx.globalAlpha = 0.16 + pulse * 0.1;
    for (const star of this.stars ?? []) {
      for (let y = top + 12; y < deck.y + 6; y++) {
        const half = 4 + ((y - top - 12) / (deck.y - top - 6)) * (this.stars.length > 1 ? 11 : 20);
        this.rect(star.tx - half, y, half * 2, 1, scene.light);
      }
    }
    this.ctx.globalAlpha = 1;

    if (scene.fx === 'bola') this.discoBall(cx + Math.round(deck.w / 2) - 18, top + 10, beat);

    // Lantai panggung
    this.rect(x0 - 2, deck.y, deck.w + 4, 3, '#d9a066');
    this.rect(x0 - 2, deck.y + 3, deck.w + 4, 3, '#b87a45');
    this.rect(x0 - 2, deck.y + 6, deck.w + 4, deck.h - 6, '#4a2a2a');
    for (let x = x0; x < x0 + deck.w; x += 10) this.rect(x, deck.y + 6, 5, deck.h - 6, '#e8403a');

    // Tumpukan speaker, membran maju tiap ketukan
    for (const side of [-1, 1]) {
      const w = 20;
      const x = side < 0 ? x0 - w - 3 : x0 + deck.w + 3;
      const y = deck.y - 26;
      this.rect(x - 1, y - 1, w + 2, 38, '#0f0b14');
      this.rect(x, y, w, 36, '#2f2a3a');
      this.rect(x, y, w, 1, '#4d465c');
      this.cone(x + w / 2, y + 8, 4 + (pulse > 0.5 ? 1 : 0));
      this.cone(x + w / 2, y + 24, 7 + (pulse > 0.5 ? 1 : 0));
    }
  }

  discoBall(x, y, beat) {
    this.rect(x, y, 1, 8, '#c9b48f');
    for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) {
      if (i * i + j * j > 52) continue;
      const shine = hash(`${Math.floor((i + beat * 2) / 2)}:${Math.floor(j / 2)}`) % 5;
      this.rect(x + i, y + 15 + j, 1, 1, ['#fff6e6', '#c9ccd6', '#8f94a8', '#a9b0c6', '#6f7488'][shine]);
    }
  }

  cone(cx, cy, r) {
    for (let y = -r; y <= r; y++) {
      const half = Math.round(Math.sqrt(r * r - y * y));
      this.rect(cx - half, cy + y, half * 2, 1, '#14101c');
    }
    const q = Math.max(1, r - 3);
    for (let y = -q; y <= q; y++) {
      const half = Math.round(Math.sqrt(q * q - y * y));
      this.rect(cx - half, cy + y, half * 2, 1, '#6a6078');
    }
    this.rect(cx - 1, cy - 1, 2, 2, '#c9b48f');
  }

  // ----- Persona ---------------------------------------------------------------
  walk(p, dt) {
    const dx = p.tx - p.x;
    const dy = p.ty - p.y;
    const d = Math.hypot(dx, dy);
    p.walking = d > 1.5;
    if (!p.walking) {
      p.x = p.tx;
      p.y = p.ty;
      return;
    }
    const step = Math.min(d, WALK_SPEED * dt * (d > 90 ? 1.8 : 1));
    p.x += (dx / d) * step;
    p.y += (dy / d) * step;
    p.dir = dx < 0 ? -1 : 1;
  }

  person(p, beat, playing, t) {
    const star = Boolean(this.stars?.includes(p));
    let move = 'diam';
    let step = Math.floor((t / 1000) * 1.6 * STEPS_PER_BEAT) + (hash(p.id) % 7);
    let flip = false;
    if (p.walking) {
      move = 'jalan';
      step = Math.floor(t / 90);
      flip = p.dir < 0;
    } else if (playing && p.online) {
      // Lagu sangat cepat: joget setengah tempo supaya gerakannya tetap terbaca.
      const danceBeat = this.song.bpm > 164 ? beat / 2 : beat;
      if (p.chosen && beat > p.chosen.until) p.chosen = null;
      const moves = MOODS[this.song.mood].moves;
      const block = Math.floor(danceBeat / 8);
      if (this.dance && !(star && this.song.karaoke)) move = this.dance.move ?? choreograph(moves, this.dance.leaderId, this.song.id, danceBeat);
      else move = p.chosen?.move ?? (star && (this.song.karaoke || block % 2 === 0) ? 'nyanyi' : choreograph(moves, p.id, this.song.id, danceBeat));
      step = Math.floor(danceBeat * STEPS_PER_BEAT);
      if (move === 'ombak') step -= (p.col ?? 0) * 2; // merambat dari kiri ke kanan
      if (this.calm.matches) step = Math.floor(danceBeat) * STEPS_PER_BEAT;
    }
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    const { ctx } = this;
    ctx.globalAlpha = 0.35;
    this.rect(x - 9, y - 1, 18, 3, '#0b0810');
    this.rect(x - 7, y - 2, 14, 5, '#0b0810');
    ctx.globalAlpha = p.online ? 1 : 0.4;
    const frame = p.sprite.frame(move, step);
    if (flip) {
      ctx.save();
      ctx.translate(x, y - OY);
      ctx.scale(-1, 1);
      ctx.drawImage(frame, -OX, 0);
      ctx.restore();
    } else ctx.drawImage(frame, x - OX, y - OY);
    ctx.globalAlpha = 1;

    const s = this.scale;
    p.el.style.transform = `translate(${x * s}px, ${y * s}px)`;
    p.el.style.zIndex = y;
    p.el.style.setProperty('--tall', `${46 * s}px`);
    p.el.classList.toggle('on-stage', star && !p.walking);
  }

  drawFloats(t) {
    this.floats = this.floats.filter((f) => t - f.born < EMOTE_MS && this.people.has(f.p.id));
    for (const f of this.floats) {
      const k = clamp((t - f.born) / EMOTE_MS, 0, 1);
      const x = f.p.x + f.dx + Math.round(Math.sin(k * 9)) * 2 - 4;
      const y = f.p.y - 50 - k * 34;
      if (k > 0.8 && Math.floor(t / 60) % 2) continue;
      this.ctx.drawImage(emoteCanvas(f.emote), Math.round(x), Math.round(y));
    }
  }

  // ----- Efek per vibes ----------------------------------------------------------
  effectsBehind(scene, beat, pulse, playing) {
    if (!playing || this.calm.matches) return;
    const { ctx, cx, w, h, deck } = this;
    if (scene.fx === 'laser' || scene.fx === 'sorot') {
      const colors = scene.fx === 'laser' ? ['#5ff2ff', '#ff5a7a', '#ffe14a', '#6dff9c'] : ['#ffd35c', '#fff1d6'];
      const n = scene.fx === 'laser' ? 6 : 4;
      for (let i = 0; i < n; i++) {
        const from = [cx + (i - (n - 1) / 2) * (deck.w / n), deck.y - 48];
        const a = Math.PI / 2 + Math.sin(beat * (Math.PI / 8) + i * 1.1) * 1.05;
        const to = [from[0] + Math.cos(a) * h * 1.3, from[1] + Math.sin(a) * h * 1.3];
        ctx.globalAlpha = scene.fx === 'laser' ? 0.35 + pulse * 0.4 : 0.09 + pulse * 0.06;
        if (scene.fx === 'laser') this.line(from[0], from[1], to[0], to[1], colors[i % colors.length]);
        else {
          ctx.fillStyle = colors[i % colors.length];
          for (let y = from[1]; y < h; y++) {
            const k = (y - from[1]) / (to[1] - from[1]);
            ctx.fillRect(Math.round(from[0] + (to[0] - from[0]) * k - k * 14), Math.round(y), Math.round(2 + k * 28), 1);
          }
        }
        ctx.globalAlpha = 1;
      }
    }
    if (scene.fx === 'api') {
      for (const side of [-1, 1]) {
        const x = cx + side * (deck.w / 2 + 32);
        const tall = 6 + pulse * 26;
        for (let j = 0; j < tall; j++) {
          const k = j / tall;
          const half = (1 - k) * 5 + Math.sin(j * 0.9 + beat * 14) * 1.2;
          this.rect(x - half, deck.y + 10 - j, half * 2, 1, k < 0.3 ? '#fff1d6' : k < 0.6 ? '#ffc83d' : '#e8403a');
        }
      }
    }
    if (scene.fx === 'bola') {
      for (let i = 0; i < 26; i++) {
        const r = hash(`titik${i}`);
        const x = ((r % 1000) / 1000 + beat * 0.012 * (i % 2 ? 1 : -1) + 10) % 1;
        ctx.globalAlpha = 0.3 + pulse * 0.4;
        this.rect(x * w, ((r >>> 10) % 1000) / 1000 * h, 2, 2, ['#fff1d6', '#ffc83d', '#1fb8a6'][i % 3]);
      }
      ctx.globalAlpha = 1;
    }
  }

  effectsFront(scene, beat, pulse, playing, dt, t) {
    if (!playing || this.calm.matches) return;
    const { w, h, ctx } = this;
    const kinds = { kunang: 16, hujan: 60, konfeti: 34, umbul: 22, api: 18, laser: 0, sorot: 14, bola: 0 };
    const want = kinds[scene.fx] ?? 0;
    while (this.particles.length < want) {
      const r = Math.random;
      this.particles.push({ x: r() * w, y: r() * h, a: r() * 7, s: 0.6 + r() * 0.8, c: Math.floor(r() * 4) });
    }
    const paper = ['#e8403a', '#ffc83d', '#1fb8a6', '#fff1d6'];
    for (const p of this.particles) {
      p.a += dt;
      if (scene.fx === 'kunang') {
        p.x += Math.sin(p.a * 0.9) * dt * 9;
        p.y += Math.cos(p.a * 0.7) * dt * 6;
        if (Math.sin(p.a * 2.2) > 0) {
          ctx.globalAlpha = 0.2;
          this.rect(p.x - 1, p.y - 1, 3, 3, '#ffe58a');
          ctx.globalAlpha = 1;
          this.rect(p.x, p.y, 1, 1, '#fff3b0');
        }
      } else if (scene.fx === 'hujan') {
        p.y += dt * 190 * p.s;
        p.x -= dt * 30;
        ctx.globalAlpha = 0.55;
        this.rect(p.x, p.y, 1, 5, '#a9c8ff');
        ctx.globalAlpha = 1;
      } else if (scene.fx === 'konfeti' || scene.fx === 'umbul') {
        p.y += dt * 26 * p.s;
        p.x += Math.sin(p.a * 2) * dt * 14;
        const thin = Math.floor(p.a * 6) % 2;
        this.rect(p.x, p.y, thin ? 1 : 2, thin ? 2 : 1, paper[p.c]);
      } else {
        p.y -= dt * 24 * p.s;
        p.x += Math.sin(p.a * 3) * dt * 8;
        if (Math.floor(p.a * 8) % 3) this.rect(p.x, p.y, 1, 1, scene.fx === 'api' ? '#ff9a2e' : '#ffd35c');
      }
      if (p.y > h) [p.y, p.x] = [-4, Math.random() * w];
      if (p.y < -5) [p.y, p.x] = [h, Math.random() * w];
      if (p.x < -4) p.x = w;
      if (p.x > w + 4) p.x = 0;
    }
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
  }
}
