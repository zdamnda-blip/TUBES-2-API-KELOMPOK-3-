console.log('Kelompok 3');
console.log('Khesya Chitra Viona Angki_F5512510014');
console.log('Rianti R Baco_F55125110016');
console.log('Nazril Ilham Kakame_F5512510026');
console.log('Zaskia Dian Amanda_F5512510031');

const http = require('http');
const fs = require('fs/promises');
const path = require('path');

const PORT = 3000;
const FILE_SEASON = path.join(__dirname, 'data', 'season.json');
const FILE_EPISODE = path.join(__dirname, 'data', 'episode.json');
const auth = require('./auth');
const { graphql, buildSchema, parse } = require('graphql');
const FILE_USER = path.join(__dirname, 'data', 'users.json');

// [VIONA] Tanggal /v1 resmi dimatikan. Dipakai untuk header Sunset.
const V1_BERAKHIR = '2027-06-30T00:00:00Z';

// -----------------------------------------------------------------------------
// HELPER RESPONS
// -----------------------------------------------------------------------------
function kirimJSON(res, statusCode, data) {
    const body = JSON.stringify(data);
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(body)
    });
    res.end(body);
}

function kirimError(res, statusCode, pesan) {
    kirimJSON(res, statusCode, { error: pesan });
}

// -----------------------------------------------------------------------------
// HELPER DATA & PERSISTENSI 
// -----------------------------------------------------------------------------
async function bacaData(file) {
    const isi = await fs.readFile(file, 'utf8');
    return JSON.parse(isi);
}

async function simpanData(file, data) {
    await fs.writeFile(file, JSON.stringify(data, null, 2));
}

// -----------------------------------------------------------------------------
// HELPER REQUEST
// -----------------------------------------------------------------------------
function buatError(statusCode, pesan) {
    const err = new Error(pesan);
    err.statusCode = statusCode;
    return err;
}

function bacaBody(req) {
    return new Promise((resolve, reject) => {
        let body = '';
        req.on('data', (chunk) => {
            body += chunk;
        });
        req.on('end', () => {
            if (body === '') return resolve(null);
            try {
                resolve(JSON.parse(body));
            } catch (err) {
                reject(buatError(400, 'Body request bukan JSON yang valid'));
            }
        });
        req.on('error', reject);
    });
}

// Mengubah teks id menjadi angka.
function ubahKeId(teks) {
    const id = Number(teks);
    if (!Number.isInteger(id) || id < 1) return null;
    return id;
}

function buatIdBaru(data) {
    return data.length === 0 ? 1 : Math.max(...data.map((d) => d.id)) + 1;
}

// -----------------------------------------------------------------------------
// VALIDASI 
// -----------------------------------------------------------------------------
function bukanObjek(input) {
    return input === null || typeof input !== 'object' || Array.isArray(input);
}

function cekSeason(input) {
    if (bukanObjek(input)) return 'Body harus berupa objek JSON';
    if (!Number.isInteger(input.nomor) || input.nomor < 1 || input.nomor > 20) {
        return 'nomor harus bilangan bulat 1 sampai 20';
    }
    const tahunIni = new Date().getFullYear();
    if (!Number.isInteger(input.tahunRilis) || input.tahunRilis < 2000 || input.tahunRilis > tahunIni) {
        return `tahunRilis harus bilangan bulat 2000 sampai ${tahunIni}`;
    }
    if (typeof input.tanggalRilis !== 'string' || !input.tanggalRilis.match(/^\d{4}-\d{2}-\d{2}$/)) {
        return 'tanggalRilis harus berupa string dalam format YYYY-MM-DD';
    }
    if (!Number.isInteger(input.jumlahEpisode) || input.jumlahEpisode < 0) {
        return 'jumlahEpisode harus bilangan bulat non-negatif';
    }
    if (typeof input.ratingSeason !== 'number' || !(input.ratingSeason >= 0 && input.ratingSeason <= 10)) {
        return 'ratingSeason harus angka 0 sampai 10';
    }
    return null;
}

