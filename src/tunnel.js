// Alamat https publik untuk teman di jaringan lain. Dua jalur:
//   sementara  Cloudflare Quick Tunnel, tanpa akun, alamatnya selalu baru
//   tetap      Tailscale Funnel, butuh akun Tailscale (gratis), alamatnya selalu sama
import { spawn } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import dns from 'node:dns/promises';

const FOLDERS = ['/opt/homebrew/bin', '/usr/local/bin', ...(process.env.PATH ?? '').split(path.delimiter)];
const OFFLINE = 'Cloudflare tidak bisa dihubungi. Cek internetmu, lalu coba lagi.';
const BUSY = 'Cloudflare sedang membatasi pembuatan link baru. Tunggu beberapa menit, lalu coba lagi.';
const CONNECT_MS = 30_000;
const REACH_MS = 90_000; // biasanya beberapa detik, tapi Cloudflare kadang butuh lebih dari setengah menit
const DNS_GRACE_MS = 10_000;
const FUNNEL_CHECK_MS = 20_000;
const TAILSCALE_APP = '/Applications/Tailscale.app/Contents/MacOS/Tailscale';

// Kalau server mati dengan cara apa pun, pipa stdin putus dan tunnel ikut mati: link publik tidak boleh tertinggal.
// Anak prosesnya ikut dimatikan, karena perintah `tailscale` di Mac cuma pembungkus.
const GUARD = 'exec 3<&0; "$@" 3<&- 1>&2 & pid=$!; (cat <&3 >/dev/null 2>&1; pkill -P $pid; kill $pid) >/dev/null 2>&1 & wait $pid';

export class TunnelError extends Error {
  /** @param link halaman yang harus dibuka pengguna untuk menyelesaikannya */
  constructor(message, link = null) {
    super(message);
    this.link = link;
  }
}

export function publicUrl(log) {
  return log.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/)?.[0] ?? null;
}

function findBinary(name, message, known = []) {
  for (const file of [...known, ...FOLDERS.map((folder) => path.join(folder, name))]) {
    try {
      accessSync(file, constants.X_OK);
      return file;
    } catch { /* cari di folder berikutnya */ }
  }
  throw new TunnelError(message);
}

const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** Bertanya langsung ke server DNS pemilik domain, tanpa menitipkan jawaban di cache siapa pun. */
async function authority(domain) {
  const servers = await dns.resolveNs(domain);
  const addresses = await Promise.all(servers.map((name) => dns.resolve4(name)));
  const resolver = new dns.Resolver({ timeout: 2000, tries: 1 });
  resolver.setServers(addresses.flat());
  return resolver;
}

async function cloudflare() {
  const resolver = await authority('trycloudflare.com');
  const [edge] = await dns.resolve4('api.trycloudflare.com');
  return { resolver, edge };
}

