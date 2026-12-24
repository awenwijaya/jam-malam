import { $, h, fmtTime, toast, artwork } from './dom.js';
import { Spotify } from './spotify.js';
import { Engine } from './engine.js';
import { Stage } from './stage.js';
import { detectDevice, deviceLabel } from './shared/device.js';
import { Picker } from './picker.js';
import { Lyrics } from './lyrics.js';
import { personaEditor } from './persona.js';
import { Sprite, portrait } from './dancer.js';
import { MOVES } from './moves.js';
import { EMOTES, emoteCanvas } from './emotes.js';
import { MOODS, BPM_MIN, BPM_MAX } from './shared/moods.js';
import { VENUES, DEFAULT_VENUE } from './shared/venues.js';
import { cleanLook, randomLook } from './shared/look.js';
import { analyze } from './beat.js';
import { inMacApp, tellMac } from './mac.js';
import { recapView, recapText } from './recap.js';
import { TvMode, drawQr } from './tv.js';

const PROFILE_KEY = 'jm.profile';
const SESSION_KEY = 'jm.key';
const JOINED_KEY = 'jm.joined';
const LEND_KEY = 'jm.lend'; // kode room tempat akunku dipinjamkan untuk mencari
const LAST_KEY = 'jm.last'; // room terakhir + kunciku di sana, supaya bisa dilanjutkan setelah app ditutup

const newKey = () => {
  // crypto.randomUUID tidak ada di http biasa (mis. alamat LAN), getRandomValues ada.
  const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  sessionStorage.setItem(SESSION_KEY, key);
  return key;
};

const profile = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE_KEY));
    if (saved) return { name: String(saved.name ?? ''), look: cleanLook(saved.look) };
  } catch { /* profil rusak: buat baru */ }
  return { name: '', look: randomLook() };
})();
const saveProfile = () => localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));

const config = await fetch('/api/config').then((r) => r.json()).catch(() => ({ spotifyClientId: null }));
const spotify = new Spotify(config.spotifyClientId, config.loginOrigins);

const login = location.pathname === '/callback' ? await spotify.finishLogin() : {};

const socket = window.io({ autoConnect: false });
const engine = new Engine(socket, spotify);
const stage = new Stage($('stage'), $('overlay'), { position: () => (state ? engine.position() : performance.now()) });

const tv = new TvMode({ onchange: () => {
  if (!state) return;
  tellMac(state, { tv: tv.on });
  paintDeck(); // di TV yang membaca satu ruangan, jadi "kamu" diganti nama
  paintTv();
} });
const lyrics = new Lyrics({ load: (song) => call('lyrics:get', { itemId: song.id }), position: () => engine.position() });

let state = null; // state room terakhir dari server
let me = null; // id publikku di room ini
let roomCode = /^\/r\/([A-Za-z0-9]{5})$/.exec(location.pathname)?.[1].toUpperCase() ?? null;

// ---------------------------------------------------------------------------
// Layar depan
// ---------------------------------------------------------------------------
const lobbyEditor = personaEditor($('lobbyPersona'), profile.look, (look) => {
  profile.look = look;
  saveProfile();
  showLobbyStage();
});
const roomEditor = personaEditor($('roomPersona'), profile.look, (look) => {
  profile.look = look;
  saveProfile();
  clearTimeout(roomEditor.timer);
  roomEditor.timer = setTimeout(() => send('me:look', { look }), 250);
});

let lobbyMood = 0;
let lobbyTimer = null;
function showLobbyStage() {
  if (state) return;
  stage.setPeople([{ id: 'aku', name: profile.name || 'Kamu', look: profile.look, joinedAt: 0 }]);
  const mood = ['pop', 'koplo', 'disko', 'jedag', 'santai', 'rock', 'hiphop', 'galau'][lobbyMood % 8];
  stage.setSong({ id: `lobi-${mood}`, mood, bpm: mood === 'galau' || mood === 'santai' ? 84 : 118, offsetMs: 0, performerIds: ['aku'], playing: true });
}

function showLobby(message) {
  state = null;
  tellMac(null);
  me = null;
  document.body.dataset.view = 'lobby';
  document.title = 'Jam Malam: joget bareng, giliran pilih lagu';
  engine.stop();
  lyrics.setSong(null);
  $('nameInput').value = profile.name;
  lobbyEditor.set(profile.look);
  $('freshActions').hidden = Boolean(roomCode);
  $('invitedActions').hidden = !roomCode;
  $('invitedCode').textContent = roomCode ?? '';
  $('lobbyAlert').hidden = !message;
  $('lobbyAlert').textContent = message ?? '';
  for (const el of document.querySelectorAll('dialog[open]')) el.close();
  stage.setPeople([]);
  stage.setDance(null);
  stage.setVenue(DEFAULT_VENUE);
  showLobbyStage();
  clearInterval(lobbyTimer);
  lobbyTimer = setInterval(() => {
    lobbyMood++;
    showLobbyStage();
  }, 9000);
  tv.close();
  offerResume();
}

// ----- Melanjutkan room terakhir -------------------------------------------------
const lastRoom = () => {
  try { return JSON.parse(localStorage.getItem(LAST_KEY)); } catch { return null; }
};
function rememberRoom() {
  localStorage.setItem(LAST_KEY, JSON.stringify({ code: roomCode, key: sessionStorage.getItem(SESSION_KEY), lend: sessionStorage.getItem(LEND_KEY) === roomCode }));
}

