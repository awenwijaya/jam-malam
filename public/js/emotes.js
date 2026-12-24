// Emote pixel 9x9: dipakai di tombol dan melayang di atas persona.
const PALETTE = { r: '#e8403a', R: '#a3262a', o: '#ff9a2e', y: '#ffc83d', w: '#fff6e6', k: '#1b1220', b: '#5db5ff', B: '#2c6fb8', s: '#f6c69a', S: '#c98f5f', p: '#ffb3c4' };

export const EMOTES = {
  hati: { label: 'Suka', map: [' rr   rr ', 'rprr rrrr', 'rprrrrrrr', 'rrrrrrrrR', ' rrrrrrR ', '  rrrrR  ', '   rrR   ', '    R    '] },
  api: { label: 'Panas', map: ['    r    ', '   rr  r ', '  rro rr ', ' rroorr  ', ' rooyor r', 'rrooyyorr', 'rooywyyor', ' royywyr ', '  rrrrr  '] },
  ketawa: { label: 'Ngakak', map: ['  yyyyy  ', ' yyyyyyy ', 'ykkyyykky', 'yykkykkyy', 'byyyyyyyb', 'bkkkkkkkb', ' ykrrrky ', '  ykkky  '] },
  tepuk: { label: 'Tepuk', map: [' y  s  y ', '   sss   ', ' s sss s ', ' sssssSs ', 'sssssSss ', 'ssssSsss ', ' sssSss  ', '  sSss   ', '  BBBB   '] },
  nangis: { label: 'Mewek', map: ['  yyyyy  ', ' yyyyyyy ', 'yykyyykyy', 'ykkyyykky', 'ybyyyyyby', 'ybykkkyby', ' bkyyykb ', ' byyyyyb '] },
  bintang: { label: 'Mantap', map: ['    y    ', '   ywy   ', '   yyy   ', 'yyyyyyyyy', ' ywyyyyo ', '  yyyyo  ', ' yyyoyyo ', ' yyo oyo ', ' o     o '] },
};

const cache = new Map();

export function emoteCanvas(id) {
  if (cache.has(id)) return cache.get(id);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 9;
  const ctx = canvas.getContext('2d');
  EMOTES[id].map.forEach((row, y) => [...row].forEach((ch, x) => {
    if (!PALETTE[ch]) return;
    ctx.fillStyle = PALETTE[ch];
    ctx.fillRect(x, y, 1, 1);
  }));
  cache.set(id, canvas);
  return canvas;
}
