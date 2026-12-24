// Menyimpan keadaan server ke satu berkas, supaya room tidak hilang saat app ditutup.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SAVE_DELAY_MS = 2000;

/** Di luar folder proyek: server di dalam app Mac terhapus setiap kali app-nya dibangun ulang. */
export function dataDir(env = process.env, platform = process.platform, home = os.homedir()) {
  if (env.DATA_DIR) return env.DATA_DIR;
  if (platform === 'darwin') return path.join(home, 'Library/Application Support/Jam Malam');
  if (platform === 'win32') return path.join(env.APPDATA ?? home, 'Jam Malam');
  return path.join(env.XDG_DATA_HOME || path.join(home, '.local/share'), 'jam-malam');
}

export class Store {
  /** @param read fungsi yang mengembalikan data terbaru untuk ditulis */
  constructor(file, read) {
    this.file = file;
    this.read = read;
    this.timer = null;
  }

  load() {
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      console.error(`Simpanan lama tidak terbaca, disisihkan ke ${this.file}.rusak`, err.message);
      try { fs.renameSync(this.file, `${this.file}.rusak`); } catch { /* biarkan, nanti tertimpa */ }
      return null;
    }
  }

  touch() {
    this.timer ??= setTimeout(() => this.flush(), SAVE_DELAY_MS).unref();
  }

  /** Sinkron, karena juga dipanggil saat proses sedang berhenti. */
  flush() {
    clearTimeout(this.timer);
    this.timer = null;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
      fs.writeFileSync(`${this.file}.baru`, JSON.stringify(this.read()), { mode: 0o600 });
      fs.renameSync(`${this.file}.baru`, this.file); // tidak pernah ada berkas setengah jadi
    } catch (err) {
      console.error('Room gagal disimpan:', err.message);
    }
  }
}
