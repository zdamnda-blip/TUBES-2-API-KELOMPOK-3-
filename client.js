const readline = require('readline/promises');
const fs = require('fs/promises');
const path = require('path');

const BASE_URL = 'http://localhost:3000';
const FOLDER_GRAFIK = path.join(__dirname, 'grafik');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

// -----------------------------------------------------------------------------
// HELPER
// -----------------------------------------------------------------------------

// Memanggil API. 
const API_KEY = process.env.API_KEY;
let token = null;
let role = null;
let versi = 'v2'; // versi API yang sedang dipakai (v1 hanya baca)

function bacaRole(t) {
    try {
        const payload = JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString());
        return payload.role || null;
    } catch {
        return null;
    }
}

async function panggil(metode, alamat, body, versiPakai = versi) {
    const opsi = { method: metode, headers: { 'X-API-Key': API_KEY } };
    if (token) opsi.headers.Authorization = `Bearer ${token}`;
    if (body) {
        opsi.headers['Content-Type'] = 'application/json';
        opsi.body = JSON.stringify(body);
    }
    try {
        return await fetch(`${BASE_URL}/${versiPakai}${alamat}`, opsi);
    } catch (err) {
        throw new Error('Server tidak dapat dihubungi. Pastikan server sudah berjalan.');
    }
}

// Menampilkan peringatan bila server mengirim header Sunset (hanya pada /v1).
function tampilkanSunset(respons) {
    const sunset = respons.headers.get('sunset');
    if (!sunset) return;
    const tanggal = new Date(sunset);
    const tanggalTeks = tanggal.toLocaleDateString('id-ID', {
        timeZone: 'Asia/Makassar', day: 'numeric', month: 'long', year: 'numeric'
    });
    const sisaHari = Math.ceil((tanggal - Date.now()) / 86400000);
    const sisa = sisaHari > 0 ? ` (${sisaHari} hari lagi)` : ' (sudah lewat)';
    console.log(`Peringatan: API ${versi} akan dihentikan pada ${tanggalTeks}${sisa}. Gunakan API v2.`);
}

// Mengambil data JSON dari respons.
async function ambilData(respons) {
    const data = await respons.json();
    tampilkanSunset(respons);
    if (!respons.ok) {
        console.log(`Gagal [${respons.status}]: ${data.error}`);
        return null;
    }
    return data;
}

// Menampilkan hasil hapus 
async function hapusData(respons) {
    if (respons.status === 204) {
        console.log('Berhasil menghapus data.');
        return;
    }
    await ambilData(respons); 
}

// Season /v1 memakai tahunRilis dan tanggalRilis, season /v2 memakai rilis { tahun, tanggal }.
function tahunRilis(s) {
    return s.rilis ? s.rilis.tahun : s.tahunRilis;
}

function tanggalRilis(s) {
    return s.rilis ? s.rilis.tanggal : s.tanggalRilis;
}

// Menampilkan satu season
function cetakSeason(s) {
    console.log(`\nSeason ${s.nomor}`);
    console.log(`  ID season      : ${s.id}`);
    console.log(`  Tahun rilis    : ${tahunRilis(s)}`);
    if (s.jumlahEpisode !== undefined) {
        console.log(`  Jumlah episode : ${s.jumlahEpisode}`);
    }
    console.log('  Tanggal rilis  : ' + (tanggalRilis(s) || '-'));
    console.log('  Rating season  : ' + (s.ratingSeason || '-'));
}

// Menampilkan daftar season
function cetakDaftarSeason(daftar) {
    if (daftar.length === 0) {
        console.log('Belum ada season.');
        return;
    }
    console.log(`Ditemukan ${daftar.length} season`);
    for (const s of daftar) {
        console.log(`  [${s.id}] Season ${s.nomor}  rilis ${tahunRilis(s)}  ${s.jumlahEpisode} episode`);
    }
}