async function offerResume() {
  $('resume').hidden = true;
  const last = lastRoom();
  if (!last || !profile.name || (roomCode && roomCode !== last.code)) return;
  await connected();
  const { room } = await call('room:peek', { code: last.code, key: last.key });
  if (state) return;
  if (!room) return localStorage.getItem(LAST_KEY) && room === null && localStorage.removeItem(LAST_KEY);
  $('resumeTitle').textContent = `Room ${room.code} masih ada`;
  $('resumeInfo').textContent = [room.title && `Terakhir: ${room.title}`, room.queue ? `${room.queue} lagu di antrean` : 'antrean kosong', room.people && `${room.people} orang di dalam`].filter(Boolean).join(', ');
  $('resume').hidden = false;
}
$('resumeGo').addEventListener('click', async () => {
  const last = lastRoom();
  engine.unlock();
  sessionStorage.setItem(SESSION_KEY, last.key);
  if (last.lend) sessionStorage.setItem(LEND_KEY, last.code);
  await connected();
  join(last.code);
});

$('nameInput').addEventListener('input', () => {
  profile.name = $('nameInput').value.trim();
  saveProfile();
  showLobbyStage();
});

$('codeInput').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
$('codeInput').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  $('joinForm').requestSubmit(document.querySelector('button[value=join]'));
});

$('joinForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const action = e.submitter?.value ?? (roomCode ? 'invited' : 'create');
  engine.unlock();
  await connected();
  if (action === 'create') {
    const res = await call('room:create');
    if (res.error) return showLobby(res.error);
    // Pembuat room meminjamkan pencariannya sejak awal; peserta lain harus menyalakannya sendiri.
    sessionStorage.setItem(LEND_KEY, res.code);
    return join(res.code);
  }
  const code = action === 'join' ? $('codeInput').value.trim() : roomCode;
  if (!/^[A-Z0-9]{5}$/.test(code)) {
    $('codeInput').focus();
    return toast('Kode room terdiri dari 5 huruf/angka.', 'error');
  }
  join(code);
});

// ---------------------------------------------------------------------------
// Koneksi
// ---------------------------------------------------------------------------
const SLOW = { 'lyrics:get': 20_000, 'share:set': 130_000 };
const call = (event, ...args) => socket.timeout(SLOW[event] ?? 8000).emitWithAck(event, ...args).catch(() => ({ error: 'Server tidak menjawab. Cek koneksimu.' }));

async function send(event, payload = {}) {
  const res = await call(event, payload);
  if (res.error) toast(res.error, 'error');
  return res;
}

function connected() {
  if (socket.connected) return Promise.resolve();
  socket.connect();
  return new Promise((resolve) => { socket.once('connect', resolve); });
}

async function join(code) {
  let key = sessionStorage.getItem(SESSION_KEY) ?? newKey();
  const device = detectDevice(navigator.userAgent, { touchPoints: navigator.maxTouchPoints, inApp: inMacApp });
  const hello = () => call('room:join', { code, key, name: profile.name, look: profile.look, device });
  let res = await hello();
  if (res.duplicate) {
    // Tab hasil "duplikat" membawa kunci yang sama: jadikan orang baru.
    key = newKey();
    res = await hello();
  }
  if (res.error || res.duplicate) {
    sessionStorage.removeItem(JOINED_KEY);
    if (res.gone) {
      roomCode = null;
      history.replaceState(null, '', '/');
    }
    return showLobby(res.error ?? 'Tidak bisa masuk. Coba lagi.');
  }
  roomCode = code;
  me = res.you;
  sessionStorage.setItem(JOINED_KEY, code);
  rememberRoom();
  if (location.pathname !== `/r/${code}`) history.pushState(null, '', `/r/${code}`);
  clearInterval(lobbyTimer);
  if (document.body.dataset.view !== 'room') stage.setPeople([]);
  document.body.dataset.view = 'room';
  document.title = `Room ${code} | Jam Malam`;
  $('roomCode').textContent = code;
  await engine.syncClock();
  onState(res.state);
  spotify.startPlayer();
  if (res.state.current && !res.state.playback.playing && res.state.users.length === 1) toast('Room dilanjutkan dari terakhir kali. Klik Lanjut untuk memutar lagi.');
}

socket.on('connect', () => {
  if (state && roomCode) join(roomCode); // tersambung kembali setelah putus
});
socket.on('disconnect', (reason) => {
  if (state && reason !== 'io client disconnect') toast('Koneksi putus, menyambung lagi...', 'error');
});
socket.on('room:kicked', () => {
  sessionStorage.removeItem(JOINED_KEY);
  localStorage.removeItem(LAST_KEY);
  roomCode = null;
  history.replaceState(null, '', '/');
  showLobby('Host mengeluarkanmu dari room ini.');
});
socket.on('session:alive', (ack) => ack(true));
socket.on('room:state', (s) => state && onState(s));
socket.on('room:news', ({ text }) => news(text));
socket.on('floor:emote', ({ userId, emote }) => stage.emote(userId, emote));
socket.on('floor:move', ({ userId, move }) => stage.move(userId, move));
socket.on('floor:say', (msg) => {
  stage.say(msg.userId, msg.text);
  addChat(msg);
});

// Teman yang belum login menitipkan pencarian ke sini. Hanya pencarian: koleksiku tidak ikut terbuka.
socket.on('catalog:lookup', async ({ q, offset }, ack) => {
  try {
    if (!willLend()) throw new Error('Peminjaman akun sudah dimatikan.');
    ack(await spotify.search(String(q), Number(offset)));
  } catch (err) {
    ack({ error: err.message });
  }
});

