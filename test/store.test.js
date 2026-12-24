import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store, dataDir } from '../src/store.js';

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'jam-malam-uji-'));
test.after(() => fs.rmSync(folder, { recursive: true }));

test('folder simpanan mengikuti kebiasaan tiap sistem', () => {
  assert.equal(dataDir({}, 'darwin', '/Users/x'), '/Users/x/Library/Application Support/Jam Malam');
  assert.equal(dataDir({}, 'linux', '/home/x'), '/home/x/.local/share/jam-malam');
  assert.equal(dataDir({ DATA_DIR: '/data' }, 'darwin', '/Users/x'), '/data');
});

test('simpan, baca lagi, dan hanya bisa dibaca pemiliknya', () => {
  const file = path.join(folder, 'dalam/lagi/server.json');
  const store = new Store(file, () => ({ rooms: [1, 2] }));
  assert.equal(store.load(), null);
  store.flush();
  assert.deepEqual(store.load(), { rooms: [1, 2] });
  assert.equal(fs.statSync(file).mode & 0o077, 0);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['server.json']);
});

test('berkas rusak disisihkan, bukan ditimpa diam-diam', (t) => {
  t.mock.method(console, 'error', () => {});
  const file = path.join(folder, 'rusak.json');
  fs.writeFileSync(file, '{"rooms": [');
  assert.equal(new Store(file, () => ({})).load(), null);
  assert.ok(fs.existsSync(`${file}.rusak`));
});
