import test from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { start, server, io, tunnel, rooms, saved, restore } from '../server.js';

let base;
const sockets = [];
test.before(async () => { base = `http://127.0.0.1:${await start(0)}`; });
test.after(() => {
  sockets.forEach((s) => s.close());
  io.close();
  server.close();
});

const client = (extraHeaders) => {
  const s = connect(base, { forceNew: true, ...(extraHeaders && { extraHeaders, transports: ['websocket'] }) });
  s.on('session:alive', (ack) => ack(true));
  s.on('room:state', (state) => { s.state = state; });
  sockets.push(s);
  return s;
};
const join = (s, code, name, key = `kunci-rahasia-${name}`.padEnd(20, '0')) => s.emitWithAck('room:join', { code, name, key, look: {} });
const demo = (id) => ({ source: 'demo', trackId: `demo:${id}` });
const settle = () => new Promise((r) => setTimeout(r, 60));

test('sesi jam: gabung, antre, kontrol, izin, dan identitas', async () => {
  const [ani, budi, cici] = [client(), client(), client()];
  const { code } = await ani.emitWithAck('room:create');
  assert.match(code, /^[A-Z0-9]{5}$/);

  const a = await join(ani, code, 'Ani');
  const b = await join(budi, code, 'Budi');
  const c = await join(cici, code, 'Cici');
  assert.equal(a.state.hostId, a.you);
  assert.ok(!JSON.stringify(c.state).includes('kunci-rahasia'), 'kunci sesi tidak boleh bocor ke peserta lain');
  assert.ok((await join(client(), 'ZZZZZ', 'Dodi')).gone);

  // Antrean
  assert.equal((await budi.emitWithAck('queue:add', demo('bianglala'))).started, true);
  assert.equal((await budi.emitWithAck('queue:add', demo('jedag-8bit'))).place, 1);
  assert.equal((await cici.emitWithAck('queue:add', demo('palu-godam'))).place, 1);
  assert.match((await ani.emitWithAck('queue:add', demo('bianglala'))).error, /sudah ada/);
  assert.match((await ani.emitWithAck('queue:add', { uri: 'ngawur' })).error, /tidak bisa/);
  await settle();
  assert.equal(ani.state.current.addedByName, 'Budi');

  // Kontrol bersama lalu mode host
  const itemId = ani.state.current.id;
  await cici.emitWithAck('player:toggle', { itemId, playing: false });
  await settle();
  assert.equal(ani.state.playback.playing, false);
  assert.match((await cici.emitWithAck('room:settings', { hostOnly: true })).error, /host/);
  await ani.emitWithAck('room:settings', { hostOnly: true });
  assert.match((await cici.emitWithAck('player:toggle', { itemId, playing: true })).error, /host/);
  assert.match((await cici.emitWithAck('vibe:set', { itemId, mood: 'rock' })).error, /host/);
  await ani.emitWithAck('vibe:set', { itemId, mood: 'rock', bpm: 140, offsetMs: 1000 });
  await settle();
  assert.equal(budi.state.current.vibe.mood, 'rock');
  assert.equal(budi.state.current.vibe.bpm, 140);
  assert.match((await ani.emitWithAck('vibe:set', { itemId, mood: '__proto__' })).error, /tidak dikenal/);
  assert.match((await ani.emitWithAck('vibe:set', { itemId, bpm: 9999, offsetMs: 0 })).error, /Tempo/);

  // Hanya pemilih atau host yang boleh membatalkan
  const jedag = ani.state.queue.find((q) => q.title === 'Jedag 8-Bit');
  assert.match((await cici.emitWithAck('queue:remove', { id: jedag.id })).error, /pemilih/);
  assert.ok((await budi.emitWithAck('queue:remove', { id: jedag.id })).ok);

  // Usul lewati: Cici saja belum cukup, pemilihnya langsung bisa
  assert.equal((await cici.emitWithAck('player:skip', { itemId })).result, 'voted');
  assert.equal((await budi.emitWithAck('player:skip', { itemId })).result, 'skip');
  await settle();
  assert.equal(ani.state.current.title, 'Palu Godam');

  // Tab duplikat ditolak, tapi koneksi lama yang sudah mati boleh diambil alih
  assert.ok((await join(client(), code, 'Ani')).duplicate);
  ani.off('session:alive');
  const back = await join(client(), code, 'Ani');
  assert.equal(back.you, a.you);
  assert.equal(back.state.users.length, 3);
  assert.equal(back.state.hostId, a.you);
});

