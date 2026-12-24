import test from 'node:test';
import assert from 'node:assert/strict';
import { Room, START_LEAD_MS } from '../src/room.js';

function setup(...names) {
  let clock = 1_000_000;
  const room = new Room('ABCDE', () => clock);
  for (const name of names) {
    room.addUser({ id: name, name });
    clock++;
  }
  return { room, tick: (ms) => { clock += ms; } };
}
const song = (title) => ({ title, durationMs: 60_000 });
const titles = (room) => room.queue.map((q) => q.title);

test('lagu pertama langsung diputar setelah aba-aba', () => {
  const { room, tick } = setup('ani');
  room.addToQueue('ani', song('a1'));
  assert.equal(room.current.title, 'a1');
  assert.equal(room.position(), 0);
  tick(START_LEAD_MS + 5000);
  assert.equal(room.position(), 5000);
  assert.equal(room.remainingMs(), 55_000);
});

test('antrean bergiliran walau satu orang memborong', () => {
  const { room } = setup('ani', 'budi', 'cici');
  for (const t of ['a1', 'a2', 'a3', 'a4']) room.addToQueue('ani', song(t));
  room.addToQueue('budi', song('b1'));
  room.addToQueue('cici', song('c1'));
  room.addToQueue('budi', song('b2'));
  assert.deepEqual(titles(room), ['b1', 'c1', 'a2', 'b2', 'a3', 'a4']);
});

test('pendatang baru tidak menunggu semua lagu lama, tapi juga tidak menyalip giliran yang setara', () => {
  const { room } = setup('ani', 'budi');
  for (const t of ['a1', 'a2', 'a3']) room.addToQueue('ani', song(t));
  room.next();
  assert.equal(room.current.title, 'a2');
  room.addToQueue('budi', song('b1'));
  assert.deepEqual(titles(room), ['b1', 'a3']);
});

test('membatalkan lagu memajukan lagu lain milik orang yang sama', () => {
  const { room } = setup('ani', 'budi');
  room.addToQueue('ani', song('a1'));
  room.addToQueue('ani', song('a2'));
  room.addToQueue('budi', song('b1'));
  const b2 = room.addToQueue('budi', song('b2'));
  room.addToQueue('budi', song('b3'));
  assert.deepEqual(titles(room), ['b1', 'a2', 'b2', 'b3']);
  room.removeFromQueue(b2.id);
  assert.deepEqual(titles(room), ['b1', 'a2', 'b3']);
  assert.equal(room.queue[2].round, 1);
  assert.equal(room.removeFromQueue('tidak-ada'), null);
});

test('jeda, lanjut, dan geser mempertahankan posisi', () => {
  const { room, tick } = setup('ani');
  room.addToQueue('ani', song('a1'));
  tick(START_LEAD_MS + 10_000);
  room.setPlaying(false);
  tick(99_000);
  assert.equal(room.position(), 10_000);
  assert.equal(room.remainingMs(), null);
  room.setPlaying(true);
  tick(1000);
  assert.equal(room.position(), 11_000);
  room.seek(1e9);
  assert.equal(room.position(), 59_500);
  room.seek(-5);
  assert.equal(room.position(), 0);
});

test('lewati: pemilih & host langsung, lainnya butuh lebih dari separuh', () => {
  const { room } = setup('host', 'budi', 'cici', 'dodi');
  room.addToQueue('budi', song('b1'));
  assert.equal(room.voteSkip('budi'), 'skip');
  assert.equal(room.voteSkip('host'), 'skip');
  assert.equal(room.votesNeeded(), 3);
  assert.equal(room.voteSkip('cici'), 'voted');
  assert.equal(room.voteSkip('cici'), 'unvoted');
  room.voteSkip('cici');
  assert.equal(room.voteSkip('dodi'), 'voted');
  room.removeUser('host'); // tinggal 3 orang, 2 suara sudah cukup
  assert.equal(room.votePassed(), true);
  assert.equal(room.hostId, 'budi');
});

test('peminjam akun: harus bersedia dan online, host didahulukan', () => {
  const { room } = setup('host', 'budi', 'cici');
  assert.equal(room.lender(), null);
  room.users.get('cici').lends = true;
  assert.equal(room.lender().id, 'cici');
  room.users.get('host').lends = true;
  assert.equal(room.lender().id, 'host');
  room.users.get('host').online = false;
  assert.equal(room.publicState().lenderId, 'cici');
});

test('mic karaoke: pemilih lagu dulu, maksimal empat, pindah saat lagu berganti', () => {
  const { room } = setup('host', 'budi', 'cici', 'dodi', 'eka');
  const lagu = { trackId: 'x', title: 'x', artists: ['x'], durationMs: 60_000 };
  room.addToQueue('budi', { ...lagu });
  room.addToQueue('cici', { ...lagu });
  assert.deepEqual(room.publicState().singers, ['budi']);
  for (const id of ['host', 'cici', 'dodi']) assert.equal(room.setMic(id, true), true);
  assert.equal(room.setMic('eka', true), false);
  assert.equal(room.setMic('budi', false), true);
  assert.equal(room.setMic('eka', true), true);
  room.removeUser('dodi');
  assert.ok(!room.publicState().singers.includes('dodi'));
  room.next();
  assert.deepEqual(room.publicState().singers, ['cici']);
});

test('mode host: hanya host yang mengontrol', () => {
  const { room } = setup('host', 'budi');
  assert.equal(room.canControl('budi'), true);
  room.settings.hostOnly = true;
  assert.equal(room.canControl('budi'), false);
  assert.equal(room.canControl('host'), true);
});

test('lanjut otomatis: hanya saat antrean kosong, dan pilihan orang selalu didahulukan', () => {
  const { room } = setup('ani');
  room.addToQueue('ani', song('a1'));
  assert.ok(room.needsRadio());
  room.setRadio([song('r1'), song('r2')]);
  assert.equal(room.publicState().upNext.title, 'r1');

  room.addToQueue('ani', song('a2'));
  assert.equal(room.publicState().upNext, null);
  assert.equal(room.next().title, 'a2');
  assert.deepEqual(room.radio, [], 'pilihan baru membuang lanjutan dari lagu lama');

  room.setRadio([song('r3'), song('r4')]);
  assert.equal(room.next().title, 'r3');
  assert.equal(room.singers.size, 0);
  room.addToQueue('ani', song('a3'));
  assert.equal(room.next().title, 'a3');

  room.setRadio([song('r5')]);
  room.settings.autoplay = false;
  assert.equal(room.next(), null);
  assert.equal(room.needsRadio(), false);
});