/** Membuka alamat publik langsung lewat IP Cloudflare, tanpa menyentuh DNS. */
function answers(host, ip) {
  return new Promise((resolve) => {
    const lookup = (_host, options, done) => (options.all ? done(null, [{ address: ip, family: 4 }]) : done(null, ip, 4));
    const req = https.get({ host, servername: host, path: '/healthz', agent: false, timeout: 5000, lookup }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

/** read(log) membaca keluaran: { origin } kalau siap, { error } kalau pasti gagal, null kalau belum jelas. */
export const PROVIDERS = {
  sementara: {
    command: (port) => [findBinary('cloudflared', 'cloudflared belum terpasang. Jalankan "brew install cloudflared" di Terminal, lalu coba lagi.'),
      'tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`],
    read(log) {
      const origin = publicUrl(log);
      return origin && log.includes('Registered tunnel connection') ? { origin } : null;
    },
    explain: (log) => new TunnelError(/\b429\b|too many requests/i.test(log) ? BUSY : OFFLINE),
    confirm: confirmCloudflare,
  },
  tetap: {
    command: (port) => [findBinary('tailscale', 'Tailscale belum terpasang. Pasang dari tailscale.com, masuk ke akunmu, lalu coba lagi.', [TAILSCALE_APP]), 'funnel', String(port)],
    read(log) {
      const origin = log.match(/Available on the internet:\s+(https:\/\/[a-z0-9.-]+\.ts\.net)[/\s]/)?.[1];
      if (origin) return { origin };
      // Pertama kali, Tailscale meminta Funnel disetujui di halaman akunnya, lalu menunggu.
      const link = log.match(/(https:\/\/login\.tailscale\.com\/\S+)\s/)?.[1];
      return link ? { error: new TunnelError('Funnel belum diizinkan di akun Tailscale-mu. Setujui dulu di halaman Tailscale, lalu coba lagi.', link) } : null;
    },
    explain(log) {
      if (/is stopped/i.test(log)) return new TunnelError('Tailscale sedang mati. Nyalakan dulu dari ikonnya di menu bar, lalu coba lagi.');
      if (/logged out|needs? ?login/i.test(log)) return new TunnelError('Masuk dulu ke akun Tailscale-mu, lalu coba lagi.');
      const reason = log.trim().split('\n').at(-1).slice(0, 160);
      return new TunnelError(reason ? `Tailscale menolak: ${reason}` : 'Tailscale tidak menjawab. Coba lagi.');
    },
    confirm: confirmFunnel,
  },
};

/**
 * Link baru dibagikan setelah benar-benar bisa dibuka. Alamatnya tidak boleh dicek lewat DNS biasa: kalau ditanya
 * terlalu awal, resolver mengingat "tidak ada" dan link-nya mati bermenit-menit. Jadi tanyakan ke DNS asalnya.
 */
async function confirmCloudflare(host, alive) {
  const { resolver, edge } = await cloudflare();
  const started = Date.now();
  let routedAt = null;
  let named = false;
  while (Date.now() - started < REACH_MS && alive()) {
    if (!routedAt && await answers(host, edge)) routedAt = Date.now();
    named ||= await resolver.resolve4(host).then(() => true, () => false);
    // Sebagian jaringan membelokkan DNS. Kalau rutenya sudah aktif, cukup beri waktu lebih.
    if (routedAt && (named || Date.now() - routedAt > DNS_GRACE_MS)) return true;
    await pause(1000);
  }
  throw new TunnelError('Link sudah dibuat tapi belum bisa dibuka. Coba lagi sebentar.');
}

/** Alamat ts.net baru dikenal publik sampai 10 menit setelah pertama kali dinyalakan. Itu tidak ditunggu, cukup diberitahukan. */
async function confirmFunnel(host, alive) {
  const resolver = await authority('ts.net').catch(() => null);
  const started = Date.now();
  while (resolver && Date.now() - started < FUNNEL_CHECK_MS && alive()) {
    const [ip] = await resolver.resolve4(host).catch(() => []);
    if (ip && await answers(host, ip)) return true;
    await pause(1000);
  }
  return false;
}

export class Tunnel {
  constructor({ onchange = () => {}, providers = PROVIDERS } = {}) {
    this.onchange = onchange;
    this.providers = providers;
    this.origin = null;
    this.kind = null;
    this.confirmed = false; // sudah terbukti bisa dibuka dari luar
    this.child = null;
    this.opening = null;
  }

  /** @param kind 'sementara' atau 'tetap' */
  open(port, kind = 'sementara') {
    if (this.opening) return this.opening;
    if (this.origin && this.kind === kind) return Promise.resolve(this.origin);
    this.close();
    this.opening = this.connect(port, kind).finally(() => { this.opening = null; });
    return this.opening;
  }

  async connect(port, kind) {
    const provider = this.providers[kind];
    const child = spawn('/bin/sh', ['-c', GUARD, 'tunnel', ...provider.command(port)], {
      stdio: ['pipe', 'ignore', 'pipe'], env: { ...process.env, TAILSCALE_BE_CLI: '1' },
    });
    this.child = child;
    this.kind = kind;
    child.stdin.on('error', () => {});
    child.once('exit', () => {
      child.stdin.end();
      if (this.child !== child) return;
      this.child = null;
      if (this.origin) this.settle(null);
    });
    try {
      const origin = await this.announced(child, provider);
      this.confirmed = await provider.confirm(new URL(origin).hostname, () => this.child === child);
      if (this.child !== child) throw new TunnelError('Link internet dibatalkan.');
      this.settle(origin);
      return origin;
    } catch (err) {
      this.close();
      throw err instanceof TunnelError ? err : new TunnelError(OFFLINE);
    }
  }

  announced(child, provider) {
    return new Promise((resolve, reject) => {
      let log = '';
      const fail = () => reject(provider.explain(log ?? ''));
      const timer = setTimeout(fail, CONNECT_MS);
      child.once('close', fail); // bukan 'exit': alasan gagalnya harus terbaca dulu
      child.once('error', fail);
      child.stderr.on('data', (chunk) => {
        if (log === null) return; // sudah tersambung; sisanya cukup dibuang
        log += chunk;
        const found = provider.read(log);
        if (!found) return;
        log = null;
        clearTimeout(timer);
        if (found.origin) resolve(found.origin);
        else reject(found.error);
      });
    });
  }

  settle(origin) {
    this.origin = origin;
    this.onchange(origin);
  }

  close() {
    const { child } = this;
    this.child = null;
    child?.stdin.end(); // penjaga di GUARD yang mematikan cloudflared
    if (this.origin) this.settle(null);
  }
}
