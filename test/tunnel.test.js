import test from 'node:test';
import assert from 'node:assert/strict';
import { Tunnel, TunnelError, publicUrl } from '../src/tunnel.js';

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
/** cloudflared tiruan: menulis PID dan log seperti aslinya, lalu diam. */
const fake = (log) => () => ['/bin/sh', '-c', `echo "pid=$$ ${log}" >&2; exec sleep 30`];

test('alamat publik dibaca dari log, bukan alamat API', () => {
  assert.equal(publicUrl('POST https://api.trycloudflare.com/tunnel gagal'), null);
  assert.equal(publicUrl('INF |  https://kata-acak-uji-saja.trycloudflare.com  |'), 'https://kata-acak-uji-saja.trycloudflare.com');
});

test('tunnel: satu proses untuk beberapa permintaan, dan benar-benar mati saat ditutup', async () => {
  const seen = [];
  const t = new Tunnel({ onchange: (o) => seen.push(o), command: fake('https://uji-satu.trycloudflare.com Registered tunnel connection') });
  let log = '';
  t.reachable = async (_origin, child) => { child.stderr.on('data', (d) => { log += d; }); };
  const { announced } = t;
  t.announced = (child) => { child.stderr.on('data', (d) => { log += d; }); return announced.call(t, child); };
  const [a, b] = await Promise.all([t.open(1), t.open(1)]);
  assert.equal(a, 'https://uji-satu.trycloudflare.com');
  assert.equal(a, b);
  const pid = Number(/pid=(\d+)/.exec(log)[1]);
  assert.ok(alive(pid));
  t.close();
  await pause(300);
  assert.ok(!alive(pid));
  assert.deepEqual(seen, [a, null]);
});

test('tunnel: gagal tersambung dijelaskan dan bisa dicoba lagi', async () => {
  const t = new Tunnel({ command: () => ['/bin/sh', '-c', 'echo galat >&2; exit 1'] });
  await assert.rejects(t.open(1), (err) => err instanceof TunnelError && /Cek internetmu/.test(err.message));
  assert.equal(t.origin, null);
  assert.equal(t.opening, null);
});

test('tunnel: dibatasi Cloudflare tidak dikira internet mati', async () => {
  const t = new Tunnel({ command: () => ['/bin/sh', '-c', 'echo "quick tunnel provisioning failed with status 429" >&2; exit 1'] });
  await assert.rejects(t.open(1), /membatasi pembuatan link/);
});