// Lanjut otomatis: apa yang disiapkan Spotify sesudah lagu ini di akunku.
socket.on('autoplay:lineup', async ({ uri }, ack) => {
  ack({ songs: willLend() ? await spotify.lineup(uri).catch(() => []) : [] });
});

const willLend = () => spotify.connected && sessionStorage.getItem(LEND_KEY) === roomCode;
function syncLend() {
  if (state && socket.connected && user(me)?.lends !== willLend()) call('me:lend', { lend: willLend() });
}

// Server meminta salah satu browser mengukur tempo & energi dari cuplikan 30 detik.
socket.on('vibe:measure', async ({ previewUrl }, ack) => {
  try {
    const bytes = await (await fetch(previewUrl, { referrerPolicy: 'no-referrer' })).arrayBuffer();
    const audio = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes);
    const mono = new Float32Array(audio.length);
    for (let c = 0; c < audio.numberOfChannels; c++) {
      const data = audio.getChannelData(c);
      for (let i = 0; i < mono.length; i++) mono[i] += data[i] / audio.numberOfChannels;
    }
    ack(analyze(mono, audio.sampleRate));
  } catch {
    ack(null);
  }
});

let tickerTimer = null;
function news(text) {
  $('ticker').textContent = text;
  clearTimeout(tickerTimer);
  tickerTimer = setTimeout(() => { $('ticker').textContent = ''; }, 5000);
}

// ---------------------------------------------------------------------------
// Room
// ---------------------------------------------------------------------------
const portraits = new Map();
function head(look) {
  const key = JSON.stringify(look);
  if (!portraits.has(key)) portraits.set(key, portrait(look).toDataURL());
  return h('img.head', { src: portraits.get(key), alt: '' });
}

const user = (id) => state?.users.find((u) => u.id === id);
const isHost = () => state?.hostId === me;
const canControl = () => !state.settings.hostOnly || isHost();

function onState(next) {
  state = next;
  tellMac(next, { tv: tv.on });
  paintInvite();
  engine.update(next);
  stage.setPeople(next.users.map((u) => ({ ...u, you: u.id === me, loud: next.playback.playing && isLoud(u) })));
  stage.setDance(next.dance);
  stage.setVenue(next.settings.venue);
  $('venuePick').value = next.settings.venue;
  $('venuePick').disabled = !canControl();
  document.body.toggleAttribute('data-karaoke', next.settings.karaoke);
  lyrics.setSong(next.current, next.settings.karaoke);
  paintKaraoke();
  paintStageSong();
  paintDeck();
  paintQueue();
  paintPeople();
  paintDance();
  paintTaste();
  paintTv();
  picker.setLender(next.lenderId === me ? null : user(next.lenderId) ?? null);
  syncLend();
  picker.setQueued([next.current, ...next.queue].filter(Boolean).map((q) => q.trackId));
}

function paintStageSong() {
  const song = state.current;
  stage.setSong(song && {
    id: song.id, mood: song.vibe.mood, bpm: song.vibe.bpm, offsetMs: song.vibe.offsetMs, playing: state.playback.playing,
    karaoke: state.settings.karaoke,
    performerIds: state.settings.karaoke ? state.singers : [song.addedById].filter(Boolean),
  });
  $('sceneHint').hidden = Boolean(song);
}

const isLoud = (u) => u.online && u.audio !== 'senyap';
const MAX_WHERE = 3;

/** Di perangkat siapa saja lagunya berbunyi, terlihat oleh semua peserta. */
function paintWhere() {
  const places = state.users.filter(isLoud).map((u) => `${u.id === me && !tv.on ? 'perangkatmu' : u.name} (${deviceLabel(u.device)})`);
  const rest = places.length - MAX_WHERE;
  const el = $('deckWhere');
  el.hidden = !state.current;
  el.classList.toggle('is-quiet', !places.length || !state.playback.playing);
  el.textContent = !places.length ? 'Belum berbunyi di perangkat siapa pun'
    : `${state.playback.playing ? 'Berbunyi di' : 'Dijeda di'} ${places.slice(0, MAX_WHERE).join(', ')}${rest > 0 ? `, dan ${rest} lagi` : ''}`;
  el.title = places.join(', ');
}

function paintDeck() {
  paintWhere();
  const song = state.current;
  const allowed = Boolean(song) && canControl();
  $('deckTitle').textContent = song?.title ?? 'Belum ada lagu';
  $('deckArtist').textContent = song?.artists.join(', ') ?? 'Ambil lagu dari loket untuk membuka malam ini.';
  $('deckBy').textContent = !song ? '' : song.addedById ? `Pilihan ${song.addedById === me && !tv.on ? 'kamu' : song.addedByName}` : `Lanjut otomatis, ${song.reason}`;
  $('deckCover').hidden = !song?.cover;
  $('deckTape').hidden = Boolean(song?.cover);
  $('deckTape').classList.toggle('is-playing', Boolean(song && state.playback.playing));
  if (song?.cover && $('deckCover').src !== song.cover) $('deckCover').src = song.cover;
  $('deckLink').hidden = !song?.url;
  if (song?.url) $('deckLink').href = song.url;

  $('toggle').disabled = !allowed;
  $('toggle').textContent = song && !state.playback.playing ? 'Lanjut' : 'Jeda';
  $('seek').disabled = !allowed;
  $('timeEnd').textContent = fmtTime(song?.durationMs ?? 0);

  const direct = song && (isHost() || song.addedById === me);
  const voted = state.votes.includes(me);
  $('skip').disabled = !song;
  $('skip').textContent = !song || direct ? 'Lewati' : `${voted ? 'Batal lewati' : 'Usul lewati'} ${state.votes.length}/${state.votesNeeded}`;
  $('skip').title = direct || !song ? '' : 'Lagu dilewati kalau lebih dari separuh orang setuju';

  $('moodPick').disabled = $('tap').disabled = !allowed;
  $('moodPick').value = song?.vibe.mood ?? 'pop';
  if (!taps.length) $('bpm').textContent = song ? `: ${Math.round(song.vibe.bpm)}` : '';
}

