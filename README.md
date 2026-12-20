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
- Sumber: Komikcast (`scrape/komikcast.js`) dan Voratoon (`scrape/voratoon.js`). API: `/api/komik/list` (`src`, `page`, `q`), `/api/komik/detail`, `/api/komik/chapter`, `/api/komik/raw` (debug bentuk asli API Komikcast, mis. `?sort=latest&limit=1`).
- Halaman: `#/komik` (terbaru + cari), `#/kdetail/<src>/<slug>`, `#/baca/<src>/<slug>/<chapter>`. Komik diakses dari beranda (bagian Komik), tanpa tab navbar sendiri.
- Pembaca: scroll vertikal ala webtoon (bar atas/bawah sembunyi saat scroll turun, ketuk untuk tampil), bisa ganti ke mode halaman (ketuk kiri/kanan, ←/→), pilih chapter, tombol chapter berikutnya di akhir, posisi baca tersimpan. Pintasan N/P chapter berikutnya/sebelumnya.
- Gambar komik lewat `/api/image` dengan Referer sumber agar lolos hotlink.
- Favorit/riwayat komik di `localStorage` (`rena_kfav`, `rena_khist`, `rena_kpos`), tampil di halaman Favorit & Riwayat.
- Catatan: Komikcast tidak mengirim field cover di skrip asli; modul mencoba beberapa nama field (`cover`, `coverImage`, `image`, dst). Bila poster kosong, cek `/api/komik/raw?sort=latest&limit=1` lalu sesuaikan `coverOf` di `scrape/komikcast.js`. Voratoon tidak punya endpoint cari, jadi pencarian menyaring 5 halaman update terbaru.

## Label kartu & sumber komik
- Label di kiri atas kartu: Anime, Donghua, Movie (anime movie), Film (IDLIX), Drama, Manhwa, Manga (dari field `format` sumber komik). Diatur lewat field `label` di `server.js` (`labelFor`, `asLabel`); kartu memakai `s.label`.
- Komik sementara hanya memakai Voratoon (tanpa tulisan nama sumber di UI) dan tampil langsung di beranda. Komikcast tetap ada di kode (`src=komikcast`) bila ingin diaktifkan lagi lewat `kSrcPref` di `public/app.js`.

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
