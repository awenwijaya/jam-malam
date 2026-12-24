import test from 'node:test';
import assert from 'node:assert/strict';
import { PROVIDERS, Tunnel, TunnelError, publicUrl } from '../src/tunnel.js';

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
/** Program tiruan: menulis PID dan log seperti aslinya, lalu diam. */
const fake = (log) => () => ['/bin/sh', '-c', `echo "pid=$$ ${log}" >&2; exec sleep 30`];
/** Tidak pernah memanggil cloudflared atau tailscale sungguhan. */
const tunnelWith = (kind, command, options) => new Tunnel({ ...options, providers: { [kind]: { ...PROVIDERS[kind], confirm: async () => true, command } } });

test('alamat publik dibaca dari log, bukan alamat API', () => {
  assert.equal(publicUrl('POST https://api.trycloudflare.com/tunnel gagal'), null);
  assert.equal(publicUrl('INF |  https://kata-acak-uji-saja.trycloudflare.com  |'), 'https://kata-acak-uji-saja.trycloudflare.com');
});

test('tunnel: satu proses untuk beberapa permintaan, dan benar-benar mati saat ditutup', async () => {
  const seen = [];
  const t = tunnelWith('sementara', fake('https://uji-satu.trycloudflare.com Registered tunnel connection'), { onchange: (o) => seen.push(o) });
  let log = '';
  const { announced } = t;
  t.announced = (child, provider) => { child.stderr.on('data', (d) => { log += d; }); return announced.call(t, child, provider); };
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
  const t = tunnelWith('sementara', () => ['/bin/sh', '-c', 'echo galat >&2; exit 1']);
  await assert.rejects(t.open(1), (err) => err instanceof TunnelError && /Cek internetmu/.test(err.message));
  assert.equal(t.origin, null);
  assert.equal(t.opening, null);
});

test('tunnel: dibatasi Cloudflare tidak dikira internet mati', async () => {
  const t = tunnelWith('sementara', () => ['/bin/sh', '-c', 'echo "quick tunnel provisioning failed with status 429" >&2; exit 1']);
  await assert.rejects(t.open(1), /membatasi pembuatan link/);
});

test('link tetap: alamat ts.net dibaca, dan proses di balik pembungkusnya ikut mati', async () => {
  // Perintah `tailscale` di Mac adalah skrip yang menjalankan program aslinya sebagai anak.
  const wrapper = `sh -c 'echo "Available on the internet:\n\nhttps://mac.ekor-uji.ts.net/\n|-- proxy http://127.0.0.1:1\npid=$$"; exec sleep 30'; true`;
  const t = tunnelWith('tetap', () => ['/bin/sh', '-c', wrapper]);
  let log = '';
  const { announced } = t;
  t.announced = (child, provider) => { child.stderr.on('data', (d) => { log += d; }); return announced.call(t, child, provider); };
  assert.equal(await t.open(1, 'tetap'), 'https://mac.ekor-uji.ts.net');
  assert.equal(t.kind, 'tetap');
  await pause(100);
  const pid = Number(/pid=(\d+)/.exec(log)[1]);
  assert.ok(alive(pid));
  t.close();
  await pause(300);
  assert.ok(!alive(pid), 'link publik tidak boleh tertinggal');
});

test('link tetap: tiap penyebab gagal punya petunjuk sendiri', async () => {
  const cases = [
    ['Tailscale is stopped.', /sedang mati/],
    ['Logged out.', /Masuk dulu/],
    ['error: foreground already exists under this port', /Tailscale menolak: error: foreground/],
  ];
  for (const [output, message] of cases) {
    await assert.rejects(tunnelWith('tetap', () => ['/bin/sh', '-c', `echo "${output}"; exit 1`]).open(1, 'tetap'), message);
  }
  const waiting = tunnelWith('tetap', fake('Funnel is not enabled on your tailnet. To enable, visit: https://login.tailscale.com/f/funnel?node=abc'));
  await assert.rejects(waiting.open(1, 'tetap'), (err) => /belum diizinkan/.test(err.message) && err.link === 'https://login.tailscale.com/f/funnel?node=abc');
  assert.equal(waiting.child, null);
});