// ----- Karaoke -----------------------------------------------------------------
const seconds = (ms) => `${ms > 0 ? '+' : ''}${(ms / 1000).toLocaleString('id-ID')} dtk`;
const originalOf = (song) => song.original ?? { title: song.title.replace(/\s*[([].*?[)\]]/g, '').replace(/\s-\s.*$/, '').trim() || song.title, artist: song.artists[0] };

function paintKaraoke() {
  const on = state.settings.karaoke;
  const song = state.current;
  $('karaoke').setAttribute('aria-pressed', String(on));
  $('karaoke').classList.toggle('btn-quiet', !on);
  $('karaoke').classList.toggle('btn-main', on);
  $('karaoke').disabled = !canControl();
  $('micBar').hidden = !on;
  if (!on) return;
  const holding = state.singers.includes(me);
  $('mic').disabled = !song;
  $('mic').textContent = holding ? 'Taruh mic' : 'Ambil mic';
  $('mic').setAttribute('aria-pressed', String(holding));
  const names = state.singers.map((id) => (id === me ? 'kamu' : user(id)?.name)).filter(Boolean);
  $('singers').textContent = names.length ? `Yang nyanyi: ${names.join(', ')}` : song ? 'Mic kosong, siapa berani?' : '';
  const upNext = state.queue[0] ?? state.upNext;
  $('upNext').textContent = upNext ? `Berikutnya: ${upNext.title}` : '';
  $('shiftBox').hidden = !lyrics.timed;
  $('lyricShift').textContent = seconds(song?.lyricShift ?? 0);
  $('lyricLater').disabled = $('lyricSooner').disabled = !canControl();
  $('noVocal').hidden = song?.source !== 'spotify' || !(spotify.connected || state.lenderId);
}
lyrics.onchange = () => state && paintKaraoke();

function shiftLyrics(step) {
  const song = state.current;
  if (!song) return;
  song.lyricShift = (song.lyricShift ?? 0) + step; // langsung terasa, server menyusul
  paintKaraoke();
  clearTimeout(shiftLyrics.timer);
  shiftLyrics.timer = setTimeout(() => send('lyrics:shift', { itemId: song.id, shiftMs: song.lyricShift }), 250);
}
$('karaoke').addEventListener('click', () => send('karaoke:set', { on: !state.settings.karaoke }));
$('mic').addEventListener('click', () => send('karaoke:mic', { on: !state.singers.includes(me) }));
$('lyricLater').addEventListener('click', () => shiftLyrics(-250));
$('lyricSooner').addEventListener('click', () => shiftLyrics(250));
$('noVocal').addEventListener('click', () => {
  openTab('tabPick');
  picker.searchCover(originalOf(state.current));
  $('panePick').scrollIntoView({ block: 'nearest' });
});

function paintQueue() {
  const { queue, upNext, settings } = state;
  $('autoplay').checked = settings.autoplay;
  $('autoplay').disabled = !canControl();
  $('autoNext').hidden = !upNext;
  if (upNext) {
    $('autoNext').replaceChildren(artwork(upNext), h('span.ticket-text', {}, h('strong', { title: upNext.title }, upNext.title),
      h('span', {}, upNext.artists.join(', ')), h('span.ticket-by', {}, `Lanjut otomatis, ${upNext.reason}`)));
  }
  $('queueCount').textContent = queue.length ? `${queue.length} lagu` : '';
  $('queueEmpty').hidden = queue.length > 0 || Boolean(upNext);
  $('queue').replaceChildren(...queue.map((item, i) => {
    const owner = user(item.addedById);
    const mine = item.addedById === me;
    return h(`li.ticket${mine ? '.is-mine' : ''}`, {},
      h('span.ticket-no', {}, String(i + 1)),
      artwork(item),
      h('span.ticket-text', {}, h('strong', { title: item.title }, item.title), h('span', {}, item.artists.join(', ')),
        h('span.ticket-by', {}, owner && head(owner.look), mine ? 'Kamu' : item.addedByName)),
      (mine || isHost()) && h('button.ticket-x', { type: 'button', ariaLabel: `Batalkan ${item.title}`, title: 'Batalkan', onclick: () => send('queue:remove', { id: item.id }) }, 'x'));
  }));
}

let kicking = null; // klik pertama bertanya, klik kedua mengeluarkan
function kick(id) {
  if (kicking === id) {
    kicking = null;
    return send('room:kick', { userId: id });
  }
  kicking = id;
  paintPeople();
  setTimeout(() => {
    if (kicking !== id) return;
    kicking = null;
    if (state) paintPeople();
  }, 4000);
}

const AUDIO_LABEL = { spotify: 'mendengar lewat Spotify', demo: 'mendengar kaset demo', senyap: 'joget tanpa suara' };