function cekEpisode(input) {
    if (bukanObjek(input)) return 'Body harus berupa objek JSON';
    if (!Number.isInteger(input.seasonId) || input.seasonId < 1) {
        return 'seasonId harus bilangan bulat positif';
    }
    if (!Number.isInteger(input.nomor) || input.nomor < 1) {
        return 'nomor harus bilangan bulat positif';
    }
    if (typeof input.judul !== 'string' || input.judul.trim() === '') {
        return 'judul wajib diisi (teks)';
    }
    if (typeof input.durasiMenit !== 'number' || input.durasiMenit <= 0) {
        return 'durasiMenit harus angka lebih dari 0';
    }
    if (typeof input.rating !== 'number' || !(input.rating >= 0 && input.rating <= 10)) {
        return 'rating harus angka 0 sampai 10';
    }
    if (typeof input.tanggalTayang !== 'string' || !input.tanggalTayang.match(/^\d{4}-\d{2}-\d{2}$/)) {
        return 'tanggalTayang harus berupa string dalam format YYYY-MM-DD';
    }
    if (typeof input.sinopsis !== 'string' || input.sinopsis.trim() === '') {
        return 'sinopsis wajib diisi (teks)';
    }
    return null ;
}

// -----------------------------------------------------------------------------
// [VIONA] BENTUK KELUAR: pembeda response /v1 dan /v2
//   /v1 (dan alamat tanpa versi) : bentuk lama Tugas 1 (tahunRilis, tanggalRilis)
//   /v2 (breaking change)        : digabung menjadi rilis: { tahun, tanggal }
// -----------------------------------------------------------------------------
function bentukKeluar(versi, season) {
    if (versi !== 'v2') return season;
    const { tahunRilis, tanggalRilis, ...sisa } = season;
    return { ...sisa, rilis: { tahun: tahunRilis, tanggal: tanggalRilis } };
}

// -----------------------------------------------------------------------------
// HANDLER SEASON
// -----------------------------------------------------------------------------

// GET /season  (ditambah jumlahEpisode hasil hitung)
async function daftarSeason(req, res, versi) {
    const seasons = await bacaData(FILE_SEASON);
    const episodes = await bacaData(FILE_EPISODE);
    const hasil = seasons.map((s) => ({
        ...s,
        jumlahEpisode: episodes.filter((e) => e.seasonId === s.id).length
    }));
    kirimJSON(res, 200, hasil.map((s) => bentukKeluar(versi, s)));
}

// GET /season/:id
async function detailSeason(req, res, id, versi) {
    const seasons = await bacaData(FILE_SEASON);
    const item = seasons.find((s) => s.id === id);
    if (!item) {
        return kirimError(res, 404, `season dengan id ${id} tidak ditemukan`);
    }
    const episodes = await bacaData(FILE_EPISODE);
    const jumlahEpisode = episodes.filter((e) => e.seasonId === id).length;
    kirimJSON(res, 200, bentukKeluar(versi, { ...item, jumlahEpisode }));
}

// POST /season
async function tambahSeason(req, res, versi) {
    const input = await bacaBody(req);
    const pesan = cekSeason(input);
    if (pesan) return kirimError(res, 400, pesan);

    const seasons = await bacaData(FILE_SEASON);
    const idBaru = buatIdBaru(seasons);
    const item = { id: idBaru, nomor: input.nomor, tahunRilis: input.tahunRilis, tanggalRilis: input.tanggalRilis, jumlahEpisode: input.jumlahEpisode, ratingSeason: input.ratingSeason };

    seasons.push(item);
    await simpanData(FILE_SEASON, seasons);

    res.setHeader('Location', `${versi ? '/' + versi : ''}/season/${idBaru}`);
    kirimJSON(res, 201, bentukKeluar(versi, item));
}

// PUT /season/:id
async function ubahSeason(req, res, id, versi) {
    const input = await bacaBody(req);
    const seasons = await bacaData(FILE_SEASON);
    const index = seasons.findIndex((s) => s.id === id);
    if (index === -1) {
        return kirimError(res, 404, `season dengan id ${id} tidak ditemukan`);
    }

    const pesan = cekSeason(input);
    if (pesan) return kirimError(res, 400, pesan);

    seasons[index] = { id, nomor: input.nomor, tahunRilis: input.tahunRilis, tanggalRilis: input.tanggalRilis, jumlahEpisode: input.jumlahEpisode, ratingSeason: input.ratingSeason };
    await simpanData(FILE_SEASON, seasons);
    kirimJSON(res, 200, bentukKeluar(versi, seasons[index]));
}