test('localhost dialihkan ke 127.0.0.1 dan tidak ada rahasia di config', async () => {
  const port = new URL(base).port;
  const res = await fetch(`http://localhost:${port}/r/ABCDE?x=1`, { redirect: 'manual' });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), `http://127.0.0.1:${port}/r/ABCDE?x=1`);
  const page = await fetch(`${base}/r/ABCDE`);
  assert.match(page.headers.get('content-security-policy'), /default-src 'self'/);
  assert.deepEqual(Object.keys(await (await fetch(`${base}/api/config`)).json()), ['spotifyClientId', 'lanOrigin', 'owner', 'fixedUrl', 'loginOrigins']);
});

test('karaoke: menyala untuk semua, mic, geser lirik, dan izin host', async () => {
  const [host, tamu] = [client(), client()];
  const { code } = await host.emitWithAck('room:create');
  await join(host, code, 'Host');
  const { you } = await join(tamu, code, 'Tamu');
  assert.match((await tamu.emitWithAck('karaoke:mic', { on: true })).error, /Belum ada lagu/);
  await host.emitWithAck('queue:add', demo('bianglala'));
  await tamu.emitWithAck('karaoke:set', { on: true });
  await tamu.emitWithAck('karaoke:mic', { on: true });
  await settle();
  assert.equal(host.state.settings.karaoke, true);
  assert.deepEqual(host.state.singers, [host.state.hostId, you]);

  const itemId = host.state.current.id;
  await tamu.emitWithAck('lyrics:shift', { itemId, shiftMs: 500 });
  assert.match((await tamu.emitWithAck('lyrics:shift', { itemId, shiftMs: 1e9 })).error, /terlalu jauh/);
  await host.emitWithAck('room:settings', { hostOnly: true });
  assert.match((await tamu.emitWithAck('karaoke:set', { on: false })).error, /host/);
  assert.match((await tamu.emitWithAck('lyrics:shift', { itemId, shiftMs: 0 })).error, /host/);
  await settle();
  assert.equal(tamu.state.current.lyricShift, 500);
  assert.equal(tamu.state.settings.karaoke, true);
});

