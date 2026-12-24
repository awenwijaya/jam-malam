// Menyelaraskan suara di browser ini dengan jam room. Server = acuan, browser hanya mengikuti.
import { ChipPlayer } from './chiptune.js';

const CHECK_MS = 2000;
const MAX_DRIFT_MS = 700;
const SEEK_COOLDOWN_MS = 6000;
const REPLAY_COOLDOWN_MS = 8000;

export class Engine extends EventTarget {
  constructor(socket, spotify) {
    super();
    this.socket = socket;
    this.spotify = spotify;
    this.chip = new ChipPlayer();
    this.offset = 0;
    this.current = null;
    this.playback = { playing: false, positionMs: 0, updatedAt: 0 };
    this.muted = false;
    this.volume = 1;
    this.loaded = null; // id lagu yang sudah kita perintahkan ke Spotify
    this.problem = '';
    this.taken = false; // Spotify sedang dipakai di perangkat lain
    this.needsTap = false;
    spotify.addEventListener('status', () => {
      if (spotify.status === 'siap') this.loaded = null;
      this.apply();
    });
    spotify.addEventListener('blocked', () => this.setNeedsTap(true));
    // Status izin suara baru pasti sesaat setelah AudioContext dibuat.
    this.chip.onstate = () => { if (this.chip.playing) this.setNeedsTap(this.chip.blocked); };
    setInterval(() => this.check(), CHECK_MS);
  }

  // ----- Jam bersama -----------------------------------------------------------
  async syncClock() {
    const samples = [];
    for (let i = 0; i < 6; i++) {
      const sent = Date.now();
      const server = await this.socket.timeout(4000).emitWithAck('time:ping').catch(() => null);
      const got = Date.now();
      if (server) samples.push({ rtt: got - sent, offset: server - (sent + got) / 2 });
    }
    samples.sort((a, b) => a.rtt - b.rtt);
    if (samples[0]) this.offset = samples[0].offset;
  }
  now() {
    return Date.now() + this.offset;
  }
  /** Posisi mentah: negatif berarti lagu belum mulai (aba-aba 1,5 detik). */
  rawPosition() {
    const { playing, positionMs, updatedAt } = this.playback;
    return playing ? positionMs + this.now() - updatedAt : positionMs;
  }
  position() {
    return Math.min(Math.max(0, this.rawPosition()), this.current?.durationMs ?? 0);
  }

  // ----- Mengikuti state room ----------------------------------------------------
  update(state) {
    const changed = this.current?.id !== state.current?.id;
    this.current = state.current;
    this.playback = state.playback;
    if (changed) {
      this.problem = '';
      this.taken = false;
    }
    this.apply();
  }

  stop() {
    this.current = null;
    this.playback = { playing: false, positionMs: 0, updatedAt: 0 };
    this.apply();
  }

  setMuted(muted) {
    this.muted = muted;
    this.loaded = null;
    this.apply();
  }

  setVolume(v) {
    this.volume = v;
    this.chip.setVolume(v);
    this.spotify.setVolume(v);
    this.changed();
  }

  async unlock() {
    this.spotify.unlock();
    const { needsTap } = this;
    if (!needsTap && !this.chip.blocked) return;
    await this.chip.unlock();
    if (needsTap) {
      this.setNeedsTap(false);
      this.loaded = null;
    }
    this.apply();
  }

  setNeedsTap(v) {
    if (this.needsTap === v) return;
    this.needsTap = v;
    this.changed();
  }

  /** Sumber suara yang benar-benar terdengar di browser ini. */
  get audio() {
    if (!this.current || this.muted || this.needsTap || this.volume === 0) return 'senyap';
    if (this.current.source === 'demo') return 'demo';
    return this.spotify.status === 'siap' && !this.problem && !this.taken ? 'spotify' : 'senyap';
  }

  changed() {
    this.dispatchEvent(new Event('change'));
  }

  apply() {
    clearTimeout(this.startTimer);
    const song = this.current;
    const wanted = song && this.playback.playing && !this.muted;
    if (!wanted) {
      this.chip.pause();
      this.pauseSpotify();
      return this.changed();
    }
    const raw = this.rawPosition();
    if (raw < 0) {
      // Lagu sebelumnya berhenti dulu, lalu semua orang mulai di detik yang sama.
      this.chip.pause();
      this.pauseSpotify();
      this.startTimer = setTimeout(() => this.apply(), -raw);
      return this.changed();
    }
    if (song.source === 'demo') {
      this.pauseSpotify();
      this.chip.play(song.trackId, raw);
      this.setNeedsTap(this.chip.blocked);
    } else {
      this.chip.pause();
      if (this.spotify.status === 'siap' && this.loaded !== song.id && !this.taken) this.startSpotify(song);
      else if (this.loaded === song.id) this.check(true);
    }
    this.changed();
  }

  // ----- Spotify -----------------------------------------------------------------
  async startSpotify(song) {
    this.loaded = song.id;
    this.startedAt = performance.now();
    this.problem = '';
    try {
      await this.spotify.play(song.uri, this.position());
      this.lost = 0;
    } catch (err) {
      if (this.current?.id !== song.id) return;
      this.problem = err.status === 403 || err.status === 400 ? 'Lagu ini tidak bisa diputar di akun Spotify-mu.' : err.message;
      this.changed();
    }
  }

  async pauseSpotify() {
    if (!this.loaded || !this.spotify.player) return;
    this.loaded = null;
    await this.spotify.player.pause().catch(() => {});
  }

  takeOver() {
    this.taken = false;
    this.problem = '';
    this.loaded = null;
    this.apply();
  }

  async check(immediate = false) {
    const song = this.current;
    const { player } = this.spotify;
    if (!song || song.source !== 'spotify' || !this.playback.playing || this.muted || this.loaded !== song.id || !player || this.problem) return;
    const sinceStart = performance.now() - this.startedAt;
    if (sinceStart < 1500) return;
    if (song.durationMs - this.position() < 2500) return; // sebentar lagi ganti lagu, biarkan

    const state = await player.getCurrentState().catch(() => null);
    if (this.current?.id !== song.id || this.loaded !== song.id) return;
    if (!state) {
      this.lost = (this.lost ?? 0) + 1;
      if (this.lost >= 3 && sinceStart > REPLAY_COOLDOWN_MS) {
        this.taken = true;
        this.loaded = null;
        this.changed();
      }
      return;
    }
    this.lost = 0;
    const track = state.track_window.current_track;
    const same = track && (track.uri === song.uri || track.linked_from?.uri === song.uri || track.name === song.title);
    if (!same) {
      if (sinceStart > REPLAY_COOLDOWN_MS) this.startSpotify(song);
      return;
    }
    if (state.paused) {
      if (!this.needsTap) await player.resume().catch(() => {});
      return;
    }
    const drift = this.position() - state.position;
    const cooled = performance.now() - (this.soughtAt ?? -Infinity) > SEEK_COOLDOWN_MS;
    if (Math.abs(drift) > MAX_DRIFT_MS && (cooled || immediate)) {
      this.soughtAt = performance.now();
      await player.seek(Math.max(0, this.position() + 120)).catch(() => {});
    }
  }
}
