// Papan karaoke di bawah panggung + lirik lengkap di loket. Keduanya mengikuti jam room.
import { $, h } from './dom.js';

const TICK_MS = 50;
const LEAD_MS = 200; // baris muncul sedikit lebih awal supaya sempat dibaca
const LONG_LINE = 60;
const HANDS_OFF_MS = 4000; // setelah digulir sendiri, jangan langsung ditarik balik
const COUNT_IN_MS = 3000; // hitungan masuk 3-2-1
const MIN_REST_MS = 4000; // jeda sependek ini tidak perlu hitungan

const MESSAGES = {
  kosong: 'Lirik muncul di sini saat ada lagu Spotify yang diputar.',
  demo: 'Kaset demo tidak punya lirik. Joget saja.',
  mencari: 'Mencari lirik...',
  instrumental: 'Lagu ini instrumental, tidak ada liriknya.',
  'tidak-ada': 'Lirik lagu ini belum ada di katalog.',
  polos: 'Lirik lagu ini tidak punya penanda waktu. Baca lengkapnya di tab Lirik.',
};
const KARAOKE_MESSAGES = {
  ...MESSAGES,
  kosong: 'Karaoke menyala. Pilih lagu dari loket untuk mulai bernyanyi.',
  demo: 'Kaset demo tidak punya lirik. Pilih lagu Spotify untuk karaoke.',
};

/** Potongan kata + kapan dinyanyikan. Tanpa data per kata, waktunya dibagi menurut panjang kata. */
export function timeWords(line, nextAt = Infinity) {
  if (line.words) return line.words.map(([at, text], i) => ({ text, at, end: line.words[i + 1]?.[0] ?? Math.max(line.end, at + 100) }));
  const parts = line.text.match(/\S+\s*/g) ?? [];
  const total = line.text.length || 1;
  const length = Math.min(nextAt - line.at, 1000 + total * 110);
  let sung = 0;
  return parts.map((text) => {
    const at = line.at + (sung / total) * length;
    sung += text.length;
    return { text, at, end: line.at + (sung / total) * length };
  });
}

export class Lyrics {
  /** load(song) mengambil lirik dari server, position() = posisi lagu dalam ms. */
  constructor({ load, position }) {
    this.load = load;
    this.position = position;
    this.song = null;
    this.karaoke = false;
    this.lines = [];
    this.timed = false;
    this.index = null;
    this.touchedAt = -Infinity;
    this.onchange = null;
    this.pane = $('paneLyrics');
    for (const type of ['wheel', 'touchmove', 'pointerdown']) {
      this.pane.addEventListener(type, () => { this.touchedAt = performance.now(); }, { passive: true });
    }
    this.clear();
    this.message('kosong');
    setInterval(() => this.tick(), TICK_MS);
  }

  setSong(song, karaoke = false) {
    const same = this.song?.id === song?.id;
    const toggled = this.karaoke !== karaoke;
    this.song = song; // objeknya selalu diperbarui: geseran lirik bisa berubah
    this.karaoke = karaoke;
    if (toggled) {
      this.index = null;
      this.shown = null;
    }
    if (!same) {
      this.clear();
      if (song?.source === 'spotify') return this.fetch();
      this.message(song ? 'demo' : 'kosong');
    }
    this.paintBar();
  }

  clear() {
    this.lines = [];
    this.rows = [];
    this.timed = false;
    this.index = null;
    this.shown = null; // baris yang sedang tampil di papan
    this.words = [];
    $('lyricNow').replaceChildren();
    $('lyricNext').textContent = '';
    $('lyricCount').hidden = true;
  }

  async fetch() {
    const { song } = this;
    this.message('mencari');
    if (this.karaoke) this.paintBar();
    const res = await this.load(song);
    if (this.song?.id !== song.id) return;
    this.timed = res.status === 'berwaktu';
    if (res.error) {
      this.status = 'tidak-ada';
      this.pane.replaceChildren(h('div.empty', {}, res.error,
        h('button.btn.btn-small', { type: 'button', onclick: () => this.fetch() }, 'Coba lagi')));
    } else if (!res.lines.length) this.message(res.status);
    else {
      this.status = res.status;
      this.lines = res.lines;
      this.rows = res.lines.map((l) => h(`li${l.text ? '' : '.is-gap'}`, {}, l.text));
      this.pane.replaceChildren(
        ...(this.timed ? [] : [h('p.lyrics-note', {}, 'Lirik ini tidak punya penanda waktu, jadi tidak ikut berjalan.')]),
        h(`ol.lyrics${this.timed ? '.is-timed' : ''}`, {}, ...this.rows),
        h('p.booth-foot', {}, 'Lirik kiriman komunitas dari ',
          h('a', { href: 'https://lrclib.net', target: '_blank', rel: 'noopener' }, 'LRCLIB'), '. Bisa saja ada yang keliru.'),
      );
      this.pane.scrollTop = 0;
    }
    this.paintBar();
    this.onchange?.();
  }