// DELETE /season/:id 
async function hapusSeason(req, res, id) {
    const seasons = await bacaData(FILE_SEASON);
    const index = seasons.findIndex((s) => s.id === id);
    if (index === -1) {
        return kirimError(res, 404, `season dengan id ${id} tidak ditemukan`);
    }

    const episodes = await bacaData(FILE_EPISODE);
    if (episodes.some((e) => e.seasonId === id)) {
        return kirimError(res, 409, 'Season masih memiliki episode. Hapus episodenya terlebih dahulu');
    }

    seasons.splice(index, 1);
    await simpanData(FILE_SEASON, seasons);
    res.writeHead(204);
    res.end();
}

// -----------------------------------------------------------------------------
// HANDLER EPISODE
// -----------------------------------------------------------------------------

// GET /episode 
async function daftarEpisode(req, res, url) {
    let data = await bacaData(FILE_EPISODE);

    const seasonId = url.searchParams.get('seasonId');
    const minRating = url.searchParams.get('minRating');
    const q = url.searchParams.get('q');

    if (seasonId !== null) {
        if (isNaN(Number(seasonId)) || seasonId.trim() === '') {
            return kirimError(res, 400, 'seasonId harus berupa angka');
        }
        data = data.filter((e) => e.seasonId === Number(seasonId));
    }
    if (minRating !== null) {
        if (isNaN(Number(minRating)) || minRating.trim() === '') {
            return kirimError(res, 400, 'minRating harus berupa angka');
        }
        data = data.filter((e) => e.rating >= Number(minRating));
    }
    if (q) {
        data = data.filter((e) => e.judul.toLowerCase().includes(q.toLowerCase()));
    }
    kirimJSON(res, 200, data);
}

// GET /episode/:id
async function detailEpisode(req, res, id) {
    const episodes = await bacaData(FILE_EPISODE);
    const item = episodes.find((e) => e.id === id);
    if (!item) {
        return kirimError(res, 404, `episode dengan id ${id} tidak ditemukan`);
    }
    kirimJSON(res, 200, item);
}

// POST /episode
async function tambahEpisode(req, res) {
    const input = await bacaBody(req);
    const pesan = cekEpisode(input);
    if (pesan) return kirimError(res, 400, pesan);

    // relasi: seasonId harus ada di season.json
    const seasons = await bacaData(FILE_SEASON);
    if (!seasons.some((s) => s.id === input.seasonId)) {
        return kirimError(res, 404, `season dengan id ${input.seasonId} tidak ditemukan`);
    }

    const episodes = await bacaData(FILE_EPISODE);
    const idBaru = buatIdBaru(episodes);
    const item = {
        id: idBaru,
        seasonId: input.seasonId,
        nomor: input.nomor,
        judul: input.judul.trim(),
        durasiMenit: input.durasiMenit,
        rating: input.rating,
        tanggalTayang: input.tanggalTayang,
        sinopsis: input.sinopsis.trim()
    };

    episodes.push(item);
    await simpanData(FILE_EPISODE, episodes);

    res.setHeader('Location', `/episode/${idBaru}`);
    kirimJSON(res, 201, item);
}

// PUT /episode/:id
async function ubahEpisode(req, res, id) {
    const input = await bacaBody(req);
    const episodes = await bacaData(FILE_EPISODE);
    const index = episodes.findIndex((e) => e.id === id);
    if (index === -1) {
        return kirimError(res, 404, `episode dengan id ${id} tidak ditemukan`);
    }

    const pesan = cekEpisode(input);
    if (pesan) return kirimError(res, 400, pesan);

    const seasons = await bacaData(FILE_SEASON);
    if (!seasons.some((s) => s.id === input.seasonId)) {
        return kirimError(res, 404, `season dengan id ${input.seasonId} tidak ditemukan`);
    }

    episodes[index] = {
        id,
        seasonId: input.seasonId,
        nomor: input.nomor,
        judul: input.judul.trim(),
        durasiMenit: input.durasiMenit,
        rating: input.rating,
        tanggalTayang: input.tanggalTayang,
        sinopsis: input.sinopsis.trim()
    };
    await simpanData(FILE_EPISODE, episodes);
    kirimJSON(res, 200, episodes[index]);
}

