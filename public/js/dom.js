export const $ = (id) => document.getElementById(id);

/** h('li.song', { onclick }, anak, ...) tanpa innerHTML, jadi judul lagu tidak bisa menyuntik HTML. */
export function h(spec, props = {}, ...children) {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key in el && key !== 'list') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export const fmtTime = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function toast(message, kind = 'info') {
  const el = h(`p.toast.toast-${kind}`, {}, message);
  $('toasts').append(el);
  setTimeout(() => el.remove(), kind === 'error' ? 6000 : 3200);
}

/** Sampul Spotify ditampilkan utuh; kaset demo digambar dengan CSS. */
export function artwork(song, size = '') {
  const src = song.thumb ?? song.cover;
  if (src) return h(`img.cover${size}`, { src, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' });
  return h(`span.tape${size ? size.replace('cover', 'tape') : ''}`, { ariaHidden: 'true' });
}
