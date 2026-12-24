// Logika room murni: tanpa socket dan tanpa timer, supaya mudah dites.
import crypto from 'node:crypto';

export const START_LEAD_MS = 1500; // jeda sebelum lagu mulai, supaya semua orang sempat bersiap
export const MAX_QUEUE = 100;
export const MAX_PER_USER = 25;
export const MAX_SINGERS = 4;
const MAX_HISTORY = 100;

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
    this.settings = { hostOnly: false, karaoke: false, autoplay: true };
    this.singers = new Set(); // yang memegang mic untuk lagu sekarang
    this.seq = 0;
  }

  // ----- Peserta -----------------------------------------------------------
  addUser(user) {
    this.users.set(user.id, { ...user, online: true, lastRound: -1, joinedAt: this.now(), audio: 'senyap', lends: false });
    if (!this.hostId || !this.users.has(this.hostId)) this.hostId = user.id;
    return this.users.get(user.id);
  }

  removeUser(id) {
    this.users.delete(id);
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
    this.current = item ?? null;
    if (item) this.history = [...this.history, item].slice(-MAX_HISTORY);
    if (item?.addedById) this.radio = []; // pilihan orang menentukan arah lanjutan yang baru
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
    this.radio = songs.map((song) => ({ ...song, id: crypto.randomUUID(), addedById: null, addedByName: null }));
  }

  nextFromRadio() {
    const item = this.settings.autoplay ? this.radio.shift() : null;
    return item && Object.assign(item, { round: this.current?.round ?? 0, seq: this.seq++ });
  }

  needsRadio() {
    return this.settings.autoplay && !this.queue.length && !this.radio.length && this.history.length > 0 && this.onlineCount() > 0;
  }

  position() {
    const { playing, positionMs, updatedAt } = this.playback;
    if (!playing) return positionMs;
    return Math.max(0, positionMs + this.now() - updatedAt);
  }

  setPlaying(playing) {
    this.playback = { playing, positionMs: this.position(), updatedAt: this.now() };
  }

  seek(positionMs) {
    const max = this.current ? this.current.durationMs - 500 : 0;
    this.playback = { ...this.playback, positionMs: Math.min(Math.max(0, positionMs), max), updatedAt: this.now() };
  }

  remainingMs() {
    return this.current && this.playback.playing ? this.current.durationMs - this.playback.positionMs + this.playback.updatedAt - this.now() : null;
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
      votes: [...this.votes],
      votesNeeded: this.votesNeeded(),
      serverTime: this.now(),
    };
  }
}