// DELETE /episode/:id
async function hapusEpisode(req, res, id) {
    const episodes = await bacaData(FILE_EPISODE);
    const index = episodes.findIndex((e) => e.id === id);
    if (index === -1) {
        return kirimError(res, 404, `episode dengan id ${id} tidak ditemukan`);
    }

    episodes.splice(index, 1);
    await simpanData(FILE_EPISODE, episodes);
    res.writeHead(204);
    res.end();
}

// -----------------------------------------------------------------------------
// STATISTIK 
// -----------------------------------------------------------------------------
function hitungStatistik(seasons, episodes) {
    const urut = [...seasons].sort((a, b) => a.nomor - b.nomor);
    return urut.map((s) => {
        const eps = episodes.filter((e) => e.seasonId === s.id);
        const totalRating = eps.reduce((jumlah, e) => jumlah + e.rating, 0);
        const totalDurasi = eps.reduce((jumlah, e) => jumlah + e.durasiMenit, 0);
        return {
            season: s.nomor,
            jumlahEpisode: eps.length,
            rataRating: eps.length === 0 ? 0 : Number((totalRating / eps.length).toFixed(2)),
            totalDurasiMenit: totalDurasi
        };
    });
}

// GET /statistik
async function tampilStatistik(req, res) {
    const seasons = await bacaData(FILE_SEASON);
    const episodes = await bacaData(FILE_EPISODE);
    kirimJSON(res, 200, hitungStatistik(seasons, episodes));
}

// -----------------------------------------------------------------------------
// GRAFIK (QuickChart)
// -----------------------------------------------------------------------------
async function kirimGrafik(res, config) {
    // isi request ke QuickChart
    const permintaan = {
        version: '2',
        backgroundColor: 'white',
        width: 700,
        height: 400,
        devicePixelRatio: 1,
        format: 'png',
        chart: config
    };

    let respons, gambar;
    try {
        respons = await fetch('https://quickchart.io/chart', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(permintaan),
            signal: AbortSignal.timeout(8000)
        });
        if (respons.ok) gambar = Buffer.from(await respons.arrayBuffer());
    } catch (err) {
        console.error('Network error:', err.message);
        return kirimError(res, 502, 'QuickChart tidak dapat dihubungi');
    }

    if (!respons.ok) {
        console.error(`HTTP error ${respons.status} dari QuickChart`);
        return kirimError(res, 502, `QuickChart gagal membuat grafik (status ${respons.status})`);
    }

    res.writeHead(200, {
        'Content-Type': 'image/png',
        'Content-Length': gambar.length
    });
    res.end(gambar);
}

// GET /grafik/rating-season : grafik batang rata-rata rating per season
async function grafikRatingSeason(req, res) {
    const seasons = await bacaData(FILE_SEASON);
    const episodes = await bacaData(FILE_EPISODE);
    const statistik = hitungStatistik(seasons, episodes);
    if (statistik.length === 0) {
        return kirimError(res, 404, 'Belum ada data season');
    }

    const config = {
        type: 'bar',
        data: {
            labels: statistik.map((s) => `Season ${s.season}`),
            datasets: [{
                label: 'Rata-rata rating',
                data: statistik.map((s) => s.rataRating),
                backgroundColor: 'rgba(200, 30, 30, 0.7)'
            }]
        },
        options: {
            title: { display: true, text: 'Rata-rata Rating per Season - Stranger Things' },
            scales: { yAxes: [{ ticks: { min: 0, max: 10 } }] }
        }
    };
    await kirimGrafik(res, config);
}

// GET /grafik/season/:id  :  grafik garis rating tiap episode dalam satu season
async function grafikSeason(req, res, id) {
    const seasons = await bacaData(FILE_SEASON);
    const season = seasons.find((s) => s.id === id);
    if (!season) {
        return kirimError(res, 404, `season dengan id ${id} tidak ditemukan`);
    }

    const episodes = await bacaData(FILE_EPISODE);
    const eps = episodes
        .filter((e) => e.seasonId === id)
        .sort((a, b) => a.nomor - b.nomor);
    if (eps.length === 0) {
        return kirimError(res, 404, `season ${season.nomor} belum memiliki episode`);
    }

    const config = {
        type: 'line',
        data: {
            labels: eps.map((e) => `Ep ${e.nomor}`),
            datasets: [{
                label: `Rating episode Season ${season.nomor}`,
                data: eps.map((e) => e.rating),
                borderColor: 'rgb(200, 30, 30)',
                fill: false
            }]
        },
        options: {
            title: { display: true, text: `Tren Rating Episode - Season ${season.nomor}` },
            scales: { yAxes: [{ ticks: { min: 0, max: 10 } }] }
        }
    };
    await kirimGrafik(res, config);
}