function paintPeople() {
  const online = state.users.filter((u) => u.online);
  $('heads').replaceChildren(...online.slice(0, 5).map((u) => head(u.look)));
  $('crowdCount').textContent = `${online.length} orang`;
  $('peopleList').replaceChildren(...state.users.map((u) => h('li', {}, head(u.look),
    h('span.people-text', {},
      h('strong', {}, u.name, u.id === me ? ' (kamu)' : ''),
      h('span', {}, [u.id === state.hostId && 'host', u.online ? `${AUDIO_LABEL[u.audio]}, ${deviceLabel(u.device)}` : 'sedang terputus', u.id === state.lenderId && 'akunnya dipakai mencari'].filter(Boolean).join(', '))),
    isHost() && u.id !== me && h('span.people-acts', {},
      u.online && h('button.btn.btn-small', { type: 'button', onclick: () => send('room:host', { userId: u.id }) }, 'Jadikan host'),
      h('button.btn.btn-small', { type: 'button', title: 'Room ikut dikunci supaya ia tidak masuk lagi', onclick: () => kick(u.id) }, kicking === u.id ? 'Yakin?' : 'Keluarkan')))));
  $('locked').checked = state.settings.locked;
  $('locked').disabled = !isHost();
  $('hostOnly').checked = state.settings.hostOnly;
  $('hostOnly').disabled = !isHost();
  $('lendRow').hidden = !spotify.connected;
  $('lend').checked = willLend();
}

// ----- Joget kompak ---------------------------------------------------------------
function paintDance() {
  const { leaderId } = state.dance;
  const mine = leaderId === me;
  const leader = user(leaderId);
  $('lead').textContent = mine ? 'Selesai memimpin' : !leader ? 'Pimpin joget' : isHost() ? `Hentikan ${leader.name}` : `Ikut ${leader.name}`;
  $('lead').title = !leader ? 'Semua persona mengikuti gerakanmu' : mine ? 'Pilih gerakan, semua ikut' : `${leader.name} sedang memimpin joget`;
  $('lead').disabled = Boolean(leader) && !mine && !isHost();
  $('lead').setAttribute('aria-pressed', String(mine));
  $('lead').classList.toggle('btn-main', mine);
  $('lead').classList.toggle('btn-quiet', !mine);
  $('movePick').disabled = Boolean(leader) && !mine;
  if (leader) $('movePick').value = state.dance.move ?? '';
}
$('lead').addEventListener('click', () => send('dance:lead', { on: !state.dance.leaderId }));

// ----- Selera ---------------------------------------------------------------------
function paintTaste() {
  const song = state.current;
  const { up, down } = state.taste;
  $('taste').hidden = !song || !state.settings.autoplay;
  if (!song) return;
  for (const [id, label, voters] of [['tasteUp', 'Perbanyak yang mirip', up], ['tasteDown', 'Jangan lagi', down]]) {
    const on = voters.includes(me);
    $(id).textContent = voters.length ? `${label} ${voters.length}` : label;
    $(id).setAttribute('aria-pressed', String(on));
    $(id).classList.toggle('btn-main', on);
    $(id).classList.toggle('btn-quiet', !on);
  }
  $('tasteDown').hidden = Boolean(song.addedById); // pilihan teman tidak ditolak, cukup diusulkan lewat
}
async function rate(value, voters, thanks) {
  const taking = voters.includes(me);
  const res = await send('taste:set', { itemId: state.current?.id, value: taking ? 0 : value });
  if (!res.error && !taking) toast(thanks);
}
$('tasteUp').addEventListener('click', () => rate(1, state.taste.up, 'Oke, lagu lanjutan condong ke yang mirip ini.'));
$('tasteDown').addEventListener('click', () => rate(-1, state.taste.down, 'Oke, artis ini tidak dipilih lagi oleh lanjut otomatis.'));

// ----- Rekap ------------------------------------------------------------------------
let recap = null;
$('openRecap').addEventListener('click', async () => {
  const res = await send('recap:get');
  if (res.error) return;
  recap = res.recap;
  $('recapBody').replaceChildren(...recapView(recap, { me, head }));
  $('recapCopy').hidden = !recap.songs.length;
  $('recap').showModal();
});
$('recapCopy').addEventListener('click', async () => {
  const done = await navigator.clipboard.writeText(recapText(recap)).then(() => true, () => false);
  $('recapCopy').textContent = done ? 'Tersalin!' : 'Browser ini tidak mengizinkan menyalin';
  setTimeout(() => { $('recapCopy').textContent = 'Salin rekap'; }, 1800);
});

// ----- Mode TV ------------------------------------------------------------------------
function paintTv() {
  if (!tv.on) return;
  const next = state.queue[0] ?? state.upNext;
  tv.paint({
    code: state.code, link: reachable() ? inviteUrl() : null, locked: state.settings.locked, sameWifi: !state.shareOrigin && !config.fixedUrl,
    next: next && `Berikutnya: ${next.title}, ${next.addedById ? `pilihan ${user(next.addedById)?.name ?? next.addedByName}` : 'lanjut otomatis'}`,
  });
}
$('tv').addEventListener('click', () => tv.open());

function addChat({ userId, name, text }) {
  $('chatEmpty').hidden = true;
  const owner = user(userId);
  const list = $('chat');
  list.append(h('li', {}, owner && head(owner.look), h('span', {}, h('strong', {}, name), ' ', text)));
  while (list.children.length > 100) list.firstChild.remove();
  list.scrollTop = list.scrollHeight;
  if ($('paneChat').hidden) $('chatDot').hidden = false;
}

