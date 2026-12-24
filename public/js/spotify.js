// Semua urusan Spotify ada di browser masing-masing peserta: login (PKCE), katalog, pemutar.
// Token tidak pernah dikirim ke server Jam Malam.

import { inMacApp, MAC_STATE, MAC_CALLBACK } from './mac.js';

const AUTH = 'https://accounts.spotify.com';
const API = 'https://api.spotify.com/v1';
const SDK = 'https://sdk.scdn.co/spotify-player.js';
const TOKEN_KEY = 'jm.spotify';
const LOGIN_KEY = 'jm.login';
const PASTE_STATE = 'salin-';

// Tiga yang pertama syarat Web Playback SDK; sisanya untuk membaca koleksi & mengatur pemutar.
const SCOPES = [
  'streaming', 'user-read-email', 'user-read-private',
  'user-read-playback-state', 'user-modify-playback-state',
  'user-library-read', 'playlist-read-private', 'user-top-read', 'user-read-recently-played',
];

export class SpotifyError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.status = status;
  }
}

const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomText = (n) => base64url(crypto.getRandomValues(new Uint8Array(n)));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function toSong(track) {
  if (!track?.uri || track.type !== 'track' || track.is_local || track.is_playable === false) return null;
  const images = [...(track.album?.images ?? [])].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  return {
    source: 'spotify',
    uri: track.uri,
    trackId: track.id,
    title: track.name,
    artists: track.artists.map((a) => a.name),
    durationMs: track.duration_ms,
    cover: (images.find((i) => i.width >= 200) ?? images.at(-1))?.url ?? null,
    thumb: images[0]?.url ?? null,
  };
}

export class Spotify extends EventTarget {
  /** loginOrigins: alamat yang terdaftar di Dashboard Spotify, yang pertama selalu 127.0.0.1. */
  constructor(clientId, loginOrigins = [location.origin]) {
    super();
    this.clientId = clientId;
    this.loginOrigins = loginOrigins;
    this.onpaste = null; // menampilkan login "salin alamat"
    this.saved = this.read();
    this.deviceId = null;
    this.player = null;
    this.volume = 0.7;
    this.status = 'mati'; // mati | menyambung | siap | gagal
    this.problem = '';
  }

  // ----- Login ---------------------------------------------------------------
  /** Spotify hanya menerima alamat balik HTTPS atau http://127.0.0.1. */
  get canLogin() {
    return Boolean(this.clientId) && isSecureContext && location.hostname !== 'localhost';
  }
  get connected() {
    return Boolean(this.clientId && this.saved);
  }
  get redirectUri() {
    return `${this.registered ? location.origin : this.loginOrigins[0]}/callback`;
  }
  /** Link sementara tidak mungkin didaftarkan, jadi di sana login meminjam alamat 127.0.0.1. */
  get registered() {
    return this.loginOrigins.includes(location.origin);
  }

  read() {
    try {
      const saved = JSON.parse(localStorage.getItem(TOKEN_KEY));
      return saved?.clientId === this.clientId ? saved : null;
    } catch {
      return null;
    }
  }

  store(json) {
    this.saved = {
      clientId: this.clientId,
      access: json.access_token,
      refresh: json.refresh_token ?? this.saved?.refresh,
      expires: Date.now() + json.expires_in * 1000,
    };
    localStorage.setItem(TOKEN_KEY, JSON.stringify(this.saved));
  }

  async login() {
    const verifier = randomText(64);
    const paste = !this.registered && !inMacApp;
    const state = (inMacApp ? MAC_STATE : paste ? PASTE_STATE : '') + randomText(16);
    sessionStorage.setItem(LOGIN_KEY, JSON.stringify({ verifier, state, back: location.pathname, redirect: this.redirectUri }));
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const query = new URLSearchParams({
      client_id: this.clientId, response_type: 'code', redirect_uri: this.redirectUri, state,
      scope: SCOPES.join(' '), code_challenge_method: 'S256', code_challenge: base64url(new Uint8Array(digest)),
    });
    const url = `${AUTH}/authorize?${query}`;
    if (paste) this.onpaste({ url, prefix: `${this.redirectUri}?code=` });
    else location.assign(url);
  }

  /** Dipanggil di /callback. Mengembalikan alamat halaman sebelum login. */
  async finishLogin() {
    const query = new URLSearchParams(location.search);
    const pending = JSON.parse(sessionStorage.getItem(LOGIN_KEY) ?? 'null');
    // Login dimulai di app Mac: browser ini tidak punya kuncinya (PKCE), jadi hasilnya diteruskan ke app.
    if (!inMacApp && !pending && query.get('state')?.startsWith(MAC_STATE)) return { handoff: `${MAC_CALLBACK}?${query}` };
    // Login dari link internet: alamat halaman ini yang harus disalin kembali ke sana.
    if (!pending && query.get('state')?.startsWith(PASTE_STATE)) return { paste: location.href };
    sessionStorage.removeItem(LOGIN_KEY);
    const back = pending?.back ?? '/';
    history.replaceState(null, '', back);
    return { back, error: await this.redeem(query, pending) };
  }

