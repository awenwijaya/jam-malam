// Logika room murni: tanpa socket dan tanpa timer, supaya mudah dites.
import crypto from 'node:crypto';
import { DEFAULT_VENUE } from '../public/js/shared/venues.js';

export const START_LEAD_MS = 1500; // jeda sebelum lagu mulai, supaya semua orang sempat bersiap
export const MAX_QUEUE = 100;
export const MAX_PER_USER = 25;
export const MAX_SINGERS = 4;
const MAX_HISTORY = 100;
const MAX_PLAYS = 300;
const MAX_MEMBERS = 300;
const HEARD_MS = 30_000; // lagu yang langsung dilewati tidak masuk rekap

export class Room {
  constructor(code, now = Date.now) {
    this.code = code;
    this.now = now;
    this.users = new Map();
    this.hostId = null;
    this.queue = [];
    this.radio = []; // lanjutan otomatis, dipakai hanya saat antrean kosong
    this.history = []; // yang sudah diputar, termasuk yang sekarang
    this.current = null;
    this.playback = { playing: false, positionMs: 0, updatedAt: now() };
    this.votes = new Set();
    this.settings = { hostOnly: false, karaoke: false, autoplay: true, locked: false, venue: DEFAULT_VENUE };
    this.singers = new Set(); // yang memegang mic untuk lagu sekarang
    this.dance = { leaderId: null, move: null }; // joget kompak: semua mengikuti satu orang
    this.members = new Map(); // yang pernah masuk: boleh kembali walau room dikunci
    this.banned = new Set();
    this.awaitedHostId = null; // host sebelum server dimatikan; perannya kembali saat ia datang lagi
    this.taste = new Map(); // trackId -> { song, up, down }
    this.radioStale = false; // selera berubah, lanjutan perlu disusun ulang
    this.plays = []; // untuk rekap
    this.seq = 0;
  }

  // ----- Peserta -----------------------------------------------------------
  addUser(user) {
    const lastRound = this.members.get(user.id)?.lastRound ?? -1;
    this.users.set(user.id, { ...user, online: true, lastRound, joinedAt: this.now(), audio: 'senyap', lends: false });
    this.remember(user.id);
    if (!this.hostId || !this.users.has(this.hostId) || this.awaitedHostId === user.id) this.hostId = user.id;
    if (this.awaitedHostId === user.id) this.awaitedHostId = null;
    return this.users.get(user.id);
  }

  remember(id) {
    const { name, look, lastRound } = this.users.get(id);
    this.members.delete(id);
    this.members.set(id, { name, look, lastRound });
    if (this.members.size > MAX_MEMBERS) this.members.delete(this.members.keys().next().value);
  }

  setHost(id) {
    this.hostId = id;
    this.awaitedHostId = null;
  }

  /** Alasan seseorang tidak boleh masuk, atau null kalau boleh. */
  refusal(id) {
    if (this.banned.has(id)) return 'Host sudah mengeluarkanmu dari room ini.';
    if (this.settings.locked && !this.members.has(id)) return 'Room ini sedang dikunci. Minta host membukanya dulu.';
    return null;
  }

  /** Room ikut dikunci: tanpa itu, yang dikeluarkan tinggal membuka tab baru untuk masuk lagi. */
  kick(id) {
    this.removeUser(id);
    this.members.delete(id);
    this.banned.add(id);
    this.queue = this.queue.filter((q) => q.addedById !== id);
    this.settings.locked = true;
  }

  removeUser(id) {
    if (this.users.has(id)) this.remember(id);
    this.users.delete(id);
    if (this.dance.leaderId === id) this.dance = { leaderId: null, move: null };
    this.votes.delete(id);
    this.singers.delete(id);
    if (this.hostId !== id) return false;
    const rest = [...this.users.values()].sort((a, b) => a.joinedAt - b.joinedAt);
    this.hostId = (rest.find((u) => u.online) ?? rest[0])?.id ?? null;
    return true;
  }

  onlineCount() {
    return [...this.users.values()].filter((u) => u.online).length;
  }

  /** Peserta yang akun Spotify-nya dipakai mencari oleh teman yang belum login. Host didahulukan. */
  lender() {
    const willing = [...this.users.values()].filter((u) => u.online && u.lends).sort((a, b) => a.joinedAt - b.joinedAt);
    return willing.find((u) => u.id === this.hostId) ?? willing[0] ?? null;
  }

  canControl(userId) {
    return !this.settings.hostOnly || userId === this.hostId;
  }

  // ----- Antrean bergiliran --------------------------------------------------
  // Tiap lagu masuk ke "putaran". Lagu ke-2 dari orang yang sama masuk putaran berikutnya,
  // jadi orang yang memborong 10 lagu tidak menutup giliran orang lain.
  addToQueue(userId, song) {
    const user = this.users.get(userId);
    const round = Math.max(this.current?.round ?? 0, user.lastRound + 1);
    user.lastRound = round;
    const item = { ...song, id: crypto.randomUUID(), addedById: userId, addedByName: user.name, round, seq: this.seq++ };
    if (!this.current) {
      this.playItem(item);
      return item;
    }
    this.queue.push(item);
    this.queue.sort((a, b) => a.round - b.round || a.seq - b.seq);
    return item;
  }