// -----------------------------------------------------------------------------
// ROUTER
// -----------------------------------------------------------------------------
function metodeTidakDidukung(req, res, diizinkan) {
    res.setHeader('Allow', diizinkan);
    return kirimError(res, 405, `Method ${req.method} tidak didukung pada endpoint ini`);
}

async function routerSeason(req, res, segmen, versi) {
    if (segmen.length > 2) return kirimError(res, 404, 'Endpoint tidak ditemukan');

    // /season
    if (segmen.length === 1) {
        if (req.method === 'GET') return daftarSeason(req, res, versi);
        if (req.method === 'POST') return tambahSeason(req, res, versi);
        return metodeTidakDidukung(req, res, 'GET, POST');
    }

    // /season/:id
    const id = ubahKeId(segmen[1]);
    if (id === null) return kirimError(res, 400, 'id harus berupa bilangan bulat positif');

    if (req.method === 'GET') return detailSeason(req, res, id, versi);
    if (req.method === 'PUT') return ubahSeason(req, res, id, versi);
    if (req.method === 'DELETE') return hapusSeason(req, res, id);
    return metodeTidakDidukung(req, res, 'GET, PUT, DELETE');
}

async function routerEpisode(req, res, segmen, url) {
    if (segmen.length > 2) return kirimError(res, 404, 'Endpoint tidak ditemukan');

    // /episode
    if (segmen.length === 1) {
        if (req.method === 'GET') return daftarEpisode(req, res, url);
        if (req.method === 'POST') return tambahEpisode(req, res);
        return metodeTidakDidukung(req, res, 'GET, POST');
    }

    // /episode/:id
    const id = ubahKeId(segmen[1]);
    if (id === null) return kirimError(res, 400, 'id harus berupa bilangan bulat positif');

    if (req.method === 'GET') return detailEpisode(req, res, id);
    if (req.method === 'PUT') return ubahEpisode(req, res, id);
    if (req.method === 'DELETE') return hapusEpisode(req, res, id);
    return metodeTidakDidukung(req, res, 'GET, PUT, DELETE');
}

async function routerGrafik(req, res, segmen) {
    if (req.method !== 'GET') return metodeTidakDidukung(req, res, 'GET');

    // /grafik/rating-season
    if (segmen.length === 2 && segmen[1] === 'rating-season') {
        return grafikRatingSeason(req, res);
    }

    // /grafik/season/:id
    if (segmen.length === 3 && segmen[1] === 'season') {
        const id = ubahKeId(segmen[2]);
        if (id === null) return kirimError(res, 400, 'id harus berupa bilangan bulat positif');
        return grafikSeason(req, res, id);
    }

    return kirimError(res, 404, 'Endpoint tidak ditemukan');
}


// ===== KEAMANAN =====
async function tanganiLogin(req, res) {
    if (req.method !== 'POST') return metodeTidakDidukung(req, res, 'POST');

    const input = await bacaBody(req);
    const { username, password } = input || {};
    if (typeof username !== 'string' || typeof password !== 'string') {
        return kirimError(res, 400, 'Body harus memuat username dan password bertipe teks');
    }

    const daftarUser = await bacaData(FILE_USER);
    const user = daftarUser.find((u) => u.username === username);
    if (!user || !auth.passwordCocok(password, user)) {
        return kirimError(res, 401, 'Username atau password salah');
    }

    kirimJSON(res, 200, {
        token: auth.buatToken(user),
        tokenType: 'Bearer',
        expiresIn: auth.MASA_TOKEN
    });
}

// ===== ALADHAN =====
const PALU = { lat: -0.8917, lon: 119.8707 };

