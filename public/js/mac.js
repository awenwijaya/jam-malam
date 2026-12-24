// Jembatan ke app Mac (folder mac/). Di browser biasa semuanya diam.
const bridge = window.webkit?.messageHandlers?.jamMalam;

export const inMacApp = Boolean(bridge);
/** Login dari app Mac dibuka di browser; awalan ini menandai hasilnya harus dikembalikan ke app. */
export const MAC_STATE = 'mac-';
export const MAC_CALLBACK = 'jammalam://callback';

/** Ringkasan room untuk menu, judul jendela, dan ikon menu bar. */
export function tellMac(state, { tv = false } = {}) {
  bridge?.postMessage(state && {
    code: state.code,
    people: state.users.filter((u) => u.online).length,
    title: state.current?.title ?? '',
    artist: state.current?.artists.join(', ') ?? '',
    playing: Boolean(state.current && state.playback.playing),
    karaoke: state.settings.karaoke,
    shared: Boolean(state.shareOrigin),
    tv,
  });
}
