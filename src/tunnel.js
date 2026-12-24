// Alamat https publik sementara lewat Cloudflare Quick Tunnel (tanpa akun), untuk teman di jaringan lain.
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

// Kalau server mati dengan cara apa pun, pipa stdin putus dan tunnel ikut mati: link publik tidak boleh tertinggal.
const GUARD = 'exec 3<&0; "$@" 3<&- 1>&2 & pid=$!; (cat <&3 >/dev/null 2>&1; kill $pid 2>/dev/null) >/dev/null 2>&1 & wait $pid';

export class TunnelError extends Error {}

export function publicUrl(log) {
  return log.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/)?.[0] ?? null;
}

function findBinary() {
  for (const folder of FOLDERS) {
    const file = path.join(folder, 'cloudflared');
    try {
      accessSync(file, constants.X_OK);
      return file;
    } catch { /* cari di folder berikutnya */ }
  }
  throw new TunnelError('cloudflared belum terpasang. Jalankan "brew install cloudflared" di Terminal, lalu coba lagi.');
}

async function cloudflare() {
  const servers = await dns.resolveNs('trycloudflare.com');
  const addresses = await Promise.all(servers.map((name) => dns.resolve4(name)));
  const resolver = new dns.Resolver({ timeout: 2000, tries: 1 });
  resolver.setServers(addresses.flat());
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

export class Tunnel {
  constructor({ onchange = () => {}, command = () => [findBinary(), 'tunnel', '--no-autoupdate', '--url'] } = {}) {
    this.onchange = onchange;
    this.command = command;
    this.origin = null;
    this.child = null;
    this.opening = null;
  }

  open(port) {
    if (this.origin) return Promise.resolve(this.origin);
    this.opening ??= this.connect(port).finally(() => { this.opening = null; });
    return this.opening;
  }

  async connect(port) {
    const child = spawn('/bin/sh', ['-c', GUARD, 'tunnel', ...this.command(), `http://127.0.0.1:${port}`], { stdio: ['pipe', 'ignore', 'pipe'] });
    this.child = child;
    child.stdin.on('error', () => {});
    child.once('exit', () => {
      child.stdin.end();
      if (this.child !== child) return;
      this.child = null;
      if (this.origin) this.settle(null);
    });
    try {
      const origin = await this.announced(child);
      await this.reachable(origin, child);
      this.settle(origin);
      return origin;
    } catch (err) {
      this.close();
      throw err instanceof TunnelError ? err : new TunnelError(OFFLINE);
    }
  }

  announced(child) {
    return new Promise((resolve, reject) => {
      let log = '';
      const fail = () => reject(new TunnelError(/\b429\b|too many requests/i.test(log ?? '') ? BUSY : OFFLINE));
      const timer = setTimeout(fail, CONNECT_MS);
      child.once('close', fail); // bukan 'exit': alasan gagalnya harus terbaca dulu
      child.once('error', fail);
      child.stderr.on('data', (chunk) => {
        if (log === null) return; // sudah tersambung; sisanya cukup dibuang
        log += chunk;
        const origin = publicUrl(log);
        if (!origin || !log.includes('Registered tunnel connection')) return;
        log = null;
        clearTimeout(timer);
        resolve(origin);
      });
    });
  }

  /**
   * Link baru dibagikan setelah benar-benar bisa dibuka. Alamatnya tidak boleh dicek lewat DNS biasa: kalau ditanya
   * terlalu awal, resolver mengingat "tidak ada" dan link-nya mati bermenit-menit. Jadi tanyakan ke DNS asalnya.
   */
  async reachable(origin, child) {
    const host = new URL(origin).hostname;
    const { resolver, edge } = await cloudflare();
    const started = Date.now();
    let routedAt = null;
    let named = false;
    while (Date.now() - started < REACH_MS && this.child === child) {
      if (!routedAt && await answers(host, edge)) routedAt = Date.now();
      named ||= await resolver.resolve4(host).then(() => true, () => false);
      // Sebagian jaringan membelokkan DNS. Kalau rutenya sudah aktif, cukup beri waktu lebih.
      if (routedAt && (named || Date.now() - routedAt > DNS_GRACE_MS)) return;
      await new Promise((r) => { setTimeout(r, 1000); });
    }
    throw new TunnelError('Link sudah dibuat tapi belum bisa dibuka. Coba lagi sebentar.');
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