// ----- Pemberitahuan suara ---------------------------------------------------
function paintAudio() {
  $('tapGate').hidden = !(state && engine.needsTap && !engine.muted);
  $('mute').textContent = engine.muted ? 'Suara mati' : 'Suara nyala';
  $('mute').setAttribute('aria-pressed', String(engine.muted));
  if (!state) return;
  if (user(me)?.audio !== engine.audio && socket.connected) call('me:audio', { audio: engine.audio });

  const song = state.current;
  let text = '';
  let action = null;
  if (song?.source === 'spotify' && !engine.muted) {
    if (engine.taken) [text, action] = ['Spotify-mu sedang dipakai di perangkat lain.', ['Putar di sini', () => engine.takeOver()]];
    else if (engine.problem) text = engine.problem;
    else if (spotify.status === 'gagal') text = spotify.problem;
    else if (!spotify.connected) {
      text = spotify.canLogin
        ? 'Kamu joget tanpa suara. Mendengar lagu ini butuh Spotify Premium.'
        : 'Kamu joget tanpa suara. Link Wi-Fi ini tidak bisa dipakai login Spotify. Kalau kamu punya Premium, minta host membuat link internet.';
      if (spotify.canLogin) action = ['Sambungkan Spotify', () => spotify.login()];
    } else if (spotify.status === 'menyambung') text = 'Menyambungkan pemutar Spotify...';
  }
  $('notice').hidden = !text;
  $('noticeText').textContent = text;
  $('noticeAction').hidden = !action;
  if (action) {
    $('noticeAction').textContent = action[0];
    $('noticeAction').onclick = () => { engine.unlock(); action[1](); };
  }
}
engine.addEventListener('change', paintAudio);

// ----- Garis waktu -------------------------------------------------------------
let seeking = false;
setInterval(() => {
  if (!state?.current || seeking) return;
  const pos = engine.position();
  $('timeNow').textContent = fmtTime(pos);
  document.body.style.setProperty('--song', `${(pos / state.current.durationMs) * 100}%`);
  $('seek').value = Math.round((pos / state.current.durationMs) * 1000);
  $('seek').style.setProperty('--fill', `${(pos / state.current.durationMs) * 100}%`);
}, 250);
$('seek').addEventListener('input', () => {
  seeking = true;
  $('timeNow').textContent = fmtTime(($('seek').value / 1000) * (state.current?.durationMs ?? 0));
  $('seek').style.setProperty('--fill', `${$('seek').value / 10}%`);
});
$('seek').addEventListener('change', () => {
  seeking = false;
  if (state.current) send('player:seek', { itemId: state.current.id, positionMs: ($('seek').value / 1000) * state.current.durationMs });
});

// ----- Kontrol -----------------------------------------------------------------
$('toggle').addEventListener('click', () => send('player:toggle', { itemId: state.current?.id, playing: !state.playback.playing }));
$('skip').addEventListener('click', () => send('player:skip', { itemId: state.current?.id }));
$('mute').addEventListener('click', () => engine.setMuted(!engine.muted));
$('volume').addEventListener('input', () => engine.setVolume($('volume').value / 100));
$('leave').addEventListener('click', async () => {
  await call('room:leave');
  sessionStorage.removeItem(JOINED_KEY);
  roomCode = null;
  history.pushState(null, '', '/');
  $('resume').hidden = true;
  showLobby();
});
// Link internet didahulukan karena bisa dibuka dari mana saja, termasuk dari Wi-Fi yang sama.
const inviteUrl = () => `${state?.shareOrigin ?? config.lanOrigin ?? location.origin}/r/${roomCode}`;
/** Dari 127.0.0.1 tanpa Wi-Fi maupun link internet, tidak ada alamat yang bisa dibuka HP teman. */
const reachable = () => Boolean(state?.shareOrigin ?? config.lanOrigin) || location.hostname !== '127.0.0.1';
let sharing = null; // jenis link yang sedang disiapkan
let unconfirmed = false; // link tetap menyala tapi belum terbukti bisa dibuka dari luar

function paintInvite() {
  if (!config.owner) return;
  const online = Boolean(state?.shareOrigin);
  const fixed = state?.shareKind === 'tetap';
  $('inviteLink').value = inviteUrl();
  $('inviteQr').hidden = !reachable();
  if (reachable()) drawQr($('inviteQr'), inviteUrl());
  $('inviteReach').textContent = online
    ? `Bisa dibuka dari mana saja, selama Jam Malam di komputer ini menyala.${fixed && unconfirmed ? ' Kalau baru pertama kali, alamatnya butuh sampai 10 menit sebelum bisa dibuka dari luar.' : ''}`
    : config.lanOrigin ? 'Hanya bisa dibuka di Wi-Fi yang sama dengan komputer ini.' : 'Hanya bisa dibuka di komputer ini.';
  $('shareToggle').hidden = config.fixedUrl;
  $('shareFixed').hidden = config.fixedUrl || online;
  $('shareToggle').disabled = $('shareFixed').disabled = Boolean(sharing);
  $('shareToggle').textContent = sharing === 'sementara' ? 'Menyiapkan, bisa sampai 1 menit...' : online ? `Matikan link ${fixed ? 'tetap' : 'internet'}` : 'Buat link internet';
  $('shareFixed').textContent = sharing === 'tetap' ? 'Menyiapkan...' : 'Buat link tetap';
  $('fixedLogin').hidden = !fixed || !config.spotifyClientId;
  if (fixed) {
    $('fixedCallback').value = `${state.shareOrigin}/callback`;
    $('fixedRegistered').checked = config.loginOrigins.includes(state.shareOrigin);
  }
}
async function share(kind) {
  const on = !state.shareOrigin;
  sharing = on ? kind : null;
  $('shareError').hidden = true;
  paintInvite();
  const res = await call('share:set', { on, kind });
  sharing = null;
  unconfirmed = res.confirmed === false;
  paintInvite();
  $('shareError').hidden = !res.error;
  $('shareErrorText').textContent = res.error ?? '';
  $('shareErrorLink').hidden = !res.link;
  if (res.link) $('shareErrorLink').href = res.link;
  if (res.origin) $('inviteCopy').focus();
}
$('shareToggle').addEventListener('click', () => share('sementara'));
$('shareFixed').addEventListener('click', () => share('tetap'));
$('fixedRegistered').addEventListener('change', async () => {
  const on = $('fixedRegistered').checked;
  const res = await send('share:registered', { on });
  if (!res.error) config.loginOrigins = [...config.loginOrigins.filter((o) => o !== state.shareOrigin), ...(on ? [state.shareOrigin] : [])];
  paintInvite();
});
$('inviteCopy').addEventListener('click', async () => {
  await copyInvite();
  $('inviteCopy').textContent = 'Tersalin!';
  setTimeout(() => { $('inviteCopy').textContent = 'Salin'; }, 1800);
});
$('copyLink').addEventListener('click', () => {
  if (!config.owner) return copyInvite();
  $('shareError').hidden = true;
  paintInvite();
  $('invite').showModal();
  $('inviteCopy').focus();
});

