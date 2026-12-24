import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { Room, MAX_QUEUE, MAX_PER_USER, MAX_SINGERS } from './src/room.js';
import { findLyrics } from './src/lyrics.js';
import { direction, findNext, nextDemo } from './src/autoplay.js';
import { Tunnel, TunnelError } from './src/tunnel.js';
import { Store, dataDir } from './src/store.js';
import { cleanSong, cleanSearch, MAX_SEARCH_OFFSET } from './src/song.js';
import { lookup, buildVibe, rememberVibe } from './src/vibe.js';
import { cleanLook } from './public/js/shared/look.js';
import { cleanDevice } from './public/js/shared/device.js';
import { MOODS, BPM_MIN, BPM_MAX } from './public/js/shared/moods.js';
import { VENUES } from './public/js/shared/venues.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const FONT_DIR = path.join(ROOT, 'node_modules/@fontsource');
const PORT = Number(process.env.PORT) || 4000;
const CLIENT_ID = (process.env.SPOTIFY_CLIENT_ID ?? '').trim();

// Alamat https tetap (tunnel bernama atau hosting), kalau punya. Tanpa ini dipakai link sementara dari Cloudflare.
const PUBLIC_URL = (process.env.PUBLIC_URL ?? '').trim().replace(/\/+$/, '');

const ROOM_TTL_MS = 10 * 60 * 1000; // room kosong yang belum pernah memutar lagu
const KEEP_MS = 3 * 24 * 3600_000; // yang sudah berisi lagu bisa dilanjutkan besok atau lusa
const LEAVE_GRACE_MS = 30_000; // cukup untuk bolak-balik halaman login Spotify atau refresh
const MAX_USERS = 12;
const MAX_LYRIC_SHIFT_MS = 15_000;
const MAX_ROOMS = 500;
const LINEUP_DELAY_MS = 8000; // Spotify baru menyusun lanjutan setelah lagunya benar-benar berputar
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_RE = /^[A-Z0-9]{5}$/;
const KEY_RE = /^[A-Za-z0-9_-]{16,64}$/;
const EMOTES = new Set(['hati', 'api', 'ketawa', 'tepuk', 'nangis', 'bintang']);
const MOVES = new Set(Object.values(MOODS).flatMap((m) => m.moves));
const AUDIO_STATES = new Set(['spotify', 'demo', 'senyap']);

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------
const app = express();
app.disable('x-powered-by');

