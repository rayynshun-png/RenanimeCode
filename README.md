# renanime

Situs streaming anime (Node + Express). Data dari scraper animelovers (`scrape/scrape-animelovers.js`).

## Jalankan
```bash
npm install
npm start
```
Buka `http://localhost:3000`.

## Struktur
- `server.js` — API (`/api/home`, `/api/list`, `/api/detail`, `/api/genres`, `/api/image`, `/api/video`, `/api/kind`, `/api/raw`) + static frontend
- `scrape/scrape-animelovers.js` — client API (handshake terenkripsi); coba langsung dulu, bila 403/429 ulang lewat proxy
- `scrape/net.js` — rotasi proxy dari `proxies.txt` atau env `PROXY_LIST` (`host:port:user:pass`)
- `public/` — frontend (hash routing: `#/`, `#/anime/<slug>`, `#/watch/<slug>/<eps>`, `#/list/<jenis>/<nilai>/<hal>`, `#/search/<kata>/<hal>`)

## Catatan
- Nama field respons API dicoba beberapa kandidat (`judul`/`title`, `poster`/`cover`, dst). Bila ada yang kosong, lihat bentuk aslinya di `/api/raw?p=/series/trending`, lalu sesuaikan `normSeries` / `normEpisode` di `server.js`.
- Player: server mengecek jenis sumber (`/api/kind`). Video (mp4/webm) dan HLS (m3u8) diputar sebagai `<video>` lewat proxy `/api/video` (Range/seek jalan, Referer diatur server, playlist HLS ditulis ulang). Hanya halaman embed yang jadi `<iframe>`, dan itu juga fallback bila video gagal. Pemutar memakai kontrol kustom (bukan kontrol bawaan browser): seek bar dengan buffer, volume, kecepatan, kualitas (level HLS atau pilihan resolusi dari daftar stream), server, PiP, layar penuh, ketuk dua kali kiri/kanan untuk mundur/maju 10 detik, dan posisi tonton disimpan otomatis. Pintasan: spasi/K putar-jeda, ←/→ ±5 detik, J/L ±10 detik, ↑/↓ volume, M bisu, F layar penuh, N/P episode berikutnya/sebelumnya. Tidak ada autonext.
- Spotlight beranda diambil dari daftar *trending* (anime populer). Header & ikon cari tetap di atas (fixed); pintasan `/` membuka pencarian.
- `proxies.txt` berisi kredensial, sudah ada di `.gitignore`.

## Navigasi & koleksi
- Navigasi bawah memakai dock *liquid glass* (refraksi lewat filter SVG `feDisplacementMap` di Chromium; browser lain memakai blur biasa). Indikator bisa digeser dengan jari/mouse. Tab: Beranda, Ongoing, Movie, Favorit, Riwayat. Dock disembunyikan di halaman nonton.
- Riwayat (`#/riwayat`) dan favorit (`#/favorit`) disimpan di `localStorage` (`rena_hist`, `rena_fav`) di browser masing-masing; riwayat menampilkan progres tonton.


## Pembaruan katalog dan streaming
- NanimeID digabungkan ke beranda (trending, ongoing, rekomendasi) dan hasil pencarian, bukan hanya jadwal.
- Movie IDLIX tampil sebagai bagian Movie di beranda; tidak menambah item navbar.
- Halaman detail Movie mengambil manifest HLS dan memutarnya memakai pemutar bawaan.
- Tidak ada fitur download video; pemutaran dilakukan langsung melalui streaming.