  removeFromQueue(itemId) {
    const i = this.queue.findIndex((q) => q.id === itemId);
    if (i === -1) return null;
    const [item] = this.queue.splice(i, 1);
    this.repackRounds(item.addedById);
    return item;
  }

  // Setelah ada lagu dihapus, lagu lain milik orang itu maju mengisi putaran yang kosong.
  repackRounds(userId) {
    const user = this.users.get(userId);
    let round = this.current ? this.current.round + (this.current.addedById === userId ? 1 : 0) : 0;
    let last = round - 1;
    for (const item of this.queue.filter((q) => q.addedById === userId)) {
      item.round = Math.min(item.round, round);
      last = item.round;
      round = item.round + 1;
    }
    if (user) user.lastRound = last;
    this.queue.sort((a, b) => a.round - b.round || a.seq - b.seq);
  }

  find(itemId) {
    return [this.current, ...this.queue, ...this.radio].find((q) => q?.id === itemId);
  }

  // ----- Karaoke -------------------------------------------------------------
  /** @returns false kalau semua mic sudah terpakai */
  setMic(userId, on) {
    if (!on) this.singers.delete(userId);
    else if (!this.singers.has(userId) && this.singers.size >= MAX_SINGERS) return false;
    else this.singers.add(userId);
    return true;
  }

  // ----- Pemutaran ---------------------------------------------------------
  playItem(item) {
    this.countHeard();
    this.current = item ?? null;
    if (item) this.logPlay(item);
    if (item) this.history = [...this.history, item].slice(-MAX_HISTORY);
    if (item?.addedById) {
      this.radio = []; // pilihan orang menentukan arah lanjutan yang baru
      this.radioStale = false;
    }
    this.votes.clear();
    // Mic otomatis pindah ke pemilih lagu, kalau orangnya masih ada.
    this.singers = new Set(this.users.has(item?.addedById) ? [item.addedById] : []);
    this.playback = item
      ? { playing: true, positionMs: 0, updatedAt: this.now() + START_LEAD_MS }
      : { playing: false, positionMs: 0, updatedAt: this.now() };
  }

  next() {
    this.playItem(this.queue.shift() ?? this.nextFromRadio());
    return this.current;
  }

  // ----- Lanjut otomatis ------------------------------------------------------
  setRadio(songs) {
    this.radioStale = false;
    this.radio = songs.map((song) => ({ ...song, id: crypto.randomUUID(), addedById: null, addedByName: null }));
  }

  nextFromRadio() {
    const item = this.settings.autoplay ? this.radio.shift() : null;
    return item && Object.assign(item, { round: this.current?.round ?? 0, seq: this.seq++ });
  }

  needsRadio() {
    return this.settings.autoplay && !this.queue.length && (!this.radio.length || this.radioStale) && this.history.length > 0 && this.onlineCount() > 0;
  }

  position() {
    const { playing, positionMs, updatedAt } = this.playback;
    if (!playing) return positionMs;
    return Math.max(0, positionMs + this.now() - updatedAt);
  }

  setPlaying(playing) {
    this.countHeard();
    this.playback = { playing, positionMs: this.position(), updatedAt: this.now() };
  }

  seek(positionMs) {
    const max = this.current ? this.current.durationMs - 500 : 0;
    this.countHeard();
    this.playback = { ...this.playback, positionMs: Math.min(Math.max(0, positionMs), max), updatedAt: this.now() };
  }

  remainingMs() {
    return this.current && this.playback.playing ? this.current.durationMs - this.playback.positionMs + this.playback.updatedAt - this.now() : null;
  }

  // ----- Selera: mengarahkan lanjutan otomatis ----------------------------------
  /** @param value 1 = lebih banyak yang begini, -1 = jangan lagi, 0 = batal */
  rate(userId, value) {
    const { trackId } = this.current;
    const entry = this.taste.get(trackId) ?? { song: this.current, up: new Set(), down: new Set() };
    entry.up.delete(userId);
    entry.down.delete(userId);
    if (value > 0) entry.up.add(userId);
    if (value < 0) entry.down.add(userId);
    if (entry.up.size || entry.down.size) this.taste.set(trackId, entry);
    else this.taste.delete(trackId);
  }

  // ----- Rekap -----------------------------------------------------------------
  logPlay({ id, title, artists, cover, durationMs, addedById, addedByName }) {
    this.plays.push({ id, title, artists, cover, durationMs, byId: addedById, by: addedByName, heardMs: 0, cheers: new Set() });
    this.plays = this.plays.slice(-MAX_PLAYS);
  }

  /** Lama lagu sekarang benar-benar berputar sejak terakhir dihitung. */
  unheardMs() {
    return this.current && this.playback.playing ? Math.max(0, this.now() - this.playback.updatedAt) : 0;
  }

  /** Dipanggil tepat sebelum pemutaran berubah. */
  countHeard() {
    if (this.current) this.plays.at(-1).heardMs += this.unheardMs();
  }