test('titip cari lewat akun host, hasilnya dibersihkan', async () => {
  const [host, tamu] = [client(), client()];
  const { code } = await host.emitWithAck('room:create');
  await join(host, code, 'Host');
  await join(tamu, code, 'Tamu');
  assert.match((await tamu.emitWithAck('catalog:search', { q: 'adele' })).error, /Belum ada/);

  const uri = 'spotify:track:4uLU6hMCjMI75M1A2tKUQC';
  const asked = [];
  host.on('catalog:lookup', (query, ack) => {
    asked.push(query);
    if (query.q === 'rusak') return ack({ error: 'Kuota habis.' });
    ack({ songs: [null, { uri: 'ngawur' }, { uri, title: 'Hello', artists: ['Adele'], durationMs: 295_000, thumb: 'https://jahat.example/x.png', url: 'javascript:1' }], next: 10, token: 'rahasia' });
  });
  await host.emitWithAck('me:lend', { lend: true });
  await settle();
  assert.equal(tamu.state.lenderId, tamu.state.hostId);

  const res = await tamu.emitWithAck('catalog:search', { q: ' adele ', offset: 0 });
  assert.deepEqual(asked[0], { q: 'adele', offset: 0 });
  assert.equal(res.songs.length, 1);
  assert.equal(res.songs[0].thumb, null);
  assert.equal(res.songs[0].url, 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC');
  assert.equal(res.next, 10);
  assert.ok(!('token' in res));
  assert.match((await tamu.emitWithAck('catalog:search', { q: 'rusak' })).error, /Lewat akun Host: Kuota habis/);
  assert.match((await tamu.emitWithAck('catalog:search', { q: 'a', offset: -5 })).error, /tidak valid/);

  await host.emitWithAck('me:lend', { lend: false });
  assert.match((await tamu.emitWithAck('catalog:search', { q: 'adele' })).error, /Belum ada/);
});

test('link internet: hanya halaman di komputer sendiri yang boleh menyalakannya', async () => {
  tunnel.open = async () => { tunnel.settle('https://uji.trycloudflare.com'); return tunnel.origin; };
  const host = client();
  const { code } = await host.emitWithAck('room:create');
  await join(host, code, 'Host');

  const strangers = {
    'situs lain di browser yang sama': { origin: 'https://jahat.example' },
    'pengunjung lewat Cloudflare': { 'cf-connecting-ip': '203.0.113.9' },
    'pengunjung lewat Tailscale': { 'x-forwarded-host': 'mac.ekor.ts.net' },
    'alamat publik': { host: 'uji.trycloudflare.com' },
  };
  for (const [who, headers] of Object.entries(strangers)) {
    assert.match((await client(headers).emitWithAck('share:set', { on: true })).error, /hanya bisa diatur/, who);
    const res = await (await fetch(`${base}/api/config`, { headers })).json();
    if (who !== 'alamat publik') assert.equal(res.owner, false, who); // fetch tidak mengizinkan mengganti Host
  }
  assert.equal(tunnel.origin, null);

  assert.equal((await host.emitWithAck('share:set', { on: true })).origin, 'https://uji.trycloudflare.com');
  await settle();
  assert.equal(host.state.shareOrigin, 'https://uji.trycloudflare.com');
  await host.emitWithAck('share:set', { on: false });
  await settle();
  assert.equal(host.state.shareOrigin, null);
});

test('antrean habis: kaset berikutnya jalan sendiri, dan berhenti kalau dimatikan', async () => {
  const ani = client();
  const { code } = await ani.emitWithAck('room:create');
  await join(ani, code, 'Ani');
  await ani.emitWithAck('queue:add', demo('bianglala'));
  await settle();
  const { upNext } = ani.state;
  assert.equal(upNext.source, 'demo');
  assert.notEqual(upNext.trackId, 'demo:bianglala');

  await ani.emitWithAck('player:skip', { itemId: ani.state.current.id });
  await settle();
  assert.equal(ani.state.current.id, upNext.id);
  assert.equal(ani.state.current.addedById, null);
  assert.equal(ani.state.playback.playing, true);

  await ani.emitWithAck('autoplay:set', { on: false });
  await ani.emitWithAck('player:skip', { itemId: ani.state.current.id });
  await settle();
  assert.equal(ani.state.current, null);

  await ani.emitWithAck('autoplay:set', { on: true });
  await settle();
  assert.ok(ani.state.current, 'dinyalakan lagi: musik lanjut');
});

test('perangkat peserta terlihat oleh semua, dan kiriman ngawur tidak ikut tersebar', async () => {
  const [ani, budi] = [client(), client()];
  const { code } = await ani.emitWithAck('room:create');
  const hello = (s, name, device) => s.emitWithAck('room:join', { code, name, key: `kunci-rahasia-${name}`.padEnd(20, '0'), look: {}, device });
  await hello(ani, 'Ani', { type: 'mac', browser: 'Chrome', nama: 'MacBook rahasia' });
  await hello(budi, 'Budi', { type: '<b>', browser: 'x' });
  await settle();
  assert.deepEqual(budi.state.users.map((u) => u.device), [{ type: 'mac', browser: 'Chrome' }, { type: 'lain', browser: null }]);
});

test('kunci dan keluarkan: hanya host, dan yang dikeluarkan benar-benar terputus', async () => {
  const [host, tamu, usil] = [client(), client(), client()];
  const { code } = await host.emitWithAck('room:create');
  await join(host, code, 'Host');
  await join(tamu, code, 'Tamu');
  const { you } = await join(usil, code, 'Usil');
  assert.match((await tamu.emitWithAck('room:kick', { userId: you })).error, /Cuma host/);
  assert.match((await host.emitWithAck('room:kick', { userId: host.state.hostId })).error, /Pulang/);

  let kicked = false;
  usil.on('room:kicked', () => { kicked = true; });
  assert.ok((await host.emitWithAck('room:kick', { userId: you })).ok);
  await settle();
  assert.ok(kicked);
  assert.equal(tamu.state.users.length, 2);
  assert.equal(tamu.state.settings.locked, true);
  assert.match((await usil.emitWithAck('floor:say', { text: 'hei' })).error, /belum masuk/);
  // Server menganggap 127.0.0.1 sebagai pemilik, jadi tamu dicoba sebagai pengunjung dari luar.
  const outside = () => client({ 'cf-connecting-ip': '203.0.113.9' });
  assert.match((await join(outside(), code, 'Usil')).error, /mengeluarkanmu/);
  assert.match((await join(outside(), code, 'Baru')).error, /dikunci/);
  await host.emitWithAck('room:settings', { locked: false });
  assert.equal(host.state.settings.hostOnly, false, 'pengaturan lain tidak ikut berubah');
  assert.ok((await join(outside(), code, 'Baru')).ok);
});

test('joget kompak: satu pemimpin, gerakannya sampai ke semua, dan yang lain tidak bisa menyela', async () => {
  const [host, budi] = [client(), client()];
  const { code } = await host.emitWithAck('room:create');
  await join(host, code, 'Host');
  const { you } = await join(budi, code, 'Budi');
  await budi.emitWithAck('dance:lead', { on: true });
  await budi.emitWithAck('floor:move', { move: 'poco' });
  await settle();
  assert.deepEqual(host.state.dance, { leaderId: you, move: 'poco' });
  assert.match((await host.emitWithAck('dance:lead', { on: true })).error, /Budi sedang memimpin/);
  assert.match((await host.emitWithAck('floor:move', { move: 'goyang' })).error, /ikuti Budi/);
  assert.ok((await host.emitWithAck('dance:lead', { on: false })).ok, 'host boleh menghentikan');
  await settle();
  assert.equal(budi.state.dance.leaderId, null);
});

test('selera: tolak lagu otomatis langsung dilewati host, pilihan teman tidak bisa ditolak', async () => {
  const [host, tamu] = [client(), client()];
  const { code } = await host.emitWithAck('room:create');
  await join(host, code, 'Host');
  await join(tamu, code, 'Tamu');
  await host.emitWithAck('queue:add', demo('bianglala'));
  await settle();
  const picked = host.state.current;
  assert.match((await tamu.emitWithAck('taste:set', { itemId: picked.id, value: -1 })).error, /pilihan teman/);
  await tamu.emitWithAck('taste:set', { itemId: picked.id, value: 1 });
  await settle();
  assert.equal(host.state.taste.up.length, 1);

  await host.emitWithAck('player:skip', { itemId: picked.id });
  await settle();
  const auto = host.state.current;
  assert.equal(auto.addedById, null);
  await tamu.emitWithAck('taste:set', { itemId: auto.id, value: -1 });
  await settle();
  assert.equal(host.state.votes.length, 1, 'tamu: dihitung sebagai usul lewati');
  await tamu.emitWithAck('taste:set', { itemId: auto.id, value: 0 });
  await settle();
  assert.equal(host.state.votes.length, 0);
  assert.equal((await host.emitWithAck('taste:set', { itemId: auto.id, value: -1 })).skipped, true);
  await settle();
  assert.notEqual(host.state.current.trackId, auto.trackId);
  assert.equal((await tamu.emitWithAck('taste:set', { itemId: 'basi', value: 1 })).ok, true);
});

test('room tersimpan bisa dilanjutkan, dan hanya terlihat oleh orang yang pernah di dalamnya', async () => {
  const ani = client();
  const key = 'kunci-rahasia-lanjut';
  const { code } = await ani.emitWithAck('room:create');
  await join(ani, code, 'Ani', key);
  await ani.emitWithAck('queue:add', demo('bianglala'));
  await ani.emitWithAck('queue:add', demo('jedag-8bit'));
  const data = JSON.parse(JSON.stringify(saved()));
  assert.ok(!JSON.stringify(data).includes(key), 'kunci sesi tidak ikut tersimpan');

  await ani.emitWithAck('room:leave');
  rooms.delete(code);
  restore(data);
  assert.equal((await ani.emitWithAck('room:peek', { code, key: 'kunci-rahasia-orang-lain' })).room, null);
  assert.deepEqual((await ani.emitWithAck('room:peek', { code, key })).room, { code, title: 'Bianglala', queue: 1, people: 0 });
  const { you, state } = await join(ani, code, 'Ani', key);
  assert.equal(state.hostId, you);
  assert.equal(state.playback.playing, false);
  assert.equal(state.queue.length, 1);

  rooms.delete(code);
  restore({ rooms: [{ ...data.rooms.find((r) => r.code === code), idleSince: Date.now() - 4 * 24 * 3600_000 }, null, { code: 'RUSAK' }] });
  assert.ok(!rooms.has(code), 'lebih dari tiga hari: dibuang');
  assert.ok(!rooms.has('RUSAK'));
});

test('lokasi joget berlaku untuk semua dan mengikuti mode host', async () => {
  const [host, tamu] = [client(), client()];
  const { code } = await host.emitWithAck('room:create');
  await join(host, code, 'Host');
  await join(tamu, code, 'Tamu');
  assert.equal(host.state.settings.venue, 'pasar');
  await tamu.emitWithAck('venue:set', { venue: 'pantai' });
  await settle();
  assert.equal(host.state.settings.venue, 'pantai');
  for (const venue of ['bulan', '__proto__', undefined]) assert.match((await tamu.emitWithAck('venue:set', { venue })).error, /tidak dikenal/);
  await host.emitWithAck('room:settings', { hostOnly: true });
  assert.match((await tamu.emitWithAck('venue:set', { venue: 'kelab' })).error, /host/);
});