## Komik
- Empat sumber digabung di `scrape/komik.js`: Kiryuu (`kiryuu.js`), Komiku (`komiku.js`), Shinigami (`shinigami.js`, lewat API `api.shngm.io`), Voratoon (`voratoon.js`). Hasil diselang-seling antar sumber dan judul kembar dibuang. Satu sumber gagal tidak menggagalkan yang lain (batas 16 dtk, sumber yang baru gagal dilewati 45 dtk). Pilih sumber aktif lewat env `KOMIK_SOURCES="kiryuu,komiku,shinigami,voratoon"`.
- Slug komik berawalan sumber: `kiryuu~solo-leveling`. Domain lewat env: `KIRYUU_BASE`, `KOMIKU_BASE`, `SHINIGAMI_BASE`/`SHINIGAMI_API`, `VORATOON_BASE` (domain Voratoon belum terverifikasi, ganti bila beda).
- API: `/api/komik/list` (`type`, `page`, `q`), `/api/komik/detail?slug=`, `/api/komik/chapter?slug=<chapter>&manga=<slug-komik>`, `/api/komik/status` (cek tiap sumber: jumlah item atau error), `/api/komik/raw?p=<sumber>:<slug|path>` (debug, mis. `voratoon:/` atau `shinigami:/manga/list`).
- Tampil: beranda (rail "Komik terbaru", 30 judul) dan **tab Movie** (grid "Komik" di bawah daftar movie). "Lihat semua" membuka `#/list/komik/<tipe>/<hal>` dengan tab Movie menyala. Detail `#/kdetail/<slug>` dan pembaca `#/baca/<slug>/<chapter>` juga di bawah tab Movie. Bagian komik muncul sendiri belakangan bila sumber belum bisa diakses.
- Pembaca: scroll vertikal ala webtoon, pilih chapter, posisi baca tersimpan, pintasan N/P. Gambar lewat `/api/image` dengan Referer sesuai sumber.
- Favorit/riwayat komik di `localStorage` (`rena_kfav`, `rena_khist`, `rena_kpos`).
- Proyek sudah ESM penuh (`"type": "module"`); satu-satunya `require` adalah `createRequire` untuk `cloudflare.cjs` opsional.

## Label kartu & sumber komik
- Label di kiri atas kartu: Anime, Donghua, Movie (anime movie), Film (IDLIX), Drama, Manhwa, Manga (dari field `format` sumber komik). Diatur lewat field `label` di `server.js` (`labelFor`, `asLabel`); kartu memakai `s.label`.
- Komik hanya memakai Kiryuu (tanpa tulisan nama sumber di UI) dan tampil langsung di beranda.

## Ikon & PWA
- `public/favicon.svg`, `public/favicon.ico`, `public/icons/` (16/32/48, apple-touch 180, 192, 512, maskable 512) dan `public/manifest.webmanifest`. Semua sudah ditautkan di `<head>` `index.html`, jadi ikon tampil di tab browser, bookmark, dan saat "Tambah ke layar utama".
- Ganti desain ikon: edit `public/icons/icon.svg` (dan `icon-maskable.svg`), lalu render ulang PNG-nya.