  /** Alamat yang ditempel dari tab Spotify. Mengembalikan pesan kesalahan, atau null kalau berhasil. */
  async finishPaste(address) {
    const query = URL.canParse(address.trim()) ? new URL(address.trim()).searchParams : null;
    if (!query?.get('state')) return 'Itu bukan alamat dari Spotify. Salin seluruh isi kolom alamatnya.';
    const error = await this.redeem(query, JSON.parse(sessionStorage.getItem(LOGIN_KEY) ?? 'null'));
    if (error) return error;
    sessionStorage.removeItem(LOGIN_KEY);
    this.startPlayer();
    return null;
  }

  /** Menukar kode dari Spotify dengan token. */
  async redeem(query, pending) {
    if (!pending || pending.state !== query.get('state')) return 'Login Spotify kedaluwarsa. Coba sekali lagi.';
    if (query.get('error')) return query.get('error') === 'access_denied' ? 'Login Spotify dibatalkan.' : `Spotify menolak login (${query.get('error')}).`;
    try {
      await this.requestToken({ grant_type: 'authorization_code', code: query.get('code'), redirect_uri: pending.redirect, code_verifier: pending.verifier });
      return null;
    } catch (err) {
      return err.message;
    }
  }

  async requestToken(fields) {
    let res;
    try {
      res = await fetch(`${AUTH}/api/token`, { method: 'POST', body: new URLSearchParams({ client_id: this.clientId, ...fields }) });
    } catch {
      throw new SpotifyError('Tidak bisa menghubungi Spotify. Cek koneksi internetmu.');
    }
    const json = await res.json().catch(() => ({}));
    if (res.ok) return this.store(json);
    if (json.error === 'invalid_grant') {
      this.logout();
      throw new SpotifyError('Sesi Spotify habis. Sambungkan lagi.', 401);
    }
    throw new SpotifyError(`Spotify menolak permintaan (${json.error ?? res.status}).`, res.status);
  }

  async token(force = false) {
    if (!this.saved) throw new SpotifyError('Spotify belum tersambung.', 401);
    if (!force && this.saved.expires - Date.now() > 60_000) return this.saved.access;
    // Satu refresh untuk semua tab: refresh token bisa berganti dan yang lama langsung mati.
    const before = this.saved.access;
    await navigator.locks.request('jm-spotify-token', async () => {
      this.saved = this.read();
      if (!this.saved) throw new SpotifyError('Spotify belum tersambung.', 401);
      if (this.saved.access !== before && this.saved.expires - Date.now() > 60_000) return;
      await this.requestToken({ grant_type: 'refresh_token', refresh_token: this.saved.refresh });
    });
    return this.saved.access;
  }

  logout() {
    localStorage.removeItem(TOKEN_KEY);
    this.saved = null;
    this.player?.disconnect();
    this.player = null;
    this.deviceId = null;
    this.setStatus('mati');
  }