async function copyInvite() {
  const link = inviteUrl();
  try {
    await navigator.clipboard.writeText(link);
    $('copyHint').textContent = 'Tersalin!';
    setTimeout(() => { $('copyHint').textContent = config.owner ? 'Undang' : 'Salin link'; }, 1800);
  } catch {
    toast(link);
  }
}
if (config.owner) $('copyHint').textContent = 'Undang';

// ----- Login Spotify dari link internet ------------------------------------------
spotify.onpaste = ({ url, prefix }) => {
  $('loginOpen').href = url;
  $('loginPrefix').textContent = prefix;
  $('loginAddress').value = '';
  $('loginPasteError').hidden = true;
  $('loginPaste').showModal();
};
$('loginAddress').addEventListener('input', async () => {
  const address = $('loginAddress').value;
  if (!address.trim()) return;
  const error = await spotify.finishPaste(address);
  $('loginPasteError').hidden = !error;
  $('loginPasteError').textContent = error ?? '';
  if (error) return;
  $('loginPaste').close();
  toast('Spotify tersambung!');
});

$('moodPick').append(...Object.entries(MOODS).map(([id, m]) => h('option', { value: id }, m.label)));
$('moodPick').addEventListener('change', () => send('vibe:set', { itemId: state.current?.id, mood: $('moodPick').value }));

$('venuePick').append(...Object.entries(VENUES).map(([id, name]) => h('option', { value: id }, name)));
$('venuePick').addEventListener('change', () => send('venue:set', { venue: $('venuePick').value }));

// Ketuk tempo: selain BPM, posisi ketukannya ikut disimpan supaya joget jatuh tepat di beat.
let taps = [];
let tapTimer = null;
function tap() {
  if (!state?.current || $('tap').disabled || !state.playback.playing) return;
  const at = engine.position();
  if (taps.length && at - taps.at(-1) > 2000) taps = [];
  taps.push(at);
  const bpm = taps.length > 1 ? (60000 * (taps.length - 1)) / (taps.at(-1) - taps[0]) : 0;
  $('bpm').textContent = bpm ? `: ${Math.round(bpm)}` : ': ...';
  clearTimeout(tapTimer);
  const itemId = state.current.id;
  tapTimer = setTimeout(() => {
    const done = taps;
    taps = [];
    if (done.length < 5) {
      paintDeck();
      return toast('Ketuk minimal 5 kali mengikuti lagunya.');
    }
    if (bpm < BPM_MIN || bpm > BPM_MAX) {
      paintDeck();
      return toast('Tempo tidak terbaca. Coba ketuk lebih teratur.', 'error');
    }
    const gap = 60000 / bpm;
    const offsetMs = done.reduce((sum, t, i) => sum + (t - i * gap), 0) / done.length;
    send('vibe:set', { itemId, bpm, offsetMs });
  }, 1200);
}
$('tap').addEventListener('pointerdown', tap);
$('tap').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') tap(); });

const emoteIds = Object.keys(EMOTES);
$('emotes').append(...emoteIds.map((id, i) => {
  const btn = h('button.emote', { type: 'button', title: `${EMOTES[id].label} (${i + 1})`, ariaLabel: EMOTES[id].label, onclick: () => call('floor:emote', { emote: id }) });
  btn.append(h('img', { src: emoteCanvas(id).toDataURL(), alt: '' }));
  return btn;
}));

$('movePick').append(h('option', { value: '' }, 'Ikut vibes'),
  ...Object.entries(MOODS).map(([, m]) => h('optgroup', { label: m.label }, [...new Set(m.moves)].map((id) => h('option', { value: id }, MOVES[id].name)))));
$('movePick').addEventListener('change', () => {
  call('floor:move', { move: $('movePick').value || null });
  if (state.dance.leaderId === me) return; // saat memimpin, gerakannya bertahan sampai diganti
  // Gerakan pilihan berlaku 16 ketukan, lalu persona kembali mengikuti vibes.
  setTimeout(() => { $('movePick').value = ''; }, 600);
});

$('sayForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('sayInput').value.trim();
  if (!text) return;
  $('sayInput').value = '';
  send('floor:say', { text });
});

