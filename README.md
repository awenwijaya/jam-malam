![Jam Malam: dengar Spotify bareng di pasar malam pixel](docs/banner.png)

# Jam Malam

Dengar Spotify bareng di pasar malam pixel. Semua peserta bergiliran memilih lagu dari akun
Spotify-nya sendiri, dan persona mereka joget mengikuti tempo dan suasana lagunya.

Jalan di browser dan sebagai app Mac. Server Node.js kecil, tanpa database dan tanpa langkah build.

![Persona joget dengan suasana koplo, disko, galau, dan rock](docs/joget.gif)

[Coba sekarang](#coba-sekarang-tanpa-spotify) ·
[Menyalakan Spotify](#menyalakan-spotify) ·
[App Mac](#app-mac) ·
[Mengajak teman](#mengajak-teman) ·
[Tanya jawab](#tanya-jawab) ·
[Cara kerja](#cara-kerja)

## Isinya

- **Jam bareng.** Satu room untuk 12 orang, lagu berputar di detik yang sama di semua perangkat.
- **Kelihatan bunyi di mana.** Semua peserta melihat lagunya sedang berbunyi di perangkat siapa.
- **Giliran yang adil.** Yang memborong 10 lagu tidak menutup giliran orang lain.
- **Persona yang ikut vibes.** 8 suasana, dari galau sampai koplo, masing-masing dengan gerakan dan latarnya sendiri.
- **Enam lokasi joget.** Pasar malam, pantai, atap gedung, kemah di gunung, kelab malam, atau luar angkasa.
- **Joget kompak.** Satu orang memimpin, yang lain mengikuti gerakannya.
- **Karaoke.** Lirik terisi warna saat dinyanyikan, dan sampai 4 orang bisa memegang mic di panggung.
- **Mode TV.** Panggung dan lirik sepenuh layar, dengan kode QR supaya teman tinggal pindai.
- **Lanjut otomatis.** Antrean habis? Lagu yang mirip menyambung sendiri, dan kalian bisa mengarahkannya.
- **Rekap malam ini.** Lagu yang diputar, lagu paling rame, dan siapa DJ malam ini.
- **Teman tanpa Spotify tetap ikut.** Mereka memilih lagu lewat akun pembuat room.
- **Undang dari mana saja.** Link Wi-Fi, link internet sementara, atau link tetap yang alamatnya selalu sama.
- **Room tidak hilang.** Tutup app, buka lagi besok, lalu lanjutkan antreannya.

## Tampilan

| Room | Karaoke |
| --- | --- |
| ![Room dengan enam persona joget, antrean lagu, dan hasil pencarian](docs/room.png) | ![Dua orang bernyanyi di panggung dengan papan lirik di bawahnya](docs/karaoke.png) |
| **Lanjut otomatis** | **Bikin persona** |
| ![Suasana galau dengan hujan, dan lagu lanjutan yang sudah disiapkan](docs/lanjut.png) | ![Lobi tempat memilih rambut, baju, dan aksesori persona](docs/lobi.png) |
| **Mode TV** | **Rekap malam ini** |
| ![Panggung sepenuh layar dengan lirik besar dan kode QR](docs/tv.png) | ![Daftar lagu malam ini dan pemenang DJ malam ini](docs/rekap.png) |

Satu room, enam lokasi. Warna dan efeknya tetap mengikuti lagunya:

![Pasar malam, pantai, atap gedung, kemah di gunung, kelab malam, dan luar angkasa](docs/lokasi.png)

<details>
<summary>Di HP</summary>

<img src="docs/hp.png" width="320" alt="Room yang sama dibuka di layar HP">

</details>

Nama orang, judul lagu, sampul, dan lirik di gambar ini semuanya rekaan.

## Coba sekarang (tanpa Spotify)

Butuh Node.js 22.9 atau lebih baru.

```bash
git clone https://github.com/awenwijaya/jam-malam.git
cd jam-malam
npm install
npm start
```

Buka `http://127.0.0.1:4000`, buat room, lalu ambil lagu dari **kaset demo** (7 lagu chiptune
orisinal). Untuk mencoba beberapa orang sekaligus, buka link room di jendela lain.

## Menyalakan Spotify

1. Buka <https://developer.spotify.com/dashboard>, lalu **Create app**. Pemilik app harus punya Spotify Premium.
2. Isi **Redirect URI** dengan `http://127.0.0.1:4000/callback`. Centang **Web API** dan **Web Playback SDK**.
   `localhost` ditolak Spotify, jadi harus `127.0.0.1`.
3. Salin **Client ID** (bukan Client Secret, itu tidak dipakai):
   ```bash
   cp .env.example .env    # lalu isi SPOTIFY_CLIENT_ID
   ```
4. Di Dashboard, bagian **User Management**, tambahkan email Spotify setiap teman.
5. `npm start` lagi, masuk ke room, klik **Sambungkan Spotify**.

## App Mac

```bash
npm run mac            # hasilnya mac/build/Jam Malam.app, tinggal seret ke Applications
```

App Swift ini menyalakan servernya sendiri (jadi tidak perlu Terminal), punya menu dan pintasan, dan menampilkan
lagu yang diputar di menu bar. Musik tetap jalan saat jendelanya ditutup. Tampilannya memakai halaman web yang sama
lewat WebKit, karena Spotify tidak punya SDK pemutar native untuk Mac.

- Pintasan: `⌘P` jeda, `⌘→` lewati, `⌘K` karaoke, `⌘T` Mode TV, `⌘I` undang, `⌘L` gabung lewat link.
- Butuh macOS 14 dan Node.js. Tanpa Node.js, app tetap bisa dipakai untuk **Room > Gabung lewat Link**.
- Login Spotify dibuka di browser bawaan, lalu kembali ke app lewat `jammalam://callback`.
- Kalau server sudah menyala di port 4000 (`npm start`), app memakai yang itu.
- Ada perubahan kode atau `.env`? Jalankan `npm run mac` lagi, karena server ikut disalin ke dalam app.
- App belum ditandatangani Apple Developer ID. Di Mac lain, macOS akan memblokirnya sampai diizinkan di
  **System Settings > Privacy & Security**.

## Mengajak teman

Buka room dari komputer yang menjalankan Jam Malam (`http://127.0.0.1:4000` atau app Mac), lalu klik **Undang**.

| | Link Wi-Fi | Link internet | Link tetap |
| --- | --- | --- | --- |
| Bentuknya | `http://192.168.x.x:4000/r/KODE` | `https://kata-acak.trycloudflare.com/r/KODE` | `https://nama-mac.xxxx.ts.net/r/KODE` |
| Bisa dibuka dari | Wi-Fi yang sama | Mana saja | Mana saja |
| Alamatnya | Ikut jaringan | Baru setiap dinyalakan | Selalu sama |
| Yang dibutuhkan | Tidak ada | `cloudflared`, tanpa akun | Tailscale dan akunnya |
| Pilih lagu, joget, karaoke, chat | Ya, tanpa login | Ya, tanpa login | Ya, tanpa login |
| Login dan mendengar lewat Spotify sendiri | **Tidak bisa** | Bisa, butuh Premium | Bisa, butuh Premium |

Spotify hanya mengizinkan login dari alamat `https` atau `127.0.0.1`, jadi teman yang mau mendengar di
perangkatnya sendiri harus memakai link internet atau link tetap.

Di ruangan yang sama, cara tercepat adalah **Mode TV**: teman memindai kode QR di layar.

**Membuat link internet.** Klik **Buat link internet**, tunggu sampai alamatnya berubah, lalu **Salin**.
Butuh `cloudflared` (`brew install cloudflared`), tanpa akun.

- Link mati saat kamu mematikannya, menutup Jam Malam, atau komputermu tidur. App Mac mencegah Mac
  tidur sendiri selama link menyala, tapi menutup layar laptop tetap memutusnya.
- Alamatnya berganti setiap kali dinyalakan, jadi kirim link yang baru.
- Siapa pun yang punya link-nya bisa masuk. Lalu lintasnya lewat server Cloudflare.
- Jangan dinyalakan berulang-ulang. Cloudflare membatasi pembuatan link baru, dan penolakannya bisa
  berlangsung puluhan menit. Layanan gratis ini juga tanpa jaminan.

**Supaya teman bisa mendengar sendiri:**

1. Ia punya Spotify Premium, dan emailnya sudah kamu daftarkan di Dashboard Spotify (**User Management**).
2. Ia membuka link internet, lalu klik **Sambungkan Spotify** dan menyetujui izinnya.
3. Muncul halaman `http://127.0.0.1:4000/callback?...` yang gagal dimuat. Itu normal, karena alamat sementara
   tidak bisa didaftarkan sebagai Redirect URI. Salin alamat lengkapnya, lalu tempel di Jam Malam.

**Membuat link tetap.** Memakai [Tailscale Funnel](https://tailscale.com/docs/features/tailscale-funnel), tersedia di paket gratisnya.

1. Pasang Tailscale, login, lalu nyalakan.
2. Klik **Undang > Buat link tetap**. Pertama kali, Tailscale meminta persetujuanmu lewat halaman web.
   Alamat barunya bisa butuh sampai 10 menit sebelum terbuka dari luar.
3. Supaya teman bisa login Spotify langsung tanpa menyalin alamat, daftarkan alamat `https://.../callback` yang
   tampil di situ ke Dashboard Spotify, lalu centang **Sudah kudaftarkan**. Cukup sekali.

Sama seperti link internet, link ini hanya hidup selama Jam Malam menyala, dan siapa pun yang punya link-nya bisa masuk.
Alamatnya memuat nama komputermu di Tailscale dan tercatat di daftar sertifikat publik, jadi ganti dulu namanya kalau
terlalu pribadi.

**Punya domain sendiri?** Isi `PUBLIC_URL=https://alamat-kamu` di `.env` dan daftarkan `https://alamat-kamu/callback`
di Dashboard. Cocok untuk tunnel bernama atau hosting Node.js dengan WebSocket.

**Mengatur siapa yang masuk.** Host bisa **mengunci room** dan **mengeluarkan peserta** lewat daftar peserta.
Mengeluarkan orang sekaligus mengunci room, supaya ia tidak masuk lagi sebagai orang baru. Yang sudah pernah
masuk tetap bisa kembali.

## Tanya jawab

**Kenapa lagunya tidak terdengar di komputer teman?**
Suara tidak dikirim dari komputer host. Tiap orang memutar lagu yang sama dari akun Spotify-nya sendiri, dan
Jam Malam hanya menyamakan detiknya. Tanpa Premium yang tersambung, ia joget tanpa suara. Lihat baris
**Berbunyi di ...** di pemutar untuk tahu perangkat siapa yang bersuara.

**Kami di ruangan yang sama. Semua harus login?**
Tidak. Cukup satu perangkat yang memutar lewat speaker, yang lain memilih lagu dan joget dari perangkatnya.

**Akun Spotify gratis bisa ikut?**
Bisa memilih lagu, joget, dan karaoke, tapi tidak bisa mendengar. Karena tidak ada yang diputar dari akun
gratis, tidak ada iklan juga.

**Lanjut otomatisnya sama dengan algoritma Spotify?**
Tidak persis. API rekomendasinya ditutup untuk aplikasi baru, jadi kebanyakan lagunya datang dari pencarian
lagu mirip. Rinciannya ada di [Cara kerja](#cara-kerja).

**App-nya tertutup di tengah lagu. Antreannya hilang?**
Tidak. Buka lagi Jam Malam, lalu pilih room terakhirmu di halaman depan. Lagunya menunggu dalam keadaan jeda.

**Tidak mau repot dengan Spotify dulu?**
Putar **kaset demo**. Bunyinya dibuat di browser, jadi terdengar di semua perangkat tanpa akun.

## Batasan dari Spotify

| Batasan | Dampaknya |
| --- | --- |
| Tier Personal: pemilik + 5 pengguna terdaftar | Maksimal 6 orang login Spotify. Room menampung 12; sisanya memilih lagu lewat akun pembuat room, joget, dan chat. |
| Memutar lagu butuh Premium | Akun gratis atau tanpa akun tetap bisa memilih lagu dan joget, tapi tidak mendengar. |
| Isi playlist hanya terbuka untuk playlist buatan sendiri | Playlist orang lain dan editorial: cari lagunya lewat pencarian. |
| Data tempo, energi, dan genre ditutup | Vibes diukur sendiri, lihat di bawah. |

Kebijakan developer Spotify melarang pemakaian komersial SDK tanpa izin, siaran satu sumber ke banyak
pendengar, dan menyinkronkan rekaman dengan media visual. Di sini tiap orang memutar dari akunnya
sendiri, tapi persona yang joget sesuai tempo bisa dianggap menyentuh aturan terakhir. Pakailah untuk
lingkaran sendiri, dan tanyakan ke Spotify sebelum membukanya untuk umum. Hal yang sama berlaku untuk lirik:
teksnya milik pencipta lagu dan LRCLIB tidak memberi lisensi, jadi app publik perlu penyedia lirik berlisensi.

## Cara kerja

**Giliran.** Tiap lagu masuk ke sebuah putaran. Lagu kedua dari orang yang sama masuk putaran berikutnya,
jadi yang memborong 10 lagu tidak menutup giliran orang lain. Pemilih lagu dan host bisa langsung melewati
lagu; yang lain mengusulkan, dan lagu dilewati kalau lebih dari separuh setuju.

**Lanjut otomatis.** Kalau antrean habis, lagu berikutnya dipilih sendiri selagi lagu terakhir berputar.
Spotify menutup API rekomendasinya untuk aplikasi baru sejak November 2024, jadi algoritmanya tidak bisa
dipanggil langsung. Urutannya: (1) lagu yang sudah disiapkan Spotify di pemutar akun yang dipinjamkan,
kalau ada; (2) radio artis dari Deezer, dicocokkan ke katalog Spotify, satu lagu per artis; (3) lagu lain
dari artis yang sama. Yang sudah diputar tidak diulang, dan pilihan orang selalu didahulukan. Butuh satu
peserta yang meminjamkan akun Spotify-nya. Bisa dimatikan di bagian Antrean.

Arahnya bisa diatur bersama. **Perbanyak yang mirip** membuat lagu lanjutan condong ke lagu itu, dan **Jangan lagi** pada
lagu lanjutan menyingkirkan lagu itu beserta artisnya, kecuali ada yang memilih sendiri lagu dari artis itu.

**Lokasi.** Menu **Lokasi** di pojok panggung berlaku untuk satu room. Lokasi hanya mengganti pemandangannya, sedangkan
langit, lantai, dan efek tetap dari vibes lagu. Kalau pemutaran diatur host, hanya host yang bisa memindahkan.

**Joget kompak.** Klik **Pimpin joget**, dan persona semua orang mengikuti gerakan yang kamu pilih sampai kamu berhenti.

**Mode TV.** Tombol **Mode TV** atau `F` untuk masuk, `Esc` untuk keluar. Layar dijaga supaya tidak mati selama mode ini.

**Rekap.** Lagu dihitung kalau berputar minimal 30 detik atau separuh durasinya. DJ malam ini adalah yang lagunya paling
banyak dapat emote dari orang lain; emote untuk lagu sendiri tidak dihitung.

**Titip cari.** Peserta yang belum login (atau akunnya belum didaftarkan) mencari lewat akun pembuat room.
Permintaannya diteruskan ke browser pembuat room, yang mencari lalu mengirim balik hasilnya. Hanya
pencarian yang diteruskan, bukan playlist atau lagu yang disukai. Bisa dimatikan di daftar peserta, dan
peserta lain yang tersambung bisa ikut meminjamkan akunnya. Browser peminjam harus tetap terbuka.

**Sinkronisasi.** Server memegang jam lagu. Tiap browser mengukur selisih jamnya dengan server, memutar
dari akunnya sendiri, lalu mengoreksi diri kalau meleset lebih dari 0,7 detik.

**Berbunyi di mana.** Tiap browser melaporkan apakah ia benar-benar bersuara: sudah tersambung, tidak dibisukan,
volumenya di atas nol, dan izin suara browser sudah diberikan. Server meneruskannya ke semua peserta bersama jenis
perangkatnya, lalu tampil di pemutar, papan nama persona, dan daftar peserta.

**Vibes.** Server mencari judul + artis di katalog iTunes (cadangannya Deezer) untuk genre dan cuplikan
30 detik. Browser salah satu peserta mengukur tempo dan kekuatan hentakan dari cuplikan itu
(`public/js/beat.js`), lalu hasilnya dipetakan ke 8 suasana: santai, galau, pop, jedag-jedug, rock, hip-hop,
disko, koplo. Audio Spotify sendiri tidak pernah dianalisis.

Kalau tebakannya meleset, ganti lewat menu **Vibes** atau klik **Ketuk tempo** mengikuti lagunya (tombol `T`).
Ketukan itu juga menyamakan hentakan, karena cuplikan hanya memberi tahu tempo, bukan letak ketukan pertamanya.
Tombol `1` sampai `6` mengirim emote.

**Lirik.** Spotify tidak membuka lirik lewat API, jadi server mencarinya di [LRCLIB](https://lrclib.net), katalog
terbuka kiriman komunitas. Penanda waktunya hanya dipakai kalau durasi versinya cocok (selisih maksimal 3 detik);
kalau tidak, yang tampil teksnya saja di tab **Lirik**. Lirik disimpan sementara di memori, tidak ke disk.

**Karaoke.** Tombol **Karaoke** di pemutar berlaku untuk satu room: papan lirik membesar, kata terisi warna saat
dinyanyikan, dan ada hitungan 3-2-1 setelah jeda. Pemilih lagu otomatis memegang mic; peserta lain bisa **Ambil mic**
(maksimal 4) dan personanya ikut naik panggung. Kalau LRCLIB punya waktu per kata, sapuannya mengikuti itu;
kalau tidak, waktunya dibagi rata menurut panjang kata. **Lambatkan/Percepat** menggeser lirik untuk semua orang.

Vokal asli tidak bisa dihilangkan karena audio Spotify terkunci. Sebagai gantinya, **Cari versi karaoke** mencari
rekaman karaoke lagu itu di Spotify dan tetap memakai lirik lagu aslinya. Suara mikrofon tidak dikirim lewat app ini.

**Privasi.** Login memakai PKCE. Token Spotify hanya disimpan di browser masing-masing dan tidak pernah
dikirim ke server ini. Yang keluar ke iTunes, Deezer, dan LRCLIB hanya judul, nama artis, dan
durasi lagu, dari server. Peserta lain melihat nama panggilan, persona, dan jenis perangkatmu
(misalnya "iPhone" atau "Chrome di Mac"), bukan nama perangkatnya.

**Simpanan.** Room yang sudah pernah memutar lagu disimpan di komputer yang menjalankan server, dalam satu berkas JSON:
antrean, riwayat lagu, pengaturan, serta nama dan persona peserta. Token Spotify tidak ikut. Room dihapus 3 hari
setelah kosong; room yang belum pernah memutar lagu dihapus setelah 10 menit. Letaknya di
`~/Library/Application Support/Jam Malam` (macOS), `%APPDATA%\Jam Malam` (Windows), atau `~/.local/share/jam-malam`
(Linux), dan bisa dipindah dengan `DATA_DIR`.

## Struktur

```
server.js               Express + Socket.IO: room, izin, timer lagu, vibes
src/room.js             Logika room murni: giliran, suara, posisi lagu
src/vibe.js             Pencarian genre & cuplikan, pencocokan lagu
src/lyrics.js           Pencarian lirik dan pembaca format LRC
src/tunnel.js           Link internet: sementara (cloudflared) dan tetap (Tailscale)
src/store.js            Menyimpan room ke berkas
src/autoplay.js         Memilih lagu lanjutan saat antrean habis
src/song.js             Validasi data lagu dari klien
public/js/main.js       Perekat antarmuka
public/js/engine.js     Penyelaras suara dengan jam room
public/js/spotify.js    Login, katalog, dan pemutar Spotify
public/js/mac.js        Jembatan ke app Mac
public/js/lyrics.js     Papan karaoke dan tab Lirik
public/js/stage.js      Panggung: langit, lantai, efek per suasana
public/js/venues.js     Pemandangan tiap lokasi joget
public/js/tv.js         Mode TV dan kode QR
public/js/recap.js      Rekap malam ini
public/js/dancer.js     Penggambar persona per piksel
public/js/moves.js      Koreografi (pose kunci tiap gerakan)
public/js/chiptune.js   Synth & partitur kaset demo
public/js/shared/       Dipakai server dan browser: persona, suasana, lokasi, kaset demo, jenis perangkat, kode QR
mac/                    App Mac: Swift, ikon, dan build.sh
docs/                   Gambar untuk README ini
```

Menambah gerakan: tulis pose kuncinya di `moves.js`, lalu daftarkan di `shared/moods.js`.
Menambah lokasi: gambar pemandangannya di `venues.js`, lalu beri nama di `shared/venues.js`.

Tes: `npm test`. Tesnya tidak memakai akun Spotify sungguhan, jadi login dan pemutaran perlu dicoba sendiri.