async function ambilSalat(tanggal) {
    const [tahun, bulan, hari] = tanggal.split('-');
    const tanggalAladhan = `${hari}-${bulan}-${tahun}`;
    const alamat = `https://api.aladhan.com/v1/timings/${tanggalAladhan}` +
        `?latitude=${PALU.lat}&longitude=${PALU.lon}&method=20&timezonestring=Asia/Makassar`;

    try {
        const respons = await fetch(alamat, { signal: AbortSignal.timeout(4000) });
        if (!respons.ok) return null;
        const hasil = await respons.json();
        if (hasil.data.date.gregorian.date !== tanggalAladhan) return null;
        return hasil.data.timings;
    } catch (err) {
        return null;
    }
}

// ===== MARATON =====
const DURASI_SALAT_MENIT = 30;
const SALAT_DICEK = ['Dhuhr', 'Asr', 'Maghrib', 'Isha'];

function jamWita(ms) {
  return new Date(ms).toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Makassar',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function waktuSah(mulai) {
  const tanggal = new Date(`${mulai}:00+08:00`);
  if (isNaN(tanggal)) return false;
  const tglWita = new Date(tanggal.getTime() + 8 * 3600000)
    .toISOString()
    .slice(0, 10);
  return tglWita === mulai.slice(0, 10) && jamWita(tanggal.getTime()) === mulai.slice(11, 16);
}

function susunJadwal(episodes, mulai, salat, tanggal) {
    let waktu = new Date(`${mulai}:00+08:00`).getTime();
    return episodes.map((e) => {
        const item = { episode: e, awal: waktu, akhir: waktu + e.durasiMenit * 60000 };
        item.bentrok = salat ? cariBentrok(item, salat, tanggal) : null;
        item.jedaMenit = item.bentrok ? DURASI_SALAT_MENIT : 0;
        item.akhir += item.jedaMenit * 60000;
        waktu = item.akhir;
        return item;
    });
}

function cariBentrok(item, salat, tanggal) {
  for (const nama of SALAT_DICEK) {
    const awal = new Date(`${tanggal}T${salat[nama]}:00+08:00`).getTime();
    const akhir = awal + DURASI_SALAT_MENIT * 60000;
    if (item.awal < akhir && item.akhir > awal) return nama;
  }
  return null;
}

async function buatMaraton(seasonId, mulai) {
    const semuaEpisode = await bacaData(FILE_EPISODE);
    const episodes = semuaEpisode
        .filter((e) => e.seasonId === seasonId)
        .sort((a, b) => a.nomor - b.nomor);
    if (episodes.length === 0) return null;

    const tanggal = mulai.slice(0, 10);
    const salat = await ambilSalat(tanggal);
    const jadwal = susunJadwal(episodes, mulai, salat, tanggal);
    const totalJeda = jadwal.reduce((jumlah, item) => jumlah + item.jedaMenit, 0);

    return {
        seasonId,
        mulai,
        selesai: jamWita(jadwal[jadwal.length - 1].akhir),
        totalJedaMenit: totalJeda,
        catatan: salat ? null : 'Jadwal salat tidak tersedia',
        episode: jadwal.map((item) => ({
            nomor: item.episode.nomor,
            judul: item.episode.judul,
            mulai: jamWita(item.awal),
            selesai: jamWita(item.akhir),
            bentrokSalat: item.bentrok,
            jedaMenit: item.jedaMenit
        }))
    };
}

async function maratonSeason(req, res, segmen, url) {
  if (req.method !== 'GET') return metodeTidakDidukung(req, res, 'GET');
  const id = ubahKeId(segmen[1]);
  if (id === null) return kirimError(res, 400, 'id harus berupa bilangan bulat positif');

  const mulai = url.searchParams.get('mulai');
  const formatBenar = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(mulai);
  if (!formatBenar || !waktuSah(mulai)) {
    return kirimError(res, 400, 'Parameter mulai harus berformat YYYY-MM-DDTHH:mm dan berupa tanggal yang ada');
  }

  const hasil = await buatMaraton(id, mulai);
  if (!hasil) return kirimError(res, 404, 'Season tidak ditemukan atau belum punya episode');
  kirimJSON(res, 200, hasil);
}
// ===== GRAPHQL =====
const schema = buildSchema(`
  type Episode {
    id: Int
    seasonId: Int
    nomor: Int
    judul: String
    tanggalTayang: String
    durasiMenit: Int
    rating: Float
    sinopsis: String
  }
  type Season {
    id: Int
    nomor: Int
    ratingSeason: Float
    episode: [Episode]
  }
  type Query {
    daftarSeason: [Season]
    episode(id: Int!): Episode
  }
  type Mutation {
    tambahEpisode(
      seasonId: Int!
      nomor: Int!
      judul: String!
      tanggalTayang: String!
      durasiMenit: Int!
      rating: Float!
      sinopsis: String!
    ): Episode
  }
`);