  message(status) {
    this.status = status;
    this.pane.replaceChildren(h('p.empty', {}, MESSAGES[status] ?? MESSAGES['tidak-ada']));
  }

  paintBar() {
    // Saat masih mencari, papan dibiarkan apa adanya supaya panggung tidak naik-turun di sela dua lagu.
    if (this.karaoke) $('lyricsBar').hidden = false;
    else if (this.status !== 'mencari') $('lyricsBar').hidden = !this.timed;
    $('lyricNow').classList.toggle('is-note', this.karaoke && !this.timed);
    if (this.karaoke && !this.timed) {
      $('lyricNow').replaceChildren(KARAOKE_MESSAGES[this.status] ?? MESSAGES['tidak-ada']);
      $('lyricNow').classList.remove('is-long');
      $('lyricNext').textContent = '';
      $('lyricCount').hidden = true;
      this.shown = null;
    }
    this.tick();
  }

  textAfter(index) {
    return this.lines.findIndex((l, i) => i > index && l.text);
  }

  tick() {
    if (!this.timed) return;
    const pos = this.position() + (this.song.lyricShift ?? 0);
    const index = this.lines.findLastIndex((l) => l.at <= pos + LEAD_MS);
    if (index !== this.index) {
      this.index = index;
      this.rows.forEach((row, i) => {
        row.classList.toggle('is-past', i < index);
        row.classList.toggle('is-now', i === index);
      });
      this.follow();
    }
    if (this.karaoke) this.sing(pos);
    else this.show(index);
  }

  /** Menampilkan satu baris + baris berikutnya di papan. */
  show(index) {
    if (this.shown === index) return;
    this.shown = index;
    const line = this.lines[index];
    this.words = line?.text ? timeWords(line, this.lines[index + 1]?.at) : [];
    this.spans = this.words.map((w) => h('span.word', {}, w.text));
    $('lyricNow').replaceChildren(...this.spans);
    $('lyricNow').classList.toggle('is-long', (line?.text.length ?? 0) > LONG_LINE);
    $('lyricNext').textContent = this.lines[this.textAfter(index)]?.text ?? '';
  }

  /** Mode karaoke: kata terisi warna saat dinyanyikan, dan ada hitungan masuk setelah jeda. */
  sing(pos) {
    const now = this.lines[this.index];
    const next = this.textAfter(this.index);
    const sungUntil = now?.text ? timeWords(now, this.lines[this.index + 1]?.at).at(-1).end : now?.at ?? 0;
    const wait = next === -1 ? 0 : this.lines[next].at - pos;
    // Baris berikutnya sudah dipasang selagi jeda, supaya penyanyinya sempat bersiap.
    const resting = next !== -1 && (!now?.text || pos > sungUntil + 300);
    this.show(resting ? next : this.index);

    const counting = resting && this.lines[next].at - sungUntil >= MIN_REST_MS;
    $('lyricCount').hidden = !counting;
    if (counting) {
      const lit = Math.min(3, Math.ceil(wait / (COUNT_IN_MS / 3)));
      [...$('lyricCount').children].forEach((dot, i) => dot.classList.toggle('is-lit', wait <= COUNT_IN_MS && i < lit));
    }
    this.words.forEach((w, i) => {
      const part = Math.min(1, Math.max(0, (pos - w.at) / Math.max(1, w.end - w.at)));
      const fill = `${Math.round(part * 8) * 12.5}%`; // bertahap, biar tetap terasa piksel
      if (this.spans[i].style.getPropertyValue('--sung') !== fill) this.spans[i].style.setProperty('--sung', fill);
    });
  }

  /** Gulir ke baris sekarang, kecuali orangnya sedang membaca bagian lain. */
  follow(force = false) {
    if (this.pane.hidden || !this.timed) return;
    if (!force && performance.now() - this.touchedAt < HANDS_OFF_MS) return;
    const row = this.rows[Math.max(0, this.index ?? 0)];
    const top = row.getBoundingClientRect().top - this.pane.getBoundingClientRect().top + this.pane.scrollTop;
    const smooth = !force && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.pane.scrollTo({ top: top - this.pane.clientHeight / 3, behavior: smooth ? 'smooth' : 'auto' });
  }
}
