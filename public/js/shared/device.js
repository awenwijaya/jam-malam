// Jenis perangkat peserta, supaya semua orang tahu lagunya berbunyi di mana.
// Yang dikirim hanya jenis dan nama browser, bukan nama perangkat atau user agent.

const DEVICES = {
  app: 'app Mac', mac: 'Mac', windows: 'Windows', linux: 'Linux', chromebook: 'Chromebook',
  iphone: 'iPhone', ipad: 'iPad', android: 'HP Android', tablet: 'tablet Android', lain: 'perangkat lain',
};
const BROWSERS = ['Edge', 'Opera', 'Samsung Internet', 'Firefox', 'Chrome', 'Safari'];
const DESKTOP = new Set(['mac', 'windows', 'linux', 'chromebook']);

export function cleanDevice(raw) {
  const type = Object.hasOwn(DEVICES, raw?.type ?? '') ? raw.type : 'lain';
  return { type, browser: DESKTOP.has(type) && BROWSERS.includes(raw?.browser) ? raw.browser : null };
}

export const deviceLabel = ({ type, browser }) => (browser ? `${browser} di ${DEVICES[type]}` : DEVICES[type]);

export function detectDevice(ua, { touchPoints = 0, inApp = false } = {}) {
  if (inApp) return cleanDevice({ type: 'app' });
  // iPad menyamar sebagai Mac; bedanya, Mac tidak punya layar sentuh.
  const type = /iPhone|iPod/.test(ua) ? 'iphone'
    : /iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1) ? 'ipad'
      : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'android' : 'tablet')
        : /CrOS/.test(ua) ? 'chromebook' : /Windows/.test(ua) ? 'windows' : /Macintosh/.test(ua) ? 'mac' : /Linux/.test(ua) ? 'linux' : 'lain';
  // Urutannya penting: hampir semua browser mengaku Chrome dan Safari.
  const marks = [/Edg\//, /OPR\//, /SamsungBrowser\//, /Firefox\//, /Chrome\//, /Safari\//];
  return cleanDevice({ type, browser: BROWSERS[marks.findIndex((re) => re.test(ua))] });
}