## Tokusatsu (Kamen Rider, Super Sentai, Ultraman, dst)
- Film IDLIX dengan cover error atau gagal diputar langsung dihapus di sisi klien (`rena_bad` di localStorage, tanpa menunggu loading). Tokusatsu tanpa link streaming atau cover error disaring di server (`keepPlayableToku`, `keepGoodCovers`); episode tanpa stream disembunyikan.
- Cover tokusatsu diambil dari hasil pencarian situs (`searchPoster`), bukan katalog.
- Tokusatsu hanya Movie & Special (bagian situs bernama movie/film/special, `tokuSections`). Episode satu spesial digabung jadi satu kartu (`groupToku`). Kartu bergaya "Movie & Special": poster, tombol Watch, judul, tag, views (`tcard` di app.js).
- Sumber: tokusatsuindo.com (`scrape/tokusatsu.js`, parser katalog diadaptasi dari `scrape.mjs`). Ganti domain/bagian bawaan lewat env `TOKU_BASE` dan `TOKU_SECTION` (default `kamen-rider-2`).
- Semua bagian (Kamen Rider, Ultraman, Super Sentai, dst) digabung jadi satu daftar "Tokusatsu", selang-seling; tambahan bagian lewat env `TOKU_SECTIONS` (pisah koma). Tampil di beranda (baris "Tokusatsu", ~4 halaman per bagian), halaman `#/list/toku/<bagian>/<hal>` (chip bagian diambil otomatis dari menu situs), dan ikut hasil pencarian. Detail & nonton memakai halaman anime yang sudah ada (`#/anime/toku-<slug>`, `#/watch/...`), jadi favorit, riwayat, dan pemutar ikut bekerja. Sumber `<iframe>` diputar sebagai embed; URL mp4/m3u8 diputar lewat pemutar bawaan.
- API: `/api/list?kind=toku&value=<bagian>&page=`, `/api/toku/sections`, `/api/detail?slug=toku-<slug>`, `/api/toku/raw?p=<bagian|url>` (debug: hasil parse + potongan HTML).
- Jaringan: langsung dulu, lalu proxy (`proxies.txt`), lalu bypass Cloudflare opsional bila ada `scrape/cloudflare.cjs` (ekspor `bypassCloudflare(url, { forceFresh })` -> `{ userAgent, cookieString }`, sama seperti di `scrape.mjs`).
- Catatan: parser halaman detail/episode/stream bersifat umum (tautan episode, iframe, embed base64 di `<option>`). Bila episode atau stream kosong, buka `/api/toku/raw?p=<slug-halaman>` dan sesuaikan `detail()` / `extractStreams()` di `scrape/tokusatsu.js`.
- Streaming tokusatsu: server membuka halaman embed tiap episode dan mencari URL m3u8/mp4 langsung (termasuk JS ber-packer dan iframe bersarang), lalu memutarnya di pemutar bawaan lewat `/api/video` (Referer diatur server). Embed asli tetap ada sebagai server cadangan (iframe). Bila situs/host video memblokir IP server, isi `proxies.txt` (lihat `proxies.txt.example`): halaman, gambar, dan video otomatis dicoba langsung dulu, lalu lewat proxy.

## Pembaruan tampilan
- Chip bagian Tokusatsu (Kamen Rider, Super Sentai, Ultraman, dst) dan label per-franchise di kartu dihapus; semua kartu berlabel "Tokusatsu".
- Beranda: spotlight & "Sedang tren" (populer) di paling atas, lalu baris "terbaru" (Ongoing, Tokusatsu, Donghua, Drama China, Movie). Baris Rekomendasi, Karakter Populer, dan Komik dihapus dari beranda.
- UI detail anime & beranda meniru gaya aplikasi: halaman detail (`.dv`), daftar tren (`trendList`/`lcard`), kartu rail berlatar.
- Beranda: Top 10 populer (bernomor), baris Anime Movie (Your Name, Tenki no Ko, dst via `MOVIE_SEEDS` di server.js), Movie & Special memakai kartu biasa. Detail anime: layout sendiri (hero banner, poster kecil, tab Episode/Ringkasan, petak nomor episode).

## Stiker

Semua ada di Public Chat: ketuk tombol stiker di samping kolom ketik, cari pack (sticker.ly), buka isinya, **Tambah** ke Stikerku atau ketuk stiker untuk langsung mengirim. Ikon unduh di header pack mengunduh ZIP. Jalankan `npm install` setelah update (axios, jszip; sharp opsional).

`sharp` opsional: di Termux/Android tidak tersedia, dan server tetap jalan (ZIP berisi file WebP asli dari sticker.ly tanpa diubah ke 512x512).


## Login Google
- Chat publik dan komentar (termasuk like/balas) hanya untuk akun yang masuk dengan Google. Tamu tetap bisa menonton dan membaca. Tidak ada layar login saat pertama buka web; login muncul hanya saat dibutuhkan atau lewat halaman profil.
- Setup: buat OAuth Client ID (jenis *Web application*) di Google Cloud Console → APIs & Services → Credentials. Tambahkan `http://localhost:3000` (dan domain produksimu) ke *Authorized JavaScript origins*. Lalu jalankan server dengan `GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com npm start`, atau taruh ID itu di file `google-client-id.txt`. Tanpa ID, tombol login Google tidak tersedia.
- Server memverifikasi ID token Google (`aud`, `iss`, `exp`, email terverifikasi), lalu memberi token sesi acak yang disimpan (hash-nya) di `data/store.json`. Email tidak disimpan.

