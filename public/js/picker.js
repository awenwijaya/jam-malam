// Loket: tempat tiap peserta mencari lagu dari akun Spotify-nya sendiri.
import { h, artwork, fmtTime } from './dom.js';
import { DEMO_SONGS } from './shared/demo-songs.js';

const SOURCES = [
  { id: 'cari', label: 'Cari' },
  { id: 'suka', label: 'Disukai', load: (s, offset) => s.liked(offset), empty: 'Belum ada lagu yang kamu sukai di Spotify.' },
  { id: 'playlist', label: 'Playlist' },
  { id: 'sering', label: 'Sering diputar', load: (s) => s.top(), empty: 'Spotify belum punya cukup data untuk ini.' },
  { id: 'baru', label: 'Terakhir', load: (s) => s.recent(), empty: 'Belum ada riwayat pemutaran.' },
  { id: 'demo', label: 'Kaset demo' },
];

const demoSongs = DEMO_SONGS.map((d) => ({ source: 'demo', trackId: d.id, title: d.title, artists: [`${d.bpm} BPM`], durationMs: d.durationMs }));

export class Picker {
  constructor(root, spotify, { onAdd, borrow }) {
    this.root = root;
    this.spotify = spotify;
    this.onAdd = onAdd;
    this.borrow = borrow; // mencari lewat akun peserta lain
    this.lender = null;
    this.queued = new Set();
    this.source = 'cari';
    this.query = '';
    this.cover = null; // { query, original } saat mencari versi karaoke
    this.ticket = 0; // membatalkan hasil lama kalau pengguna sudah pindah
    this.render();
  }

  setQueued(ids) {
    this.queued = new Set(ids);
    this.root.querySelectorAll('[data-track]').forEach((btn) => this.paintAdd(btn));
  }

  setLender(lender) {
    const changed = this.lender?.id !== lender?.id;
    this.lender = lender;
    if (changed && !this.spotify.connected) this.render();
  }

  /** Mencari versi karaoke; lagu aslinya ikut dicatat supaya liriknya ketemu. */
  searchCover(original) {
    this.source = 'cari';
    this.query = `${original.title} karaoke`;
    this.cover = { query: this.query, original };
    this.render();
  }

  search(q, offset) {
    if (!this.spotify.connected) return this.borrow(q, offset);
    return this.spotify.search(q, offset).catch((err) => {
      // Sudah login tapi akunnya belum didaftarkan pemilik app: titip cari saja.
      if (err.status === 403 && this.lender) return this.borrow(q, offset);
      throw err;
    });
  }

  render({ focus = false } = {}) {
    const { spotify, lender } = this;
    const borrowing = !spotify.connected && lender;
    if (!spotify.connected && !lender) {
      this.root.replaceChildren(this.connectCard(), h('h3.list-title', {}, 'Coba dulu pakai kaset demo'), this.songList(demoSongs));
      return;
    }
    if (borrowing && this.source !== 'demo') this.source = 'cari';
    const nav = h('div.sources', { role: 'group', ariaLabel: 'Sumber lagu' }, (borrowing ? SOURCES.filter((s) => s.id === 'cari' || s.id === 'demo') : SOURCES).map((s) => h('button.source', {
      type: 'button', ariaPressed: String(s.id === this.source), onclick: () => { this.source = s.id; this.render({ focus: true }); },
    }, s.label)));
    this.body = h('div.results');
    const foot = borrowing
      ? h('p.booth-foot', {}, `Mencari lewat akun Spotify ${lender.name}. `,
        spotify.canLogin && h('button.linklike', { type: 'button', onclick: () => spotify.login() }, 'Pakai akunku sendiri'))
      : h('p.booth-foot', {}, 'Lagu dari akun Spotify-mu. ', h('button.linklike', { type: 'button', onclick: () => spotify.logout() }, 'Putuskan akun'));
    this.root.replaceChildren(nav, this.body, foot);

    if (this.source === 'cari') this.showSearch(focus);
    else if (this.source === 'demo') this.body.replaceChildren(this.songList(demoSongs));
    else if (this.source === 'playlist') this.showPlaylists();
    else {
      const source = SOURCES.find((s) => s.id === this.source);
      this.fill(this.body, (offset) => source.load(spotify, offset), source.empty);
    }
  }

  connectCard() {
    const { spotify } = this;
    if (!spotify.clientId) {
      return h('div.connect', {}, h('h3', {}, 'Spotify belum diaktifkan di server ini'),
        h('p', {}, 'Isi SPOTIFY_CLIENT_ID di file .env lalu nyalakan ulang server. Langkahnya ada di README.'));
    }
    if (!spotify.canLogin) {
      return h('div.connect', {}, h('h3', {}, 'Login Spotify butuh alamat aman'),
        h('p', {}, 'Kalau host sudah menyambungkan Spotify-nya, kotak pencarian otomatis muncul di sini. Untuk login sendiri, buka room ini lewat alamat https.'));
    }
    return h('div.connect', {}, h('h3', {}, 'Pilih lagu dari Spotify-mu'),
      h('p', {}, 'Sambungkan akunmu untuk mencari lagu, membuka playlist, dan mendengarnya di sini. Butuh Spotify Premium untuk mendengar.'),
      h('p', {}, 'Tidak punya? Kalau host sudah tersambung, kamu bisa memilih lagu lewat akunnya.'),
      h('button.btn.btn-spotify.btn-big', { type: 'button', onclick: () => spotify.login() }, 'Sambungkan Spotify'));
  }