  // ----- Web API ---------------------------------------------------------------
  async api(path, { method = 'GET', query, body, retried = false } = {}) {
    const url = new URL(API + path);
    for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined) url.searchParams.set(k, v);
    let res;
    try {
      res = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${await this.token(retried)}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body && JSON.stringify(body),
      });
    } catch (err) {
      if (err instanceof SpotifyError) throw err;
      throw new SpotifyError('Tidak bisa menghubungi Spotify. Cek koneksi internetmu.');
    }
    if (res.ok) return res.status === 204 ? null : res.json().catch(() => null);
    if (res.status === 401 && !retried) return this.api(path, { method, query, body, retried: true });

    const text = await res.text();
    if (res.status === 429) {
      const seconds = Number(res.headers.get('Retry-After')) || 0;
      if (/QUOTA_EXCEEDED/.test(text)) throw new SpotifyError('Kuota Spotify untuk aplikasi ini habis. Coba lagi nanti.', 429);
      if (!retried && seconds > 0 && seconds <= 5) {
        await wait(seconds * 1000);
        return this.api(path, { method, query, body, retried: true });
      }
      throw new SpotifyError(`Spotify minta jeda${seconds ? ` ${seconds} detik` : ''}. Coba lagi sebentar.`, 429);
    }
    if (res.status === 403 && method === 'GET') {
      throw new SpotifyError('Akun Spotify ini belum didaftarkan. Minta pemilik aplikasi menambahkan emailmu di Dashboard Spotify, bagian User Management.', 403);
    }
    throw new SpotifyError(`Spotify menjawab ${res.status}.`, res.status);
  }

  page(json, pick) {
    return { songs: (json.items ?? []).map((i) => toSong(pick(i))).filter(Boolean), next: json.next ? json.offset + json.limit : null };
  }
  async search(q, offset = 0) {
    const json = await this.api('/search', { query: { q, type: 'track', limit: 10, offset } });
    return this.page(json.tracks, (t) => t);
  }
  /** Lagu yang sudah disiapkan Spotify sesudah lagu ini di pemutar kita. Kosong kalau pemutarnya sedang memutar yang lain. */
  async lineup(uri) {
    const json = await this.api('/me/player/queue');
    const playing = json?.currently_playing;
    if (playing?.uri !== uri && playing?.linked_from?.uri !== uri) return [];
    return (json.queue ?? []).map(toSong).filter(Boolean);
  }
  async liked(offset = 0) {
    return this.page(await this.api('/me/tracks', { query: { limit: 50, offset } }), (i) => i.track);
  }
  async top() {
    return this.page(await this.api('/me/top/tracks', { query: { limit: 50, time_range: 'short_term' } }), (t) => t);
  }
  async recent() {
    const page = this.page(await this.api('/me/player/recently-played', { query: { limit: 50 } }), (i) => i.track);
    const seen = new Set();
    return { songs: page.songs.filter((s) => !seen.has(s.uri) && seen.add(s.uri)), next: null };
  }
  async playlists(offset = 0) {
    const json = await this.api('/me/playlists', { query: { limit: 50, offset } });
    return {
      lists: json.items.filter(Boolean).map((p) => ({ id: p.id, name: p.name, cover: p.images?.at(-1)?.url ?? null, total: (p.items ?? p.tracks)?.total ?? null })),
      next: json.next ? offset + json.limit : null,
    };
  }
  async playlistSongs(id, offset = 0) {
    try {
      return this.page(await this.api(`/playlists/${encodeURIComponent(id)}/items`, { query: { limit: 100, offset } }), (i) => i.item ?? i.track);
    } catch (err) {
      if (err.status === 403 || err.status === 404) throw new SpotifyError('Spotify hanya membuka isi playlist buatanmu sendiri. Cari lagunya lewat pencarian.', err.status);
      throw err;
    }
  }

  // ----- Pemutar (Web Playback SDK) ----------------------------------------------
  setStatus(status, problem = '') {
    this.status = status;
    this.problem = problem;
    this.dispatchEvent(new Event('status'));
  }

  async startPlayer() {
    if (this.player || !this.connected) return;
    this.setStatus('menyambung');
    try {
      await loadSdk();
    } catch {
      return this.setStatus('gagal', 'Pemutar Spotify gagal dimuat. Matikan pemblokir iklan lalu muat ulang.');
    }
    const player = new window.Spotify.Player({
      name: 'Jam Malam',
      volume: this.volume,
      getOAuthToken: (cb) => this.token().then(cb, (err) => this.setStatus('gagal', err.message)),
    });
    this.player = player;
    player.addListener('ready', ({ device_id: id }) => {
      this.deviceId = id;
      this.setStatus('siap');
    });
    player.addListener('not_ready', () => {
      this.deviceId = null;
      this.setStatus('menyambung');
    });
    const fail = (message) => () => this.setStatus('gagal', message);
    player.addListener('initialization_error', fail('Browser ini tidak didukung pemutar Spotify. Coba Chrome, Edge, Firefox, atau Safari terbaru.'));
    player.addListener('authentication_error', fail('Spotify menolak akses pemutar. Putuskan lalu sambungkan lagi akunmu.'));
    player.addListener('account_error', fail('Memutar lagu butuh Spotify Premium. Kamu tetap bisa memilih lagu dan ikut joget.'));
    player.addListener('autoplay_failed', () => this.dispatchEvent(new Event('blocked')));
    if (!(await player.connect()) && this.status === 'menyambung') this.setStatus('gagal', 'Pemutar Spotify tidak mau tersambung. Muat ulang halaman.');
  }

  /** Harus dipanggil dari klik/ketukan pengguna supaya browser mengizinkan suara. */
  unlock() {
    if (!this.player || this.unlocked === this.player) return;
    this.unlocked = this.player;
    this.player.activateElement?.();
  }

  setVolume(v) {
    this.volume = v;
    this.player?.setVolume(v).catch(() => {});
  }

  async play(uri, positionMs) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.api('/me/player/play', { method: 'PUT', query: { device_id: this.deviceId }, body: { uris: [uri], position_ms: Math.max(0, Math.round(positionMs)) } });
      } catch (err) {
        // Perangkat yang baru siap kadang belum dikenali beberapa detik pertama.
        if (![404, 500, 502, 503].includes(err.status) || attempt >= 3) throw err;
        await wait(600 * (attempt + 1));
      }
    }
  }
}

let sdkPromise = null;
function loadSdk() {
  sdkPromise ??= new Promise((resolve, reject) => {
    window.onSpotifyWebPlaybackSDKReady = resolve;
    const script = document.createElement('script');
    script.src = SDK;
    script.onerror = () => {
      sdkPromise = null;
      reject(new Error('sdk'));
    };
    document.head.append(script);
  });
  return sdkPromise;
}