## Admin panel
- Buka `#/admin` (atau tombol Admin di halaman profil). Hanya akun Google yang emailnya terdaftar sebagai admin: isi `admin-emails.txt` (satu email per baris) atau env `ADMIN_EMAILS="a@gmail.com,b@gmail.com"`. Setelah mengisi, restart server lalu **keluar dan masuk lagi** dengan Google agar status admin terpasang.
- Isi panel: total pengguna (akun Google, profil tamu, aktif 7 hari), aktivitas (komentar, chat, chapter dibaca, favorit, total XP), katalog terindeks per kategori (anime, donghua, anime movie, komik, movie/film, tokusatsu) dan pengaturan XP/level pengguna (tambah/kurangi XP, set level, reset bonus).
- Angka katalog dihitung dari judul unik yang pernah lewat di API situs (beranda, daftar, jadwal, komik), jadi naik seiring situs dipakai; bukan total isi sumber scraper.

## Profil, pengaturan, badge, dan efek level
- Halaman profil (`#/profil`, publik `#/user/<id>`) bergaya baru: foto + lencana kamera, nama + `#ID`, pil level, statistik (exp, komentar, bulan, favorit), tab Semua / Komentar / Riwayat. Header dan dock disembunyikan di halaman ini (`body.is-prof`). Tombol **Setting** membuka `#/setting`.
- Pengaturan (`#/setting`): bahasa (Indonesia, English, 日本語; disimpan di `rena_lang`), pilihan efek profil, akun. Teks UI baru ada di `public/fx.js` (objek `D`); tambah bahasa/teks di sana. Teks lama di bagian lain situs belum diterjemahkan.
- **Verified & Owner**: dari Panel Admin, ketuk pengguna lalu pakai tombol "Centang verified" / "Owner". Owner = badge emas + akses admin penuh (`user.owner`, `user.admin`). Email di `ADMIN_EMAILS` adalah owner utama dan tidak bisa dicabut. Badge tampil di komentar, chat, peringkat, kartu & halaman profil. API: `POST /api/admin/role` `{uid, target, role: "verified"|"owner", value}`.
- **Efek level** (animasi CSS murni, `public/fx.js` + akhir `style.css`): Lv 1 Dasar, Lv 5 Sakura (kelopak jatuh), Lv 12 Petir (cincin listrik + kilat), Lv 25 Kitsune (sembilan ekor + api roh), Lv 40 Celestial (cincin pelangi + bintang mengorbit). Di komentar/chat/peringkat tampil sebagai cincin avatar. Pemain bisa memilih efek yang sudah terbuka di Setting (`POST /api/profile` field `fx`, -1 = otomatis); owner bisa memakai semua efek.

## Border avatar Jepang & alat owner
- **Border avatar** tampil di SEMUA avatar (chat, komentar, peringkat, kartu & halaman profil): Sakura (Lv 5), Torii (8), Raijin (12), Oni (18), Kitsune (25, telinga + ekor rubah), Tsuki (32), Celestial (40). Dipilih di `#/setting` (Otomatis = tertinggi yang terbuka). API: `POST /api/profile` field `bd` (-1 otomatis, 0 tanpa, 1-7). Owner bisa memakai semua. Seni border ada di `public/fx.js` (`ART`) dan akhir `style.css` (`.avb`).
- **Alat owner** (Panel Admin, ketuk pengguna): centang verified, jadikan/cabut owner, reset XP, reset level, blokir/buka blokir (dengan alasan). Blokir = langsung keluar dari semua sesi, tidak bisa login/komentar/chat, hilang dari peringkat. Owner tidak bisa diblokir (cabut owner dulu). API: `/api/admin/role`, `/api/admin/ban`, `/api/admin/xp` (mode `resetxp`, `resetlevel`).
- Level diturunkan dari XP, jadi reset XP dan reset level hasilnya sama: Lv. 1 dan 0 XP.