// Menampilkan statistik per season
function cetakStatistik(daftar) {
    if (daftar.length === 0) {
        console.log('Belum ada data untuk dihitung.');
        return;
    }
    for (const s of daftar) {
        console.log(`\nSeason ${s.season}`);
        console.log(`  Jumlah episode    : ${s.jumlahEpisode}`);
        console.log(`  Rata-rata rating  : ${s.rataRating}`);
        console.log(`  Total durasi      : ${s.totalDurasiMenit} menit`);
    }
}

// Menampilkan satu episode dalam bentuk rincian
function cetakEpisode(e) {
    console.log(`\n${e.judul}`);
    console.log(`  ID episode : ${e.id}`);
    console.log(`  Season ID  : ${e.seasonId}`);
    console.log(`  Episode ke : ${e.nomor}`);
    console.log(`  Durasi     : ${e.durasiMenit} menit`);
    console.log(`  Rating     : ${e.rating}`);
    console.log(`  Tanggal tayang : ${e.tanggalTayang || '-'}`);
    if (e.sinopsis) {
        console.log(`  Sinopsis   : ${e.sinopsis}`);
    }
}

// Menampilkan daftar episode, dikelompokkan per season
function cetakDaftarEpisode(daftar) {
    if (daftar.length === 0) {
        console.log('Tidak ada episode yang cocok.');
        return;
    }
    console.log(`Ditemukan ${daftar.length} episode`);

    const urut = [...daftar].sort((a, b) => a.seasonId - b.seasonId || a.nomor - b.nomor);
    const panjangJudul = Math.max(...urut.map((e) => e.judul.length));
    let seasonSekarang = null;

    for (const e of urut) {
        if (e.seasonId !== seasonSekarang) {
            seasonSekarang = e.seasonId;
            console.log(`\nSEASON ID ${e.seasonId}`);
        }
        console.log(`  [${e.id}] Ep ${e.nomor}  ${e.judul.padEnd(panjangJudul)}  ${e.durasiMenit} menit  rating ${e.rating}`);
    }
}

async function tanya(pertanyaan) {
    return (await rl.question(pertanyaan)).trim();
}

// Mengubah teks jadi angka. 
function keAngka(teks) {
    return teks === '' ? null : Number(teks);
}

// -----------------------------------------------------------------------------
// MENU SEASON
// -----------------------------------------------------------------------------
async function lihatSeason() {
    const data = await ambilData(await panggil('GET', '/season'));
    if (data) cetakDaftarSeason(data);
}

async function detailSeason() {
    const id = await tanya('ID season: ');
    const data = await ambilData(await panggil('GET', `/season/${id}`));
    if (data) cetakSeason(data);
}

async function tambahSeason() {
    const body = {
        nomor: keAngka(await tanya('Nomor season: ')),
        tahunRilis: keAngka(await tanya('Tahun rilis: ')),
        tanggalRilis: await tanya('Tanggal rilis (YYYY-MM-DD): '),
        jumlahEpisode: keAngka(await tanya('Jumlah episode: ')),
        ratingSeason: keAngka(await tanya('Rating season (0-10): '))
       
    };
    const data = await ambilData(await panggil('POST', '/season', body));
    if (data) {
        console.log('Berhasil menambah season.');
        cetakSeason(data);
    }
}

async function ubahSeason() {
    const id = await tanya('ID season yang diubah: ');
    const body = {
        nomor: keAngka(await tanya('Nomor season baru: ')),
        tahunRilis: keAngka(await tanya('Tahun rilis baru: ')),
        tanggalRilis: await tanya('Tanggal rilis baru (YYYY-MM-DD): '),
        jumlahEpisode: keAngka(await tanya('Jumlah episode baru: ')),
        ratingSeason: keAngka(await tanya('Rating season baru (0-10): '))
    };
    const data = await ambilData(await panggil('PUT', `/season/${id}`, body));
    if (data) {
        console.log('Berhasil mengubah season.');
        cetakSeason(data);
    }
}

async function hapusSeason() {
    const id = await tanya('ID season yang dihapus: ');
    await hapusData(await panggil('DELETE', `/season/${id}`));
}