  showSearch(focus) {
    const input = h('input.search', { type: 'search', value: this.query, placeholder: 'Judul lagu atau nama artis', ariaLabel: 'Cari lagu di Spotify' });
    const out = h('div');
    const run = () => {
      this.query = input.value;
      const q = input.value.trim();
      if (!q) {
        this.ticket++;
        return out.replaceChildren(h('p.empty', {}, 'Ketik judul atau artis untuk mulai mencari.'));
      }
      this.fill(out, (offset) => this.search(q, offset), `Tidak ada hasil untuk “${q}”.`);
    };
    input.addEventListener('input', () => {
      clearTimeout(this.typing);
      this.typing = setTimeout(run, 400);
    });
    this.body.replaceChildren(input, out);
    run();
    if (focus && matchMedia('(hover: hover)').matches) input.focus({ preventScroll: true });
  }

  async showPlaylists() {
    const mine = ++this.ticket;
    this.body.replaceChildren(h('p.empty', {}, 'Membuka playlist...'));
    const list = h('ul.songs');
    const more = async (offset) => {
      const page = await this.spotify.playlists(offset);
      if (mine !== this.ticket) return;
      list.append(...page.lists.map((p) => h('li', {}, h('button.song.song-open', { type: 'button', onclick: () => this.openPlaylist(p) },
        artwork({ cover: p.cover }), h('span.song-text', {}, h('strong', {}, p.name), h('span', {}, p.total === null ? 'Playlist' : `${p.total} lagu`))))));
      this.body.replaceChildren(list.children.length ? list : h('p.empty', {}, 'Kamu belum punya playlist di Spotify.'));
      if (page.next) this.body.append(this.moreButton(() => more(page.next)));
    };
    await more(0).catch((err) => mine === this.ticket && this.body.replaceChildren(this.failed(err, () => this.showPlaylists())));
  }

  openPlaylist(playlist) {
    const out = h('div');
    this.body.replaceChildren(
      h('div.crumb', {}, h('button.btn.btn-small', { type: 'button', onclick: () => this.showPlaylists() }, 'Kembali'), h('strong', {}, playlist.name)), out);
    this.fill(out, (offset) => this.spotify.playlistSongs(playlist.id, offset), 'Playlist ini kosong.');
  }

  /** Memuat halaman demi halaman ke dalam `target`. */
  async fill(target, load, emptyText) {
    const mine = ++this.ticket;
    target.replaceChildren(h('p.empty', {}, 'Mencari...'));
    const list = h('ul.songs');
    const more = async (offset) => {
      const page = await load(offset);
      if (mine !== this.ticket) return;
      list.append(...page.songs.map((s) => this.songRow(s)));
      target.replaceChildren(list.children.length ? list : h('p.empty', {}, emptyText));
      if (page.next) target.append(this.moreButton(() => more(page.next)));
    };
    await more(0).catch((err) => mine === this.ticket && target.replaceChildren(this.failed(err, () => this.fill(target, load, emptyText))));
  }

  moreButton(load) {
    const btn = h('button.btn.more', { type: 'button', onclick: async () => {
      btn.disabled = true;
      btn.textContent = 'Memuat...';
      await load().catch((err) => btn.replaceWith(this.failed(err)));
    } }, 'Muat lagi');
    return btn;
  }

  failed(err, retry) {
    return h('div.empty', {}, h('p', {}, err.message), retry && h('button.btn.btn-small', { type: 'button', onclick: retry }, 'Coba lagi'));
  }

  songList(songs) {
    return h('ul.songs', {}, songs.map((s) => this.songRow(s)));
  }

  songRow(song) {
    const add = h('button.add', { type: 'button', onclick: async () => {
      add.disabled = true;
      const cover = this.source === 'cari' && this.cover?.query === this.query.trim() ? { original: this.cover.original } : null;
      await this.onAdd({ ...song, ...cover });
      this.paintAdd(add);
    } });
    add.dataset.track = song.trackId;
    add.dataset.title = song.title;
    this.paintAdd(add);
    return h('li.song', {}, artwork(song),
      h('span.song-text', {}, h('strong', {}, song.title), h('span', {}, song.artists.join(', '))),
      h('span.song-time', {}, fmtTime(song.durationMs)), add);
  }

  paintAdd(btn) {
    const queued = this.queued.has(btn.dataset.track);
    btn.disabled = queued;
    btn.textContent = queued ? 'Sudah' : 'Antre';
    btn.setAttribute('aria-label', queued ? `${btn.dataset.title} sudah di antrean` : `Masukkan ${btn.dataset.title} ke antrean`);
  }
}
