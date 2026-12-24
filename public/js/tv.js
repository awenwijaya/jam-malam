// Mode TV: panggung memenuhi layar, dengan kode QR supaya teman tinggal memindai dari HP.
import { $ } from './dom.js';
import { qr } from './shared/qr.js';

const IDLE_MS = 3000;
const QUIET = 4; // tepi kosong yang dibutuhkan pemindai

export function drawQr(canvas, text) {
  if (canvas.dataset.text === text) return;
  canvas.dataset.text = text;
  const cells = qr(text);
  canvas.width = canvas.height = cells.length + QUIET * 2;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#1b1220';
  cells.forEach((row, y) => row.forEach((dark, x) => dark && ctx.fillRect(x + QUIET, y + QUIET, 1, 1)));
}

export class TvMode {
  constructor({ onchange }) {
    this.on = false;
    this.onchange = onchange;
    $('tvExit').addEventListener('click', () => this.close());
    // Esc di layar penuh ditangani browser, jadi yang ditunggu kabar keluarnya.
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) this.close(); });
    document.addEventListener('keydown', (e) => { if (this.on && e.key === 'Escape') this.close(); });
    document.addEventListener('visibilitychange', () => { if (this.on && !document.hidden) this.keepAwake(); });
    for (const type of ['pointermove', 'pointerdown', 'keydown']) document.addEventListener(type, () => this.on && this.wake());
  }

  open() {
    this.toggle(true);
    document.documentElement.requestFullscreen?.().catch(() => {}); // tanpa izin, tampilannya tetap memenuhi jendela
    this.keepAwake();
    this.wake();
    $('tvExit').focus({ preventScroll: true });
  }

  close() {
    if (!this.on) return;
    this.toggle(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    this.lock?.release().catch(() => {});
    this.lock = null;
    clearTimeout(this.timer);
    document.body.classList.remove('is-idle');
  }

  toggle(on) {
    this.on = on;
    document.body.toggleAttribute('data-tv', on);
    this.onchange();
  }

  /** Orang menonton tanpa menyentuh apa pun, jadi layarnya jangan sampai mati. */
  async keepAwake() {
    const lock = await navigator.wakeLock?.request('screen').catch(() => null);
    if (this.on) this.lock = lock;
    else lock?.release().catch(() => {});
  }

  wake() {
    document.body.classList.remove('is-idle');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => document.body.classList.add('is-idle'), IDLE_MS);
  }

  paint({ code, link, locked, sameWifi, next }) {
    const open = link && !locked;
    $('tvQr').hidden = !open;
    if (open) drawQr($('tvQr'), link);
    $('tvCall').textContent = locked ? 'Room sedang dikunci host' : open ? 'Pindai untuk ikut pilih lagu' : 'Belum ada link untuk teman';
    $('tvCode').textContent = code;
    $('tvReach').textContent = locked ? '' : !open ? 'Sambungkan Wi-Fi atau buat link internet lewat Undang.' : sameWifi ? 'Pakai Wi-Fi yang sama' : '';
    $('tvNext').textContent = next ?? 'Antrean kosong, ayo pilih lagu dari HP';
  }
}