// -----------------------------------------------------------------------------
// MENU EPISODE
// -----------------------------------------------------------------------------
async function lihatEpisode() {
    const seasonId = await tanya('Season berapa? (tekan Enter untuk semua season): ');
    const minRating = await tanya('Rating minimal berapa? (tekan Enter untuk semua rating): ');
    const q = await tanya('Judul mengandung kata apa? (tekan Enter untuk semua judul): ');

    const params = new URLSearchParams();
    if (seasonId) params.set('seasonId', seasonId);
    if (minRating) params.set('minRating', minRating);
    if (q) params.set('q', q);

    const alamat = params.toString() ? `/episode?${params}` : '/episode';
    const data = await ambilData(await panggil('GET', alamat));
    if (data) cetakDaftarEpisode(data);
}

async function detailEpisode() {
    const id = await tanya('ID episode: ');
    const data = await ambilData(await panggil('GET', `/episode/${id}`));
    if (data) cetakEpisode(data);
}

async function inputEpisode() {
    return {
        seasonId: keAngka(await tanya('seasonId: ')),
        nomor: keAngka(await tanya('Nomor episode: ')),
        judul: await tanya('Judul: '),
        durasiMenit: keAngka(await tanya('Durasi (menit): ')),
        rating: keAngka(await tanya('Rating (0-10): ')),
        tanggalTayang: await tanya('Tanggal tayang (YYYY-MM-DD): '),
        sinopsis: await tanya('Sinopsis: ')
    };
}

async function tambahEpisode() {
    const body = await inputEpisode();
    const data = await ambilData(await panggil('POST', '/episode', body));
    if (data) {
        console.log('Berhasil menambah episode.');
        cetakEpisode(data);
    }
}

async function ubahEpisode() {
    const id = await tanya('ID episode yang diubah: ');
    const body = await inputEpisode();
    const data = await ambilData(await panggil('PUT', `/episode/${id}`, body));
    if (data) {
        console.log('Berhasil mengubah episode.');
        cetakEpisode(data);
    }
}

async function hapusEpisode() {
    const id = await tanya('ID episode yang dihapus: ');
    await hapusData(await panggil('DELETE', `/episode/${id}`));
}

// -----------------------------------------------------------------------------
// MENU STATISTIK & GRAFIK
// -----------------------------------------------------------------------------
async function lihatStatistik() {
    const data = await ambilData(await panggil('GET', '/statistik'));
    if (data) cetakStatistik(data);
}

// Mengambil gambar PNG dari server lalu menyimpannya ke folder grafik/
async function simpanGrafik(alamat, namaFile) {
    const respons = await panggil('GET', alamat);
    tampilkanSunset(respons);
    if (!respons.ok) {
        const data = await respons.json();
        console.log(`Gagal [${respons.status}]: ${data.error}`);
        return;
    }
    const gambar = Buffer.from(await respons.arrayBuffer());
    await fs.mkdir(FOLDER_GRAFIK, { recursive: true });
    const lokasi = path.join(FOLDER_GRAFIK, namaFile);
    await fs.writeFile(lokasi, gambar);
    console.log(`Grafik disimpan di: ${lokasi}`);
}

async function grafikRatingSeason() {
    await simpanGrafik('/grafik/rating-season', 'rating-season.png');
}

async function grafikSeason() {
    const id = await tanya('ID season: ');
    await simpanGrafik(`/grafik/season/${id}`, `season-${id}.png`);
}

// -----------------------------------------------------------------------------
// LOGIN, PILIHAN VERSI & JADWAL MARATON
// -----------------------------------------------------------------------------
async function login() {
    const username = await tanya('Username: ');
    const password = await tanya('Password: ');
    // Login hanya tersedia di /v2, jadi versinya selalu dipaku ke v2.
    const data = await ambilData(await panggil('POST', '/login', { username, password }, 'v2'));
    if (!data) return false;
    token = data.token;
    role = bacaRole(token);
    console.log('Login berhasil.');
    return true;
}

async function pilihVersi() {
    const pilihan = await tanya('Pakai API versi berapa? (1 atau 2, Enter untuk 2): ');
    versi = pilihan === '1' ? 'v1' : 'v2';
    console.log(`Memakai API ${versi}.`);
}