const CSP = [
  "default-src 'self'",
  "script-src 'self' https://sdk.scdn.co",
  "frame-src https://sdk.scdn.co",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://*.scdn.co https://*.spotifycdn.com",
  "media-src 'self' blob: https://*.scdn.co https://*.spotifycdn.com",
  "connect-src 'self' ws: wss: https://api.spotify.com https://accounts.spotify.com https://*.spotify.com https://*.scdn.co https://audio-ssl.itunes.apple.com https://*.dzcdn.net",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

app.use((req, res, next) => {
  // Spotify menolak "localhost" sebagai alamat balik login; yang diterima 127.0.0.1.
  if (req.hostname === 'localhost' && req.method === 'GET') {
    return res.redirect(302, `http://127.0.0.1:${req.socket.localPort}${req.originalUrl}`);
  }
  res.set({ 'Content-Security-Policy': CSP, 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' });
  next();
});
app.use('/fonts', express.static(FONT_DIR, { maxAge: '30d' }));
app.use(express.static(PUBLIC_DIR));
app.get(['/r/:code', '/callback'], (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));
app.get('/api/config', (req, res) => {
  // Link 127.0.0.1 tidak berguna untuk orang lain, jadi yang dibagikan alamat Wi-Fi komputer ini.
  const lan = req.hostname === '127.0.0.1' ? lanAddress() : null;
  const home = `http://127.0.0.1:${req.socket.localPort}`;
  res.json({
    spotifyClientId: CLIENT_ID || null,
    lanOrigin: lan && home.replace('127.0.0.1', lan),
    owner: isOwner(req.headers, req.socket.remoteAddress),
    fixedUrl: Boolean(PUBLIC_URL),
    // Alamat yang terdaftar di Dashboard Spotify. Dari alamat lain, login meminjam yang pertama.
    loginOrigins: [home, PUBLIC_URL, registeredOrigin].filter(Boolean),
  });
});
app.get('/healthz', (_req, res) => res.type('text').send('ok'));

/** Hanya halaman yang dibuka di komputer ini sendiri, bukan lewat tunnel, Wi-Fi, atau situs lain. */
function isOwner(headers, address) {
  const home = `127.0.0.1:${server.address().port}`;
  return /^(::ffff:)?127\.0\.0\.1$/.test(address ?? '') && headers.host === home
    && !Object.keys(headers).some((name) => /^(cf-|x-forwarded-|tailscale-|forwarded$)/.test(name)) && (!headers.origin || headers.origin === `http://${home}`);
}

function lanAddress() {
  return Object.values(os.networkInterfaces()).flat()
    .find((i) => i.family === 'IPv4' && !i.internal && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(i.address))?.address ?? null;
}

export const server = http.createServer(app);
export const io = new Server(server, { maxHttpBufferSize: 32 * 1024 });

// ---------------------------------------------------------------------------
// Room
// ---------------------------------------------------------------------------
export const rooms = new Map();
let registeredOrigin = null; // alamat tetap yang sudah didaftarkan pemilik di Dashboard Spotify

function createRoom() {
  if (rooms.size >= MAX_ROOMS) {
    // Yang tersimpan tapi kosong mengalah, mulai dari yang paling lama ditinggalkan.
    const stale = [...rooms.values()].filter((r) => !r.users.size).sort((a, b) => a.idleSince - b.idleSince)[0];
    if (!stale) return null;
    dropRoom(stale);
  }
  for (;;) {
    const code = Array.from(crypto.randomBytes(5), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
    if (rooms.has(code)) continue;
    return openRoom(new Room(code));
  }
}

function openRoom(room, idleSince = Date.now()) {
  Object.assign(room, { songTimer: null, cleanupTimer: null, radioTimer: null, radioBusy: false, allowSearch: makeLimiter() });
  rooms.set(room.code, room);
  scheduleCleanup(room, idleSince);
  return room;
}

function dropRoom(room) {
  for (const timer of [room.songTimer, room.radioTimer, room.cleanupTimer]) clearTimeout(timer);
  rooms.delete(room.code);
  store?.touch();
}

function scheduleCleanup(room, idleSince = Date.now()) {
  room.idleSince = idleSince;
  clearTimeout(room.cleanupTimer);
  const left = idleSince + (room.history.length ? KEEP_MS : ROOM_TTL_MS) - Date.now();
  room.cleanupTimer = setTimeout(() => room.users.size || dropRoom(room), Math.max(0, left));
  room.cleanupTimer.unref();
}

// ---------------------------------------------------------------------------
// Penyimpanan: hanya untuk server yang benar-benar dijalankan, bukan saat dites
// ---------------------------------------------------------------------------
let store = null;

export const saved = () => ({
  registeredOrigin,
  rooms: [...rooms.values()].filter((r) => r.history.length).map((r) => ({ ...r.snapshot(), idleSince: r.users.size ? Date.now() : r.idleSince })),
});

export function restore(data) {
  registeredOrigin = data?.registeredOrigin ?? null;
  for (const entry of data?.rooms ?? []) {
    try {
      if (Date.now() - entry.idleSince < KEEP_MS && !rooms.has(entry.code)) openRoom(Room.restore(entry), entry.idleSince);
    } catch (err) {
      console.error(`Room ${entry?.code} tidak bisa dipulihkan:`, err.message);
    }
  }
}

export const tunnel = new Tunnel({
  onchange: (origin) => {
    for (const room of rooms.values()) {
      news(room, origin ? 'Link internet menyala, teman di jaringan lain bisa masuk' : 'Link internet mati');
      broadcast(room);
    }
  },
});
const stateOf = (room) => ({ ...room.publicState(), shareOrigin: tunnel.origin ?? (PUBLIC_URL || null), shareKind: tunnel.origin && tunnel.kind });

const broadcast = (room) => {
  io.to(room.code).emit('room:state', stateOf(room));
  store?.touch();
};
const news = (room, text) => io.to(room.code).emit('room:news', { text });

// Server yang memegang jam: lagu berganti karena waktunya habis, bukan karena laporan klien.
function armSongTimer(room) {
  clearTimeout(room.songTimer);
  const left = room.remainingMs();
  if (left === null) return;
  room.songTimer = setTimeout(() => advance(room), Math.max(0, left));
  room.songTimer.unref();
}

function advance(room) {
  const song = room.next();
  if (song && !song.addedById) news(room, `Lanjut otomatis: “${song.title}”`);
  armSongTimer(room);
  planRadio(room);
  warmUp(room, room.current);
  warmUp(room, room.radio[0]);
  broadcast(room);
}

// ---------------------------------------------------------------------------
// Lanjut otomatis: disiapkan selagi lagu terakhir berputar, supaya sambungannya tanpa jeda
// ---------------------------------------------------------------------------
function planRadio(room) {
  clearTimeout(room.radioTimer);
  if (!room.needsRadio()) return;
  const wait = room.current?.source === 'spotify' ? LINEUP_DELAY_MS : 0;
  room.radioTimer = setTimeout(() => fillRadio(room).catch((err) => console.error('autoplay', err)), wait);
  room.radioTimer.unref();
}

async function fillRadio(room) {
  if (room.radioBusy || !room.needsRadio() || !room.allowSearch('radio', 10, 60_000)) return;
  const seed = room.history.at(-1);
  room.radioBusy = true;
  room.radioStale = false;
  const songs = await (seed.source === 'demo'
    ? Promise.resolve([{ ...cleanSong({ source: 'demo', trackId: nextDemo(room.history, room.taste).id }), reason: 'kaset berikutnya' }])
    : findNext(room.history, spotifyVia(room), room.taste)
  ).finally(() => { room.radioBusy = false; });

  if (rooms.get(room.code) !== room) return;
  if (room.history.at(-1) !== seed || room.radioStale) return planRadio(room); // sementara mencari, lagunya atau seleranya berubah
  if (room.queue.length || !room.settings.autoplay) return;
  if (!songs.length) {
    if (!room.current) news(room, 'Belum ketemu lagu lanjutan. Pilih lagu dari loket.');
    return;
  }
  room.setRadio(songs.map((song) => ({ ...song, vibe: song.vibe ?? buildVibe(song) })));
  if (!room.current) return advance(room);
  warmUp(room, room.radio[0]);
  broadcast(room);
}

/** Server tidak memegang akun Spotify siapa pun, jadi bertanya lewat browser peserta yang meminjamkan akunnya. */
function spotifyVia(room) {
  const ask = async (event, payload) => {
    const helper = io.sockets.sockets.get(room.lender()?.socketId);
    const res = await helper?.timeout(10_000).emitWithAck(event, payload).catch(() => null);
    return cleanSearch(res).songs;
  };
  return {
    lineup: (song) => ask('autoplay:lineup', { uri: song.uri }),
    search: async (q) => (room.allowSearch('room', 60, 60_000) ? ask('catalog:lookup', { q, offset: 0 }) : []),
  };
}

const warmed = new WeakSet();
/** Vibes dan lirik lagu lanjutan disiapkan sebelum gilirannya. */
function warmUp(room, item) {
  if (item?.source !== 'spotify' || item.addedById || warmed.has(item)) return;
  warmed.add(item);
  const measurer = room.lender()?.socketId ?? [...room.users.values()].find((u) => u.online)?.socketId;
  resolveVibe(room, item, measurer).catch((err) => console.error('vibe', err));
  findLyrics(item).catch(() => {});
}

function removeUser(room, user) {
  if (room.users.get(user.id) !== user) return;
  clearTimeout(user.leaveTimer);
  const hostChanged = room.removeUser(user.id);
  news(room, `${user.name} pulang`);
  if (hostChanged && room.hostId) news(room, `${room.users.get(room.hostId).name} sekarang jadi host`);
  if (room.users.size === 0) {
    room.setPlaying(false);
    clearTimeout(room.songTimer);
    scheduleCleanup(room);
    store?.touch();
    return;
  }
  settleVotes(room);
}

// Orang yang keluar bisa membuat jumlah suara yang ada mendadak cukup.
function settleVotes(room) {
  if (room.votePassed()) {
    news(room, 'Lagu dilewati lewat suara terbanyak');
    return advance(room);
  }
  broadcast(room);
}

// ---------------------------------------------------------------------------
// Vibes: genre dari katalog -> tempo & energi diukur oleh browser salah satu peserta
// ---------------------------------------------------------------------------
async function resolveVibe(room, item, socketId) {
  const info = await lookup(item);
  if (info.vibe) return applyVibe(room, item.id, info.vibe);
  applyVibe(room, item.id, buildVibe(item, { genre: info.genre }));
  if (!info.preview) return;

  const others = [...room.users.values()].filter((u) => u.online && u.socketId !== socketId).map((u) => u.socketId);
  for (const id of [socketId, ...others].slice(0, 3)) {
    const measured = await askToMeasure(id, item.trackId, info.preview);
    if (!measured) continue;
    const vibe = buildVibe(item, { genre: info.genre, measured });
    rememberVibe(item.trackId, vibe);
    return applyVibe(room, item.id, vibe);
  }
}

async function askToMeasure(socketId, trackId, previewUrl) {
  const target = io.sockets.sockets.get(socketId);
  if (!target) return null;
  try {
    const res = await target.timeout(20_000).emitWithAck('vibe:measure', { trackId, previewUrl });
    const bpm = Number(res?.bpm);
    const energy = Number(res?.energy);
    return bpm >= 30 && bpm <= 250 && energy >= 0 && energy <= 1 ? { bpm, energy } : null;
  } catch {
    return null;
  }
}

function applyVibe(room, itemId, vibe) {
  const item = room.find(itemId);
  if (!item || item.vibe.source === 'manual') return;
  item.vibe = vibe;
  broadcast(room);
}

// ---------------------------------------------------------------------------
// Socket
// ---------------------------------------------------------------------------
const cleanName = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 16);

function makeLimiter() {
  const hits = new Map();
  return (key, max, windowMs) => {
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    const ok = recent.length < max;
    if (ok) recent.push(now);
    hits.set(key, recent);
    return ok;
  };
}

/** id publik diturunkan dari kunci rahasia, jadi peserta lain tidak bisa menyamar. */
const memberId = (code, key) => crypto.createHash('sha256').update(`${code}:${key}`).digest('base64url').slice(0, 16);

const isAlive = (other) => other.timeout(1000).emitWithAck('session:alive').then(() => true, () => false);

class Denied extends Error {}
const demand = (ok, message) => {
  if (!ok) throw new Denied(message);
};

io.on('connection', (socket) => {
  let room = null;
  let user = null;
  const allow = makeLimiter();
  const owner = isOwner(socket.handshake.headers, socket.handshake.address);

  const inRoom = () => Boolean(room && user && room.users.get(user.id) === user && user.socketId === socket.id);
  const on = (event, { rate, control = false }, handler) => {
    socket.on(event, (...args) => {
      const ack = typeof args.at(-1) === 'function' ? args.at(-1) : () => {};
      const payload = typeof args[0] === 'function' ? {} : args[0] ?? {};
      try {
        demand(inRoom(), 'Kamu belum masuk room.');
        if (rate) demand(allow(event, ...rate), 'Pelan-pelan, terlalu cepat.');
        if (control) demand(room.canControl(user.id), 'Sekarang cuma host yang bisa mengatur pemutaran.');
        ack({ ok: true, ...handler(payload) });
      } catch (err) {
        if (!(err instanceof Denied)) console.error(event, err);
        ack({ error: err instanceof Denied ? err.message : 'Ada yang salah di server.' });
      }
    });
  };

  socket.on('time:ping', (ack) => typeof ack === 'function' && ack(Date.now()));

  socket.on('room:create', (ack) => {
    if (typeof ack !== 'function') return;
    const created = allow('create', 5, 60_000) && createRoom();
    ack(created ? { ok: true, code: created.code } : { error: 'Terlalu banyak room dibuat. Coba lagi sebentar.' });
  });

  // Hanya menjawab orang yang memang pernah di dalamnya, jadi kode room tidak bisa ditebak-tebak lewat sini.
  socket.on('room:peek', (payload, ack) => {
    if (typeof ack !== 'function' || !allow('peek', 10, 60_000)) return;
    const [code, key] = [String(payload?.code ?? ''), String(payload?.key ?? '')];
    const target = rooms.get(code);
    const known = KEY_RE.test(key) && target?.members.has(memberId(code, key));
    ack({ ok: true, room: known ? { code, title: target.current?.title ?? null, queue: target.queue.length, people: target.onlineCount() } : null });
  });

  socket.on('room:join', async (payload, ack) => {
    if (typeof ack !== 'function') return;
    const code = String(payload?.code ?? '').toUpperCase().trim();
    const name = cleanName(payload?.name);
    const key = String(payload?.key ?? '');
    if (!allow('join', 20, 60_000)) return ack({ error: 'Terlalu sering mencoba masuk. Tunggu sebentar.' });
    if (!CODE_RE.test(code)) return ack({ error: 'Kode room terdiri dari 5 huruf/angka.' });
    if (!name) return ack({ error: 'Isi nama panggilanmu dulu.' });
    if (!KEY_RE.test(key)) return ack({ error: 'Sesi tidak valid. Muat ulang halaman.' });
    const target = rooms.get(code);
    if (!target) return ack({ error: `Room ${code} tidak ditemukan. Mungkin sudah bubar.`, gone: true });

    const id = memberId(code, key);
    const refusal = !target.users.has(id) && !owner && target.refusal(id);
    if (refusal) return ack({ error: refusal });
    const previous = io.sockets.sockets.get(target.users.get(id)?.socketId);
    if (previous && previous !== socket) {
      // Kunci yang sama bisa berarti tab hasil "duplikat", atau halaman lama yang koneksinya
      // belum sempat tertutup (refresh, pulang dari login Spotify). Tanya dulu yang lama.
      if (await isAlive(previous)) return ack({ duplicate: true });
      previous.disconnect(true);
    }
    if (!socket.connected || rooms.get(code) !== target) return ack({ error: 'Koneksi terputus. Coba lagi.' });
    let member = target.users.get(id);
    if (!member && target.users.size >= MAX_USERS) return ack({ error: `Room penuh (maksimal ${MAX_USERS} orang).` });
    if (inRoom() && room !== target) {
      socket.leave(room.code);
      removeUser(room, user);
    }

    const isNew = !member;
    if (isNew) member = target.addUser({ id, name, look: cleanLook(payload?.look) });
    clearTimeout(member.leaveTimer);
    Object.assign(member, { name, look: cleanLook(payload?.look), device: cleanDevice(payload?.device), online: true, socketId: socket.id });
    clearTimeout(target.cleanupTimer);
    target.remember(id);

    room = target;
    user = member;
    socket.join(code);
    ack({ ok: true, you: id, state: stateOf(room) });
    if (isNew) news(room, `${name} datang`);
    broadcast(room);
  });

  socket.on('disconnect', () => {
    if (!inRoom()) return;
    const [r, u] = [room, user];
    u.online = false;
    settleVotes(r);
    u.leaveTimer = setTimeout(() => removeUser(r, u), LEAVE_GRACE_MS);
    u.leaveTimer.unref();
  });

  on('room:leave', {}, () => {
    socket.leave(room.code);
    removeUser(room, user);
    room = user = null;
  });

  on('room:settings', {}, ({ hostOnly, locked }) => {
    demand(user.id === room.hostId, 'Cuma host yang bisa mengubah ini.');
    if (hostOnly !== undefined) {
      room.settings.hostOnly = Boolean(hostOnly);
      news(room, room.settings.hostOnly ? 'Pemutaran sekarang diatur host' : 'Semua orang boleh mengatur pemutaran');
    }
    if (locked !== undefined) {
      room.settings.locked = Boolean(locked);
      news(room, room.settings.locked ? 'Room dikunci, orang baru tidak bisa masuk' : 'Room dibuka, orang baru boleh masuk');
    }
    broadcast(room);
  });

  on('room:kick', {}, ({ userId }) => {
    demand(user.id === room.hostId, 'Cuma host yang bisa mengeluarkan orang.');
    demand(userId !== user.id, 'Kamu sendiri host-nya. Pakai Pulang.');
    const target = room.users.get(userId);
    demand(target, 'Orangnya sudah pergi.');
    clearTimeout(target.leaveTimer);
    room.kick(userId);
    const theirs = io.sockets.sockets.get(target.socketId);
    theirs?.leave(room.code);
    theirs?.emit('room:kicked');
    news(room, `${target.name} dikeluarkan host, room dikunci`);
    planRadio(room);
    settleVotes(room);
  });

  on('recap:get', { rate: [10, 10_000] }, () => ({ recap: room.recap() }));

  // ----- Link internet: hanya dari komputer yang menjalankan server ------------
  socket.on('share:set', async (payload, ack) => {
    if (typeof ack !== 'function') return;
    if (!owner) return ack({ error: 'Link internet hanya bisa diatur dari komputer yang menjalankan Jam Malam.' });
    if (!payload?.on) {
      tunnel.close();
      return ack({ ok: true });
    }
    try {
      const origin = await tunnel.open(server.address().port, payload.kind === 'tetap' ? 'tetap' : 'sementara');
      ack({ ok: true, origin, confirmed: tunnel.confirmed });
    } catch (err) {
      if (!(err instanceof TunnelError)) console.error('tunnel', err);
      ack(err instanceof TunnelError ? { error: err.message, link: err.link } : { error: 'Link internet gagal dibuat.' });
    }
  });

  // Pemilik menyatakan <alamat tetap>/callback sudah terdaftar, jadi teman bisa login langsung tanpa menyalin alamat.
  socket.on('share:registered', (payload, ack) => {
    if (typeof ack !== 'function') return;
    if (!owner) return ack({ error: 'Hanya bisa diatur dari komputer yang menjalankan Jam Malam.' });
    if (payload?.on && tunnel.kind !== 'tetap') return ack({ error: 'Nyalakan dulu link tetapnya.' });
    registeredOrigin = payload?.on ? tunnel.origin : null;
    store?.touch();
    ack({ ok: true });
  });

  // ----- Karaoke -------------------------------------------------------------
  on('karaoke:set', { rate: [10, 10_000], control: true }, ({ on: wanted }) => {
    if (room.settings.karaoke === Boolean(wanted)) return;
    room.settings.karaoke = Boolean(wanted);
    news(room, `${user.name} ${wanted ? 'menyalakan' : 'mematikan'} karaoke`);
    broadcast(room);
  });

  on('autoplay:set', { rate: [10, 10_000], control: true }, ({ on: wanted }) => {
    if (room.settings.autoplay === Boolean(wanted)) return;
    room.settings.autoplay = Boolean(wanted);
    news(room, `${user.name} ${wanted ? 'menyalakan' : 'mematikan'} lanjut otomatis`);
    if (!room.current && room.settings.autoplay && !room.queue.length && room.radio.length) return advance(room);
    planRadio(room);
    broadcast(room);
  });

  on('karaoke:mic', { rate: [10, 10_000] }, ({ on: wanted }) => {
    demand(room.current, 'Belum ada lagu yang diputar.');
    demand(room.setMic(user.id, Boolean(wanted)), `Mic-nya cuma ${MAX_SINGERS} dan sedang terpakai semua.`);
    news(room, wanted ? `${user.name} ambil mic` : `${user.name} menaruh mic`);
    broadcast(room);
  });

  on('lyrics:shift', { rate: [30, 10_000], control: true }, ({ itemId, shiftMs }) => {
    demand(Number.isFinite(shiftMs) && Math.abs(shiftMs) <= MAX_LYRIC_SHIFT_MS, 'Geserannya terlalu jauh.');
    if (!room.current || itemId !== room.current.id) return;
    room.current.lyricShift = Math.round(shiftMs);
    broadcast(room);
  });

  on('room:host', {}, ({ userId }) => {
    demand(user.id === room.hostId, 'Cuma host yang bisa menyerahkan peran.');
    const target = room.users.get(userId);
    demand(target, 'Orangnya sudah pergi.');
    room.setHost(target.id);
    news(room, `${target.name} sekarang jadi host`);
    broadcast(room);
  });

  on('me:look', { rate: [20, 10_000] }, ({ look }) => {
    user.look = cleanLook(look);
    broadcast(room);
  });

  on('me:audio', { rate: [20, 10_000] }, ({ audio }) => {
    demand(AUDIO_STATES.has(audio), 'Status tidak dikenal.');
    if (user.audio === audio) return;
    user.audio = audio;
    broadcast(room);
  });

  // ----- Titip cari: teman tanpa login mencari lewat browser peserta yang bersedia ----------
  on('me:lend', { rate: [10, 10_000] }, ({ lend }) => {
    if (user.lends === Boolean(lend)) return;
    user.lends = Boolean(lend);
    if (user.lends) news(room, `Semua orang bisa memilih lagu lewat akun ${user.name}`);
    if (room.current) planRadio(room);
    broadcast(room);
  });

  socket.on('catalog:search', async (payload, ack) => {
    if (typeof ack !== 'function') return;
    const q = String(payload?.q ?? '').trim().slice(0, 100);
    const offset = Number(payload?.offset ?? 0);
    if (!inRoom()) return ack({ error: 'Kamu belum masuk room.' });
    if (!q || !Number.isInteger(offset) || offset < 0 || offset > MAX_SEARCH_OFFSET) return ack({ error: 'Pencarian tidak valid.' });
    // Kuota Spotify dihitung per pemilik aplikasi, jadi dibatasi per orang dan per room.
    if (!allow('search', 12, 20_000) || !room.allowSearch('room', 60, 60_000)) return ack({ error: 'Terlalu banyak pencarian. Tunggu sebentar.' });
    const lender = room.lender();
    const helper = io.sockets.sockets.get(lender?.socketId);
    if (!helper) return ack({ error: 'Belum ada yang meminjamkan akun Spotify di room ini.' });
    const res = await helper.timeout(10_000).emitWithAck('catalog:lookup', { q, offset }).catch(() => null);
    if (!res) return ack({ error: `Browser ${lender.name} tidak menjawab. Coba lagi.` });
    if (res.error) return ack({ error: `Lewat akun ${lender.name}: ${String(res.error).slice(0, 200)}` });
    ack({ ok: true, ...cleanSearch(res) });
  });

  socket.on('lyrics:get', async (payload, ack) => {
    if (typeof ack !== 'function') return;
    if (!inRoom()) return ack({ error: 'Kamu belum masuk room.' });
    if (!allow('lyrics', 20, 20_000)) return ack({ error: 'Pelan-pelan, terlalu cepat.' });
    const item = room.current;
    if (!item || item.id !== payload?.itemId || item.source !== 'spotify') return ack({ error: 'Lagunya sudah berganti.' });
    const lyrics = await findLyrics(item).catch(() => null);
    ack(lyrics ? { ok: true, ...lyrics } : { error: 'Katalog lirik sedang tidak bisa dihubungi.' });
  });

  // ----- Antrean -----------------------------------------------------------
  on('queue:add', { rate: [12, 10_000] }, (payload) => {
    const song = cleanSong(payload);
    demand(song, 'Lagu ini tidak bisa ditambahkan.');
    demand(room.queue.length < MAX_QUEUE, 'Antrean sudah penuh.');
    demand(room.queue.filter((q) => q.addedById === user.id).length < MAX_PER_USER, `Maksimal ${MAX_PER_USER} lagu per orang di antrean.`);
    demand(![room.current, ...room.queue].some((q) => q?.trackId === song.trackId), 'Lagu ini sudah ada di antrean.');

    song.vibe ??= buildVibe(song);
    const item = room.addToQueue(user.id, song);
    const started = room.current === item;
    if (started) armSongTimer(room);
    planRadio(room);
    broadcast(room);
    if (song.source === 'spotify') {
      resolveVibe(room, item, socket.id).catch((err) => console.error('vibe', err));
      findLyrics(item).catch(() => {}); // disiapkan dari sekarang, supaya langsung ada saat gilirannya
    }
    return { started, place: started ? 0 : room.queue.indexOf(item) + 1 };
  });

  on('queue:remove', {}, ({ id }) => {
    const item = room.queue.find((q) => q.id === id);
    demand(item, 'Lagunya sudah tidak ada di antrean.');
    demand(item.addedById === user.id || user.id === room.hostId, 'Cuma pemilih lagu atau host yang bisa membatalkan.');
    room.removeFromQueue(id);
    planRadio(room);
    broadcast(room);
  });

  // ----- Pemutaran ---------------------------------------------------------
  on('player:toggle', { rate: [15, 5000], control: true }, ({ itemId, playing }) => {
    if (!room.current || itemId !== room.current.id) return;
    room.setPlaying(Boolean(playing));
    armSongTimer(room);
    news(room, playing ? `${user.name} melanjutkan lagu` : `${user.name} menjeda lagu`);
    broadcast(room);
  });

  on('player:seek', { rate: [15, 5000], control: true }, ({ itemId, positionMs }) => {
    demand(Number.isFinite(positionMs), 'Posisi tidak valid.');
    if (!room.current || itemId !== room.current.id) return;
    room.seek(positionMs);
    armSongTimer(room);
    broadcast(room);
  });

  on('player:skip', { rate: [10, 5000] }, ({ itemId }) => {
    if (!room.current || itemId !== room.current.id) return;
    const result = room.voteSkip(user.id);
    if (result === 'skip') {
      news(room, `“${room.current.title}” dilewati`);
      advance(room);
    } else {
      broadcast(room);
    }
    return { result };
  });

  // ----- Selera: mengarahkan lanjutan otomatis --------------------------------
  on('taste:set', { rate: [15, 10_000] }, ({ itemId, value }) => {
    if (!room.current || itemId !== room.current.id) return;
    demand([1, 0, -1].includes(value), 'Pilihan tidak dikenal.');
    demand(value !== -1 || !room.current.addedById, 'Ini pilihan teman, jadi tidak bisa ditolak. Usulkan lewati saja.');
    room.rate(user.id, value);
    room.radioStale = true;
    if (value !== -1) room.votes.delete(user.id);
    else {
      const { refuses } = direction(room.history, room.taste);
      room.radio = room.radio.filter((song) => !refuses(song));
      if (!room.votes.has(user.id) && room.voteSkip(user.id) === 'skip') {
        news(room, `“${room.current.title}” dilewati`);
        advance(room);
        return { skipped: true };
      }
    }
    planRadio(room);
    broadcast(room);
  });

  // ----- Vibes manual --------------------------------------------------------
  on('vibe:set', { rate: [20, 10_000], control: true }, ({ itemId, mood, bpm, offsetMs }) => {
    const item = room.find(itemId);
    demand(item, 'Lagunya sudah lewat.');
    const vibe = { ...item.vibe, source: 'manual' };
    if (mood !== undefined) {
      demand(Object.hasOwn(MOODS, mood), 'Vibes tidak dikenal.');
      vibe.mood = mood;
    }
    if (bpm !== undefined) {
      demand(bpm >= BPM_MIN && bpm <= BPM_MAX && Number.isFinite(offsetMs), 'Tempo tidak masuk akal. Ketuk lagi.');
      vibe.bpm = Math.round(bpm * 10) / 10;
      vibe.offsetMs = Math.round(offsetMs % (60000 / bpm));
    }
    item.vibe = vibe;
    if (item.source === 'spotify') rememberVibe(item.trackId, vibe);
    broadcast(room);
  });

  on('venue:set', { rate: [10, 10_000], control: true }, ({ venue }) => {
    demand(Object.hasOwn(VENUES, venue ?? ''), 'Lokasinya tidak dikenal.');
    if (room.settings.venue === venue) return;
    room.settings.venue = venue;
    news(room, `${user.name} memindahkan jogetnya ke ${VENUES[venue]}`);
    broadcast(room);
  });

  // ----- Interaksi di lantai joget -------------------------------------------
  on('floor:emote', { rate: [10, 5000] }, ({ emote }) => {
    demand(EMOTES.has(emote), 'Emote tidak dikenal.');
    io.to(room.code).emit('floor:emote', { userId: user.id, emote });
    room.cheer(user.id, emote);
    store?.touch();
  });

  on('floor:move', { rate: [10, 5000] }, ({ move }) => {
    demand(move === null || MOVES.has(move), 'Gerakan tidak dikenal.');
    const { leaderId } = room.dance;
    if (leaderId === user.id) {
      room.dance = { leaderId, move };
      return broadcast(room);
    }
    demand(!leaderId, `Lagi joget kompak, ikuti ${room.users.get(leaderId)?.name} dulu.`);
    io.to(room.code).emit('floor:move', { userId: user.id, move });
  });

  // ----- Joget kompak: satu orang memimpin, semua mengikuti --------------------
  on('dance:lead', { rate: [10, 10_000] }, ({ on: wanted }) => {
    const { leaderId } = room.dance;
    if (Boolean(wanted) === Boolean(leaderId) && (!wanted || leaderId === user.id)) return;
    if (wanted) demand(!leaderId, `${room.users.get(leaderId)?.name} sedang memimpin joget.`);
    else demand(leaderId === user.id || user.id === room.hostId, 'Cuma pemimpin joget atau host yang bisa menghentikannya.');
    room.dance = { leaderId: wanted ? user.id : null, move: null };
    news(room, wanted ? `${user.name} memimpin joget, semua ikut!` : 'Joget bebas lagi');
    broadcast(room);
  });

  on('floor:say', { rate: [6, 8000] }, ({ text }) => {
    const said = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (said) io.to(room.code).emit('floor:say', { userId: user.id, name: user.name, text: said, at: Date.now() });
  });
});

// ---------------------------------------------------------------------------
export function start(port = PORT) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => resolve(server.address().port));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  store = new Store(path.join(dataDir(), `server-${PORT}.json`), saved);
  start().then((port) => {
    // Baru dibaca setelah port didapat, supaya dua server tidak berebut berkas yang sama.
    restore(store.load());
    process.on('exit', () => store.flush());
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0));
    console.log(`\n  Jam Malam buka di http://127.0.0.1:${port}`);
    console.log(CLIENT_ID
      ? `  Spotify aktif. Redirect URI yang harus terdaftar: http://127.0.0.1:${port}/callback\n`
      : '  SPOTIFY_CLIENT_ID belum diisi, jadi baru kaset demo yang bisa diputar. Lihat README.\n');
  }, (err) => {
    console.error(err.code === 'EADDRINUSE' ? `Port ${PORT} sudah dipakai. Coba: PORT=4100 npm start` : err);
    process.exit(1);
  });
}
