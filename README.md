# Pemandu Maraton Stranger Things

API Stranger Things (season dan episode) dengan versioning `/v1` dan `/v2`, keamanan API key + JWT, GraphQL, dan jadwal maraton yang menyisipkan jeda salat pada episode yang berbenturan dengan waktu salat di Palu (WITA).

Proyek Final Project Kelompok 3, mata kuliah Rekayasa API (F09252013).

## Prasyarat

- Node.js 20.6 atau lebih baru (cek dengan `node -v`), karena `.env` dibaca lewat opsi `--env-file`.
- Git.

## Instalasi

1. Clone repository dan masuk ke foldernya:

   ```bash
   git clone https://github.com/zdamnda-blip/TUBES-2-API-KELOMPOK-3-.git
   cd TUBES-2-API-KELOMPOK-3-
   ```

2. Pasang dependensi (hanya `graphql`):

   ```bash
   npm install
   ```

3. Buat file `.env` dari contoh, lalu isi nilainya. Nilai `API_KEY` harus sama untuk seluruh anggota kelompok (dibagikan lewat chat, bukan GitHub):

   ```bash
   cp .env.example .env
   ```

   Isi `.env`:

   ```
   API_KEY=isi-api-key-kelompok
   TOKEN_SECRET=isi-teks-acak-yang-panjang
   ```

   File `.env` tidak ikut GitHub (sudah ada di `.gitignore`).

4. Buat akun demo. File `data/users.json` berisi hash password sehingga tidak ikut GitHub dan harus dibuat sendiri:

   ```bash
   node buat-user.js admin_himpunan rahasia123 admin
   node buat-user.js mahasiswa_untad rahasia123 penonton
   ```

   `admin` boleh POST, PUT, DELETE. `penonton` hanya boleh GET.

## Menjalankan

```bash
npm start          # menjalankan server di http://localhost:3000
npm run client     # menjalankan client console (terminal lain)
```

## Client console

Setelah login, client menanyakan versi API yang dipakai (1 atau 2, Enter untuk 2). Versi bisa diganti kapan saja lewat menu "Ganti versi API".

| Fitur | v1 | v2 |
|-------|----|----|
| Lihat season, episode, statistik, grafik | Ya, bentuk lama | Ya |
| Tambah, ubah, hapus season dan episode | Ditolak di client (v1 hanya baca) | Ya, khusus admin |
| Jadwal maraton | Tidak tersedia | Ya |

Pada v1, setiap response disertai peringatan tanggal v1 dimatikan (dari header `Sunset`).

## Versi API

| Versi | Keterangan |
|-------|------------|
| `/v2` | Versi aktif. Pada season, `tahunRilis` dan `tanggalRilis` digabung menjadi `rilis: { tahun, tanggal }`. |
| `/v1` | Deprecated, hanya GET, bentuk lama (`tahunRilis`, `tanggalRilis`). Response memuat header `Sunset` (30 Juni 2027). Method lain dijawab 405. Login, GraphQL, dan jadwal maraton hanya ada di `/v2`. |
| tanpa awalan | Bentuk lama, melayani semua method, tanpa header `Sunset` (alamat Tugas 1, tidak dipakai client). |

Contoh:

```bash
curl -H "X-API-Key: <API_KEY>" http://localhost:3000/v2/season/1
curl -i -H "X-API-Key: <API_KEY>" http://localhost:3000/v1/season/1
```

## Jadwal maraton

`GET /v2/season/{id}/maraton?mulai=YYYY-MM-DDTHH:mm` menyusun jadwal menonton satu season. Episode yang berbenturan dengan waktu salat (Dzuhur, Ashar, Maghrib, Isya) diberi jeda 30 menit, sehingga jam episode sesudahnya bergeser. Jika layanan jadwal salat tidak dapat dihubungi, jadwal tetap keluar tanpa jeda dan field `catatan` terisi.

## Pengujian

Koleksi Postman ada di `postman/koleksi.json`. Impor ke Postman, isi variabel `API_KEY` dengan nilai dari `.env`, lalu jalankan lewat Collection Runner.

## Dokumentasi

Spesifikasi lengkap ada di [openapi.yaml](openapi.yaml). Buka dengan menempelkan isinya ke [Swagger Editor](https://editor.swagger.io).

## Sumber data

- Jadwal salat: [Aladhan Prayer Times API](https://aladhan.com/prayer-times-api).
- Grafik: [QuickChart](https://quickchart.io/documentation/).