async function jadwalMaraton() {
    if (versi !== 'v2') {
        console.log('Jadwal maraton hanya tersedia di API v2.');
        return;
    }
    const id = await tanya('ID season: ');
    const mulai = await tanya('Jam mulai (YYYY-MM-DDTHH:mm): ');
    const alamat = `/season/${id}/maraton?mulai=${encodeURIComponent(mulai)}`;
    const data = await ambilData(await panggil('GET', alamat));
    if (!data) return;

    console.log(`\nMulai ${data.mulai} WITA, selesai ${data.selesai}`);
    console.log(`Total jeda salat: ${data.totalJedaMenit} menit`);
    if (data.catatan) console.log(data.catatan);
    for (const e of data.episode) {
        const bentrok = e.bentrokSalat
            ? ` (bentrok ${e.bentrokSalat}, jeda ${e.jedaMenit} menit)`
            : '';
        console.log(`  Ep ${e.nomor}: ${e.mulai} - ${e.selesai}${bentrok}`);
    }
}

// -----------------------------------------------------------------------------
// MENU UTAMA
// -----------------------------------------------------------------------------
const MENU_SEASON = {
    '1': ['Lihat daftar season', lihatSeason],
    '2': ['Lihat detail season', detailSeason],
    '3': ['Tambah season', tambahSeason, true],
    '4': ['Ubah season', ubahSeason, true],
    '5': ['Hapus season', hapusSeason, true]
};

const MENU_EPISODE = {
    '1': ['Lihat daftar episode (bisa difilter)', lihatEpisode],
    '2': ['Lihat detail episode', detailEpisode],
    '3': ['Tambah episode', tambahEpisode, true],
    '4': ['Ubah episode', ubahEpisode, true],
    '5': ['Hapus episode', hapusEpisode, true]
};

const MENU_GRAFIK = {
    '1': ['Grafik rata-rata rating per season', grafikRatingSeason],
    '2': ['Grafik rating episode dalam satu season', grafikSeason]
};


async function jalankanMenu(judul, menu, labelKeluar) {
    while (true) {
        console.log(`\n=== ${judul} (API ${versi}) ===`);
        for (const nomor in menu) {
            console.log(`${nomor}. ${menu[nomor][0]}`);
        }
        console.log(`0. ${labelKeluar}`);

        const pilihan = await tanya('Pilih menu: ');
        if (pilihan === '0') return;

        if (!menu[pilihan]) {
            console.log('Pilihan tidak valid.');
            continue;
        }

        if (menu[pilihan][2] && role === 'penonton') {
            console.log('Role penonton tidak diizinkan melakukan tindakan ini.');
            continue;
        }

        if (menu[pilihan][2] && versi === 'v1') {
            console.log('API v1 hanya mendukung baca. Ganti ke v2 untuk mengubah data.');
            continue;
        }

        try {
            await menu[pilihan][1]();
        } catch (err) {
            // hanya pesan singkat, tanpa stack trace
            console.log(`Terjadi masalah: ${err.message}`);
        }
    }
}

const MENU_UTAMA = {
    '1': ['Kelola season', () => jalankanMenu('KELOLA SEASON', MENU_SEASON, 'Kembali')],
    '2': ['Kelola episode', () => jalankanMenu('KELOLA EPISODE', MENU_EPISODE, 'Kembali')],
    '3': ['Hitung statistik', lihatStatistik],
    '4': ['Tampilkan grafik', () => jalankanMenu('TAMPILKAN GRAFIK', MENU_GRAFIK, 'Kembali')],
    '5': ['Jadwal maraton (hanya v2)', jadwalMaraton],
    '6': ['Ganti versi API', pilihVersi]
};

async function main() {
    let berhasil = false;
    while (!berhasil) {
        try {
            berhasil = await login();
        } catch (err) {
            console.log(`Terjadi masalah: ${err.message}`);
            break;
        }
    }
    if (berhasil) {
        await pilihVersi();
        await jalankanMenu('HAWKINS DASHBOARD', MENU_UTAMA, 'Keluar');
    }
    rl.close();
    console.log('Sampai jumpa.');
}

main();