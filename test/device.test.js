import test from 'node:test';
import assert from 'node:assert/strict';
import { detectDevice, deviceLabel } from '../public/js/shared/device.js';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko)';
const label = (ua, extra) => deviceLabel(detectDevice(ua, extra));

test('jenis perangkat dan browser dikenali', () => {
  assert.equal(label(`${MAC} Chrome/140.0.0.0 Safari/537.36`), 'Chrome di Mac');
  assert.equal(label(`${MAC} Version/19.0 Safari/605.1.15`), 'Safari di Mac');
  assert.equal(label(`${MAC} Version/19.0 Safari/605.1.15`, { touchPoints: 5 }), 'iPad');
  assert.equal(label(`${MAC}`, { inApp: true }), 'app Mac');
  assert.equal(label('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36 Edg/140.0'), 'Edge di Windows');
  assert.equal(label('Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0'), 'Firefox di Linux');
  assert.equal(label('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'), 'iPhone');
  assert.equal(label('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36'), 'HP Android');
  assert.equal(label('curl/8'), 'perangkat lain');
});