const resolver = {
  daftarSeason: async () => {
    const seasons = await bacaData(FILE_SEASON);
    const episodes = await bacaData(FILE_EPISODE);
    return seasons.map((s) => ({
      ...s,
      episode: episodes.filter((e) => e.seasonId === s.id)
    }));
  },
  episode: async ({ id }) => {
    const episodes = await bacaData(FILE_EPISODE);
    return episodes.find((e) => e.id === id) || null;
  },
  tambahEpisode: async (input) => {
    const pesan = cekEpisode(input);
    if (pesan) throw new Error(pesan);
    const seasons = await bacaData(FILE_SEASON);
    if (!seasons.some((s) => s.id === input.seasonId)) {
      throw new Error(`season dengan id ${input.seasonId} tidak ditemukan`);
    }
    const episodes = await bacaData(FILE_EPISODE);
    const item = { id: buatIdBaru(episodes), ...input, judul: input.judul.trim() };
    episodes.push(item);
    await simpanData(FILE_EPISODE, episodes);
    return item;
  }
};

async function graphqlHandler(req, res) {
  if (req.method !== 'POST') return metodeTidakDidukung(req, res, 'POST');
  const body = await bacaBody(req);
  if (!body || typeof body.query !== 'string') {
    return kirimError(res, 400, 'Body harus berisi query');
  }

  let dokumen;
  try {
    dokumen = parse(body.query);
  } catch (err) {
    return kirimError(res, 400, 'Query tidak valid');
  }

  const mutasi = dokumen.definitions.some((d) => d.operation === 'mutation');
  if (mutasi) auth.wajibRole(auth.bacaPengguna(req), ['admin']);

  const hasil = await graphql({
    schema,
    source: body.query,
    rootValue: resolver,
    variableValues: body.variables
  });
  kirimJSON(res, 200, hasil);
}

async function router(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const segmen = url.pathname.split('/').filter(Boolean);

    // [versi]  
    let versi = null;
    if (segmen[0] === 'v1' || segmen[0] === 'v2') versi = segmen.shift();
    if (versi === 'v1') {
        res.setHeader('Sunset', new Date(V1_BERAKHIR).toUTCString());
        if (req.method !== 'GET') return metodeTidakDidukung(req, res, 'GET');
    }
    // [keamanan]
    auth.periksaApiKey(req);
    if (segmen[0] === 'login') return tanganiLogin(req, res);
    const butuhAdmin = req.method !== 'GET' && segmen[0] !== 'graphql';
    if (butuhAdmin) {
        auth.wajibRole(auth.bacaPengguna(req), ['admin']);
    }

    // [graphql dan maraton]
    if (segmen[0] === 'season' && segmen[2] === 'maraton' && versi === 'v2') {return maratonSeason(req, res, segmen, url);}
    if (segmen[0] === 'graphql') return graphqlHandler(req, res);

    if (segmen[0] === 'season') return routerSeason(req, res, segmen, versi);
    if (segmen[0] === 'episode') return routerEpisode(req, res, segmen, url);
    if (segmen[0] === 'grafik') return routerGrafik(req, res, segmen);

    if (segmen[0] === 'statistik' && segmen.length === 1) {
        if (req.method !== 'GET') return metodeTidakDidukung(req, res, 'GET');
        return tampilStatistik(req, res);
    }

    return kirimError(res, 404, 'Endpoint tidak ditemukan');
}

// -----------------------------------------------------------------------------
// KERANGKA SERVER
// -----------------------------------------------------------------------------
const server = http.createServer(async (req, res) => {
    console.log(`${new Date().toISOString()} ${req.method} ${req.url}`);
    try {
        await router(req, res);
    } catch (err) {
        if (err.statusCode) {
            return kirimError(res, err.statusCode, err.message);
        }
        console.error(err);
        kirimError(res, 500, 'Terjadi kesalahan pada server');
    }
});

server.listen(PORT, () => {
    console.log(`Server berjalan di http://localhost:${PORT}`);
});