## Wall of Fame & daftar blokir
- Beranda menampilkan top 5 peringkat (podium 3 besar + peringkat 4-5) di bawah pratinjau chat; tombol "Papan peringkat lengkap" membuka `#/ranking` (layar penuh). Dibuat di `fillLdb()`. Peringkat memakai total XP (belum ada tab harian/mingguan/bulanan).
- Panel Admin punya bagian "Pengguna diblokir" (nama, alasan, tanggal) dengan tombol Buka blokir. `POST /api/admin/users` menerima `banned: true` untuk memfilter.

## PiuPiu (provider tambahan)
- Klien API anonim di `scrape/piupiu.js` (home, search, suggest, details, season, genres, genre, list, jadwal, actor, status, stream, leaderboard, events/info, dst). Endpoint yang butuh akun PiuPiu berupa stub dan melempar `NOT_LIVE`. Base URL bisa diganti lewat env `PIUPIU_BASE`.
- Digabung ke beranda (Ongoing & Rekomendasi), pencarian, dan jadwal. Slug berawalan `piupiu-<id>`; detail & nonton memakai halaman anime yang sudah ada.
- Detail mengambil semua season (maks 8) lalu stream tiap episode lewat `/stream/play` (server x kualitas, ditampilkan sebagai "Stream n (reso)"). Film tanpa season dipakai `movieSource` sebagai satu episode.
- API debug/proxy: `/api/provider/piupiu/<op>` dengan op: home, search, suggest, detail, season, genres, genre, list, jadwal, status, stream, actor, leaderboard, events, info, packages, flash.

## Database otomatis, backup & informasi (lonceng)
- DB (`data/store.json`) dibuat otomatis saat server pertama jalan. Backup otomatis ke `data/backups/` tiap 6 jam bila ada perubahan (simpan 14 terakhir; ubah lewat env `DB_BACKUP_KEEP`). Server juga menyimpan DB saat dimatikan (SIGINT/SIGTERM).
- Panel admin (`#/admin`, bagian **Database**): ukuran & jumlah data, tombol **Unduh DB sekarang (.json)**, daftar backup yang bisa diunduh satu per satu, dan **Pulihkan dari file** (khusus owner; backup `prerestore` dibuat dulu sebelum ditimpa).
- Lonceng di header (kiri tombol profil) menampilkan informasi dengan titik merah jumlah yang belum dibaca (status baca di `localStorage` `rena_notice_seen`, cek ulang tiap 2 menit). Admin menambah/menyematkan/menghapus informasi di bagian **Informasi (lonceng)** pada panel admin; jenis: Info, Update, Maintenance, Promo. Link `https://` di isi otomatis bisa diklik.
- API: `GET /api/notices` (publik), `POST /api/admin/notice` (`act`: list/create/pin/delete), `POST /api/admin/db/info`, `/api/admin/db/download` (opsional `name` backup), `/api/admin/db/restore`.
- Catatan hosting: bila hosting punya disk sementara (mis. redeploy menghapus folder), pasang `data/` di volume permanen atau rutin unduh DB dari panel admin.