  /** Satu orang dihitung sekali per jenis emote per lagu, supaya memencet terus tidak mengubah pemenang. */
  cheer(userId, emote) {
    if (this.current) this.plays.at(-1).cheers.add(`${userId}:${emote}`);
  }

  recap() {
    const people = new Map();
    const person = (id) => {
      const known = this.users.get(id) ?? this.members.get(id);
      if (!known) return null; // sudah dikeluarkan, atau terlalu lama pergi
      if (!people.has(id)) people.set(id, { id, name: known.name, look: known.look, songs: 0, cheers: 0, given: 0 });
      return people.get(id);
    };
    const songs = [];
    for (const play of this.plays) {
      const now = play.id === this.current?.id;
      const heardMs = play.heardMs + (now ? this.unheardMs() : 0);
      if (!now && heardMs < Math.min(HEARD_MS, play.durationMs / 2)) continue;
      const fans = [...play.cheers].map((c) => c.split(':')[0]).filter((id) => id !== play.byId);
      for (const id of fans) if (person(id)) person(id).given++;
      const picker = play.byId && person(play.byId);
      if (picker) {
        picker.songs++;
        picker.cheers += fans.length;
      }
      const { id, title, artists, cover, byId, by } = play;
      songs.push({ id, title, artists, cover, byId, by, heardMs, cheers: fans.length, now });
    }
    const best = (list, ...keys) => list.reduce((a, b) => (keys.map((k) => k(b) - k(a)).find((d) => d) > 0 ? b : a), list[0]) ?? null;
    const all = [...people.values()];
    return {
      songs,
      totalMs: songs.reduce((sum, s) => sum + s.heardMs, 0),
      dj: best(all.filter((p) => p.cheers), (p) => p.cheers, (p) => -p.songs),
      hit: best(songs.filter((s) => s.cheers), (s) => s.cheers),
      busiest: best(all.filter((p) => p.songs > 1), (p) => p.songs),
      loudest: best(all.filter((p) => p.given), (p) => p.given),
    };
  }

  // ----- Disimpan ke disk --------------------------------------------------------
  snapshot() {
    for (const id of this.users.keys()) this.remember(id);
    const plays = this.plays.map((p) => ({ ...p, cheers: [...p.cheers] }));
    if (this.current) plays.at(-1).heardMs += this.unheardMs();
    return {
      code: this.code, settings: this.settings, queue: this.queue, radio: this.radio, history: this.history, current: this.current, seq: this.seq,
      positionMs: this.position(), hostId: this.awaitedHostId ?? this.hostId, members: [...this.members], banned: [...this.banned], plays,
      taste: [...this.taste].map(([id, t]) => [id, { song: t.song, up: [...t.up], down: [...t.down] }]),
    };
  }

  /** Room kembali tanpa peserta dan dalam keadaan dijeda, supaya tidak tiba-tiba bersuara. */
  static restore(data, now = Date.now) {
    const room = new Room(data.code, now);
    const { queue, radio, history, current, seq } = data;
    Object.assign(room, { queue, radio, history, current, seq });
    Object.assign(room.settings, data.settings);
    room.awaitedHostId = data.hostId;
    room.members = new Map(data.members);
    room.banned = new Set(data.banned);
    room.plays = data.plays.map((p) => ({ ...p, cheers: new Set(p.cheers) }));
    room.taste = new Map(data.taste.map(([id, t]) => [id, { song: t.song, up: new Set(t.up), down: new Set(t.down) }]));
    room.playback = { playing: false, positionMs: data.positionMs, updatedAt: now() };
    return room;
  }

  // ----- Lewati lagu ---------------------------------------------------------
  votesNeeded() {
    return Math.floor(this.onlineCount() / 2) + 1;
  }

  /** @returns {'skip'|'voted'|'unvoted'} */
  voteSkip(userId) {
    if (userId === this.hostId || userId === this.current?.addedById) return 'skip';
    if (this.votes.delete(userId)) return 'unvoted';
    this.votes.add(userId);
    return this.votePassed() ? 'skip' : 'voted';
  }

  votePassed() {
    const count = [...this.votes].filter((id) => this.users.get(id)?.online).length;
    return count > 0 && count >= this.votesNeeded();
  }

  publicState() {
    return {
      code: this.code,
      hostId: this.hostId,
      settings: this.settings,
      users: [...this.users.values()].map(({ id, name, look, device, online, audio, lends, joinedAt }) => ({ id, name, look, device, online, audio, lends, joinedAt })),
      lenderId: this.lender()?.id ?? null,
      queue: this.queue,
      upNext: this.settings.autoplay && !this.queue.length ? this.radio[0] ?? null : null,
      current: this.current,
      playback: this.playback,
      singers: [...this.singers],
      dance: this.dance,
      taste: { up: [...(this.taste.get(this.current?.trackId)?.up ?? [])], down: [...(this.taste.get(this.current?.trackId)?.down ?? [])] },
      votes: [...this.votes],
      votesNeeded: this.votesNeeded(),
      serverTime: this.now(),
    };
  }
}
