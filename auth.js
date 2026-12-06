const crypto = require('crypto');

const MASA_TOKEN = 3600; // detik
const PANJANG_HASH = 64; // byte keluaran scrypt

function buatError(statusCode, pesan) {
  const err = new Error(pesan);
  err.statusCode = statusCode;
  return err;
}

// Perbandingan string dengan waktu konstan (anti timing attack)
function bandingkanAman(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// ---------- API key ----------
function periksaApiKey(req) {
  const kunciAsli = process.env.API_KEY;
  if (!kunciAsli) {
    throw buatError(500, 'API_KEY belum diatur di file .env server');
  }
  const kiriman = req.headers['x-api-key'];
  if (!kiriman) {
    throw buatError(401, 'API key wajib dikirim lewat header x-api-key');
  }
  if (!bandingkanAman(kiriman, kunciAsli)) {
    throw buatError(401, 'API key tidak valid');
  }
}

// ---------- password ----------
function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, PANJANG_HASH).toString('hex');
}

function passwordCocok(password, user) {
  return bandingkanAman(hashPassword(password, user.salt), user.passwordHash);
}

// ---------- token (format JWT HS256) ----------
function enkode(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64url');
}

function buatTandaTangan(isiTeks) {
  return crypto
    .createHmac('sha256', process.env.TOKEN_SECRET)
    .update(isiTeks)
    .digest('base64url');
}

function buatToken(user) {
  const sekarang = Math.floor(Date.now() / 1000);
  const kepala = enkode({ alg: 'HS256', typ: 'JWT' });
  const muatan = enkode({
    sub: String(user.id),
    username: user.username,
    role: user.role,
    iat: sekarang,
    exp: sekarang + MASA_TOKEN
  });
  const ttd = buatTandaTangan(`${kepala}.${muatan}`);
  return [kepala, muatan, ttd].join('.');
}

function bacaToken(token) {
  const potongan = token.split('.');
  if (potongan.length !== 3) {
    throw buatError(401, 'Format token tidak valid');
  }

  const [kepala, muatan, ttd] = potongan;
  const ttdSeharusnya = buatTandaTangan(`${kepala}.${muatan}`);
  if (!bandingkanAman(ttd, ttdSeharusnya)) {
    throw buatError(401, 'Tanda tangan token tidak cocok');
  }

  let isi;
  try {
    isi = JSON.parse(Buffer.from(muatan, 'base64url').toString('utf8'));
  } catch (err) {
    throw buatError(401, 'Isi token tidak dapat dibaca');
  }

  const sekarang = Math.floor(Date.now() / 1000);
  if (typeof isi.exp !== 'number' || isi.exp <= sekarang) {
    throw buatError(401, 'Token sudah kedaluwarsa, silakan login kembali');
  }
  return isi;
}

// Mengembalikan isi token, atau null jika tidak ada header Bearer
function bacaPengguna(req) {
  const header = req.headers['authorization'] || '';
  const cocok = header.match(/^Bearer\s+(\S+)$/i);
  return cocok ? bacaToken(cocok[1]) : null;
}

// ---------- otorisasi ----------
function wajibRole(pengguna, roleDiizinkan) {
  if (!pengguna) {
    throw buatError(401, 'Anda belum login. Sertakan token pada header Authorization');
  }
  if (!roleDiizinkan.includes(pengguna.role)) {
    throw buatError(403, `Role ${pengguna.role} tidak memiliki hak untuk tindakan ini`);
  }
  return pengguna;
}

module.exports = {
  MASA_TOKEN,
  periksaApiKey,
  hashPassword,
  passwordCocok,
  buatToken,
  bacaPengguna,
  wajibRole
};