## Afinitas (sistem ACC, tanpa poin)
- Kedekatan antar teman (`#/teman` lalu `#/dm/<id>`). 8 jenjang: Kenalan, Akrab, Dekat, Sahabat, Sahabat Sejati, Belahan Jiwa, Tak Terpisahkan, Legenda (daftar `AF` di `server.js`).
- **Tidak ada poin, streak, atau hadiah koin.** Jenjang naik langsung: salah satu teman mengajak naik ke jenjang yang lebih tinggi (ketuk **Ajak** di sheet Afinitas), lalu lawan harus **ACC**. Ajakan bisa dibatalkan pengaju atau ditolak lawan. Hanya satu ajakan jenjang yang menunggu pada satu waktu.
- Data lama (berbasis poin) otomatis dimigrasi ke jenjang setara saat pertama dibaca, jadi tidak ada yang turun level.
- Hubungan (Sahabat, Kekasih, Saudara, Partner Nonton) bisa diajukan mulai Lv.3 dan harus di-ACC lawan; Kekasih hanya satu per akun. Menghapus teman mereset afinitas (tombol **Hapus teman** ada di sheet Afinitas).
- API lewat `/api/social/<act>`: `afinity`, `aflv` (`lv`), `aflyes`, `aflno`, `rel`, `relyes`, `relno`, `relend`. Data di `db.afin` (`{ lv, rel, pending, up }`).

## Pesan ala Instagram & Story teks
- `#/teman` = kotak masuk: baris story di atas, lalu percakapan terbaru (pratinjau pesan, waktu, titik belum dibaca). Titik merah di tombol "Pesan antar teman" muncul bila ada permintaan teman atau pesan belum dibaca.
- `#/dm/<id>` = obrolan: gelembung berkelompok (gradasi ungu untuk pesan sendiri), avatar lawan, pemisah waktu, status Terkirim/Dilihat, kolom pesan berbentuk pil. Chip hati di header membuka sheet Afinitas.
- **Story teks**: ketuk "Ceritamu" untuk membuat (maks 220 karakter, 8 warna latar, maks 10 story aktif, hilang setelah 24 jam). Terlihat oleh pembuat dan temannya. Pembaca layar penuh: ketuk kanan/kiri, tahan untuk jeda, pembuat bisa melihat jumlah & daftar penonton dan menghapus story.
- API: `stories`, `storyadd` (`text`, `bg`), `storydel` (`id`), `storyview` (`id`). Data di `db.stories`, status baca DM di `db.dmseen`.

## Kurva level
- XP minimum untuk level L: `80*(L-1) + floor((L-1)^2/2)`. Contoh: Lv 5 = 328 XP, Lv 40 = 3.880, Lv 100 = 12.820, Lv 500 = 164.420 (sebelumnya sekitar 3 juta, dan makin besar di level tinggi). Level tertinggi yang bisa diatur admin: 1000.

## Username & nama pengguna
- Edit profil punya dua kolom: **Nama pengguna** (nama tampilan, 2-24 karakter) dan **Username** (`@handle`, 3-20 karakter: huruf kecil, angka, titik, garis bawah; tidak boleh diawali/diakhiri titik). Username unik, tidak boleh dipakai orang lain, dan beberapa kata dicadangkan (`admin`, `owner`, dst; `RESERVED_HANDLES` di `server.js`). Username dipakai teman untuk menambahkanmu, dan tampil di profil.
- API: `POST /api/profile` menerima field `handle` (opsional; bila kosong atau sama, username lama dipertahankan).

## Kitsune baru & Border Event Natal
- **Kitsune** (rank Lv 25 dan premium 9-12) digambar ulang agar mirip rubah asli: telinga runcing berujung gelap dengan bagian dalam krem, ekor tebal berbulu berujung putih (rank: 3 ekor, premium: 9 ekor mengipas), topeng Inari putih bergaris merah, dan api rubah (hitodama) yang melayang. Ekor di efek level 25 ikut memakai bentuk berbulu. Seni ada di `public/fx.js` (`ktails`, `kear`, `kmask`, `hflame`), gaya di akhir `style.css`.
- **Event Natal** (border 16 *Natal Santa* dan 17 *Natal Rusa*): gratis diklaim di Toko Border selama event (1 Desember - 7 Januari WIB; atur di `EVENTS` pada `server.js`), tetap jadi milik pemain setelah event berakhir. Santa: topi Santa bergoyang, lampu natal berkelip, holly, salju. Rusa: tanduk rusa berhias, kristal salju berputar, salju. Tambah event baru dengan menambah entri `EVENTS` dan item `PREMIUM` berfield `event`.