document.addEventListener('keydown', (e) => {
  if (!state || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input, select, textarea, dialog')) return;
  if (e.key.toLowerCase() === 't') tap();
  if (e.key.toLowerCase() === 'f') $(tv.on ? 'tvExit' : 'tv').click();
  const emote = emoteIds[Number(e.key) - 1];
  if (emote) call('floor:emote', { emote });
});

// ----- Dialog & tab --------------------------------------------------------------
$('openPeople').addEventListener('click', () => $('people').showModal());
$('autoplay').addEventListener('change', () => send('autoplay:set', { on: $('autoplay').checked }));
$('hostOnly').addEventListener('change', () => send('room:settings', { hostOnly: $('hostOnly').checked }));
$('locked').addEventListener('change', () => send('room:settings', { locked: $('locked').checked }));
$('lend').addEventListener('change', () => {
  if ($('lend').checked) sessionStorage.setItem(LEND_KEY, roomCode);
  else sessionStorage.removeItem(LEND_KEY);
  rememberRoom();
  syncLend();
});
$('editPersona').addEventListener('click', () => {
  $('people').close();
  roomEditor.set(profile.look);
  $('persona').showModal();
  drawPreview();
});
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('click', (e) => (e.target === dialog || e.target.closest('[data-close]')) && dialog.close());
}

let previewLook = '';
let previewSprite = null;
function drawPreview() {
  if (!$('persona').open) return;
  const key = JSON.stringify(profile.look);
  if (key !== previewLook) [previewLook, previewSprite] = [key, new Sprite(profile.look)];
  const ctx = $('personaPreview').getContext('2d');
  ctx.clearRect(0, 0, 60, 66);
  ctx.drawImage(previewSprite.frame('geser', Math.floor(performance.now() / 130)), 0, 0);
  setTimeout(drawPreview, 65);
}

const tabs = [['tabPick', 'panePick'], ['tabLyrics', 'paneLyrics'], ['tabChat', 'paneChat']];
function openTab(id) {
  for (const [tab, pane] of tabs) {
    const on = tab === id;
    $(tab).setAttribute('aria-selected', String(on));
    $(tab).tabIndex = on ? 0 : -1;
    $(pane).hidden = !on;
  }
  if (id === 'tabChat') $('chatDot').hidden = true;
  if (id === 'tabLyrics') lyrics.follow(true);
}
for (const [i, [tab]] of tabs.entries()) {
  $(tab).addEventListener('click', () => openTab(tab));
  $(tab).addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const [other] = tabs.at((i + (e.key === 'ArrowRight' ? 1 : -1)) % tabs.length);
    openTab(other);
    $(other).focus();
  });
}

// ----- Loket & suara ---------------------------------------------------------------
const picker = new Picker($('panePick'), spotify, {
  borrow: async (q, offset) => {
    const res = await socket.timeout(12_000).emitWithAck('catalog:search', { q, offset }).catch(() => ({ error: 'Server tidak menjawab. Cek koneksimu.' }));
    if (res.error) throw new Error(res.error);
    return res;
  },
  onAdd: async (song) => {
    const res = await send('queue:add', song);
    if (res.error) return;
    toast(res.started ? 'Lagumu langsung naik panggung!' : `Masuk antrean, giliran ke-${res.place}`);
  },
});
let wasConnected = spotify.connected;
spotify.addEventListener('status', () => {
  if (wasConnected !== spotify.connected) {
    wasConnected = spotify.connected;
    picker.render();
    syncLend();
    if (state) paintPeople();
  }
  paintAudio();
});

// Browser baru mengizinkan suara setelah ada interaksi.
for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, () => state && engine.unlock(), { capture: true });
addEventListener('popstate', () => location.reload());
// Tutup koneksi dengan rapi saat pindah halaman, supaya tidak tertinggal persona kembar.
addEventListener('pagehide', () => socket.disconnect());
addEventListener('pageshow', (e) => e.persisted && location.reload());

// ---------------------------------------------------------------------------
// Mulai
// ---------------------------------------------------------------------------
if (login.error) toast(login.error, 'error');
showLobby();
if (login.paste) {
  const address = h('input', { value: login.paste, readOnly: true, ariaLabel: 'Alamat untuk disalin' });
  document.querySelector('.booth-body[data-lobby]').replaceChildren(
    h('h1.booth-title', {}, 'Sip!'),
    h('p.booth-lead', {}, 'Spotify sudah menyetujui. Salin alamat ini, lalu tempel di tab Jam Malam tempat kamu memulai login.'),
    h('div.invite-link', {}, address, h('button.btn.btn-main', { type: 'button', onclick: async (e) => {
      const btn = e.currentTarget;
      await navigator.clipboard.writeText(login.paste).then(() => { btn.textContent = 'Tersalin!'; }, () => address.select());
    } }, 'Salin')));
} else if (login.handoff) {
  document.querySelector('.booth-body[data-lobby]').replaceChildren(
    h('h1.booth-title', {}, 'Sip!'),
    h('p.booth-lead', {}, 'Spotify sudah menyetujui. Lanjutkan di app Jam Malam, lalu tab ini boleh ditutup.'),
    h('a.btn.btn-main.btn-big', { href: login.handoff }, 'Buka app Jam Malam'));
  location.href = login.handoff;
} else if (roomCode && profile.name && sessionStorage.getItem(JOINED_KEY) === roomCode) {
  // Refresh atau baru kembali dari login Spotify: langsung masuk lagi.
  await connected();
  join(roomCode);
}
